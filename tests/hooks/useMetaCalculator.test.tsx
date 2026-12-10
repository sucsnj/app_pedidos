// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useMetaCalculator } from '../../src/hooks/useMetaCalculator'
import {
  cacheMetaHistory,
  cacheMetaPanel,
  readMetaHistory,
  readMetaPanel,
} from '../../src/lib/localCache'
import {
  deleteMetaClosing,
  fetchMetaHistory,
  fetchMetaPanel,
  saveMetaClosing,
  saveMetaPanel,
} from '../../src/lib/metaStore'
import { isOfflineError } from '../../src/lib/offlineQueue'
import type { MetaCalculatorParams } from '../../src/hooks/useMetaCalculator'
import type { MetaHistoryEntry, MetaState } from '../../src/types/meta'

vi.mock('../../src/lib/metaStore', () => ({
  fetchMetaPanel: vi.fn(),
  fetchMetaHistory: vi.fn(),
  saveMetaPanel: vi.fn(),
  saveMetaClosing: vi.fn(),
  deleteMetaClosing: vi.fn(),
}))

vi.mock('../../src/lib/localCache', () => ({
  cacheMetaPanel: vi.fn(async () => undefined),
  cacheMetaHistory: vi.fn(async () => undefined),
  readMetaPanel: vi.fn(async () => null),
  readMetaHistory: vi.fn(async () => null),
}))

vi.mock('../../src/lib/offlineQueue', () => ({
  isOfflineError: vi.fn(() => false),
}))

const notify = vi.fn()

let container: HTMLDivElement
let root: ReturnType<typeof createRoot>
let api: ReturnType<typeof useMetaCalculator> | null = null

function Harness({ storeId, ready = true }: { storeId: string | null; ready?: boolean }) {
  const params: MetaCalculatorParams = { storeId, ready, notify }
  api = useMetaCalculator(params)
  return null
}

async function settle() {
  await act(async () => {
    for (let index = 0; index < 8; index += 1) await Promise.resolve()
  })
}

async function render(storeId: string | null, ready = true) {
  await act(async () => {
    root.render(<Harness storeId={storeId} ready={ready} />)
  })
  await settle()
  if (!api) throw new Error('hook não inicializado')
  return api
}

async function advance(ms: number) {
  await act(async () => {
    vi.advanceTimersByTime(ms)
    for (let index = 0; index < 8; index += 1) await Promise.resolve()
  })
}

const historyEntry: MetaHistoryEntry = {
  id: 'entry-1',
  date: '2026-10-01',
  monthlyGoal: 22000,
  sellers: 2,
  consideredDays: 22,
  dailyRevenue: [1000],
  createdAt: '2026-10-01T10:00:00.000Z',
  updatedAt: '2026-10-01T10:00:00.000Z',
}

beforeEach(() => {
  vi.useFakeTimers()
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  window.localStorage.clear()
  notify.mockClear()
  vi.mocked(fetchMetaPanel).mockReset().mockResolvedValue(null)
  vi.mocked(fetchMetaHistory).mockReset().mockResolvedValue([])
  vi.mocked(saveMetaPanel).mockReset().mockResolvedValue(undefined)
  vi.mocked(saveMetaClosing).mockReset()
  vi.mocked(deleteMetaClosing).mockReset().mockResolvedValue(undefined)
  vi.mocked(cacheMetaPanel).mockClear()
  vi.mocked(cacheMetaHistory).mockClear()
  vi.mocked(readMetaPanel).mockReset().mockResolvedValue(null)
  vi.mocked(readMetaHistory).mockReset().mockResolvedValue(null)
  vi.mocked(isOfflineError).mockReset().mockReturnValue(false)
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  api = null
})

afterEach(() => {
  act(() => root.unmount())
  vi.clearAllTimers()
  vi.useRealTimers()
  container.remove()
})

describe('useMetaCalculator — Supabase e espelho local', () => {
  it('carrega painel e histórico da loja e espelha a leitura', async () => {
    const state: MetaState = {
      monthlyGoal: 22000,
      sellers: 2,
      consideredDays: 22,
      dailyRevenue: [1000, 2000],
    }
    vi.mocked(fetchMetaPanel).mockResolvedValue(state)
    vi.mocked(fetchMetaHistory).mockResolvedValue([historyEntry])

    await render('store-1')

    expect(fetchMetaPanel).toHaveBeenCalledWith('store-1')
    expect(fetchMetaHistory).toHaveBeenCalledWith('store-1')
    expect(api?.monthlyGoalInput).toBe('22.000,00')
    expect(api?.state).toEqual(state)
    expect(api?.metrics.totalSold).toBe(3000)
    expect(api?.history).toHaveLength(1)
    expect(cacheMetaPanel).toHaveBeenCalledWith('store-1', state)
    expect(cacheMetaHistory).toHaveBeenCalledWith('store-1', [historyEntry])
  })

  it('não grava no carregamento e faz autosave 2000ms após a edição', async () => {
    await render('store-1')

    await advance(2000)
    expect(saveMetaPanel).not.toHaveBeenCalled()

    act(() => {
      api?.setMonthlyGoal('22000')
      api?.setSellers('2')
      api?.addDailyRevenue('1000')
    })

    await advance(1999)
    expect(saveMetaPanel).not.toHaveBeenCalled()

    await advance(1)
    expect(saveMetaPanel).toHaveBeenCalledWith(
      'store-1',
      expect.objectContaining({
        monthlyGoal: 22000,
        sellers: 2,
        dailyRevenue: [1000],
      }),
    )
    expect(cacheMetaPanel).toHaveBeenCalledWith(
      'store-1',
      expect.objectContaining({ dailyRevenue: [1000] }),
    )
  })

  it('guarda o dia no Supabase e atualiza histórico/espelho', async () => {
    vi.mocked(saveMetaClosing).mockResolvedValue({
      ...historyEntry,
      id: 'closing-1',
      dailyRevenue: [1000],
    })

    await render('store-1')

    act(() => {
      api?.setMonthlyGoal('22000')
      api?.setSellers('2')
      api?.addDailyRevenue('1000')
      api?.setClosingDate('2026-10-01')
    })

    let saved = false
    await act(async () => {
      saved = (await api?.saveDay('create')) ?? false
    })

    expect(saved).toBe(true)
    expect(saveMetaClosing).toHaveBeenCalledWith('store-1', {
      date: '2026-10-01',
      monthlyGoal: 22000,
      sellers: 2,
      consideredDays: 22,
      dailyRevenue: [1000],
    })
    expect(api?.history.map((entry) => entry.id)).toEqual(['closing-1'])
    expect(cacheMetaHistory).toHaveBeenCalledWith('store-1', [
      expect.objectContaining({ id: 'closing-1' }),
    ])
  })

  it('ao somar, não duplica os lançamentos que já estavam guardados', async () => {
    vi.mocked(fetchMetaPanel).mockResolvedValue({
      monthlyGoal: 22000,
      sellers: 2,
      consideredDays: 22,
      dailyRevenue: [1000],
    })
    vi.mocked(fetchMetaHistory).mockResolvedValue([historyEntry])
    vi.mocked(saveMetaClosing).mockResolvedValue({
      ...historyEntry,
      dailyRevenue: [1000, 500],
    })

    await render('store-1')

    act(() => {
      api?.addDailyRevenue('500')
    })

    await act(async () => {
      await api?.saveDay('sum')
    })

    expect(saveMetaClosing).toHaveBeenCalledWith(
      'store-1',
      expect.objectContaining({ dailyRevenue: [1000, 500] }),
    )
  })

  it('exclui o fechamento no Supabase e atualiza o histórico', async () => {
    vi.mocked(fetchMetaHistory).mockResolvedValue([historyEntry])
    await render('store-1')

    await act(async () => {
      await api?.removeHistoryEntry('entry-1')
    })

    expect(deleteMetaClosing).toHaveBeenCalledWith('entry-1')
    expect(api?.history).toHaveLength(0)
    expect(cacheMetaHistory).toHaveBeenCalledWith('store-1', [])
  })

  it('resetar grava o painel padrão e preserva o histórico', async () => {
    vi.mocked(fetchMetaPanel).mockResolvedValue({
      monthlyGoal: 22000,
      sellers: 2,
      consideredDays: 22,
      dailyRevenue: [1000],
    })
    vi.mocked(fetchMetaHistory).mockResolvedValue([historyEntry])
    await render('store-1')

    await act(async () => {
      await api?.resetPanel()
    })

    expect(saveMetaPanel).toHaveBeenCalledWith('store-1', {
      monthlyGoal: 0,
      sellers: 1,
      consideredDays: 22,
      dailyRevenue: [],
    })
    expect(api?.state.dailyRevenue).toHaveLength(0)
    expect(api?.history).toHaveLength(1)
  })

  it('cai para o espelho local quando a leitura falha por falta de rede', async () => {
    vi.mocked(isOfflineError).mockReturnValue(true)
    vi.mocked(fetchMetaPanel).mockRejectedValue(new TypeError('Failed to fetch'))
    vi.mocked(fetchMetaHistory).mockRejectedValue(new TypeError('Failed to fetch'))
    vi.mocked(readMetaPanel).mockResolvedValue({
      monthlyGoal: 5000,
      sellers: 3,
      consideredDays: 20,
      dailyRevenue: [800],
    })
    vi.mocked(readMetaHistory).mockResolvedValue([historyEntry])

    await render('store-1')

    expect(api?.state.monthlyGoal).toBe(5000)
    expect(api?.state.dailyRevenue).toEqual([800])
    expect(api?.history).toHaveLength(1)
    expect(api?.error).toBeNull()
    expect(cacheMetaPanel).not.toHaveBeenCalled()
  })

  it('mostra erro real de leitura e não entra em autosave', async () => {
    vi.mocked(fetchMetaPanel).mockRejectedValue(new Error('permission denied'))

    await render('store-1')

    expect(api?.error).toContain('permission denied')
    expect(api?.loading).toBe(false)

    await advance(2000)
    expect(saveMetaPanel).not.toHaveBeenCalled()
  })

  it('não carrega nem grava sem loja resolvida', async () => {
    await render(null, false)
    expect(fetchMetaPanel).not.toHaveBeenCalled()
    expect(api?.loading).toBe(false)
  })
})
