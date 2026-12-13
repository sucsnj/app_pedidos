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

function deferred<T = void>() {
  let resolve!: (value: T | PromiseLike<T>) => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise
    reject = rejectPromise
  })
  return { promise, resolve, reject }
}

const historyEntry: MetaHistoryEntry = {
  id: 'entry-1',
  date: '2026-10-01',
  monthlyGoal: 22000,
  sellers: 2,
  consideredDays: 22,
  countedDays: 0,
  dailyRevenue: [1000],
  bonusRevenue: [],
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
      countedDays: 0,
      bonusRevenue: [],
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

  it('mantém apenas números e separadores no campo da meta', async () => {
    await render('store-1')

    act(() => {
      api?.setMonthlyGoal('R$ abc1.234,56xyz')
    })

    expect(api?.monthlyGoalInput).toBe('1.234,56')
  })

  it('aplica os dias contados no cálculo e no fechamento', async () => {
    await render('store-1')

    act(() => {
      api?.setConsideredDays('21')
      api?.setCountedDays('13')
      api?.addDailyRevenue('1000')
      api?.addDailyRevenue('2000')
    })

    expect(api?.metrics.daysEntered).toBe(2)
    expect(api?.metrics.daysLogged).toBe(13)
    expect(api?.metrics.daysRemaining).toBe(8)

    vi.mocked(saveMetaClosing).mockResolvedValue({
      ...historyEntry,
      consideredDays: 21,
      countedDays: 13,
      dailyRevenue: [1000, 2000],
    })
    await act(async () => {
      await api?.saveDay('create')
    })

    expect(saveMetaClosing).toHaveBeenCalledWith(
      'store-1',
      expect.objectContaining({
        consideredDays: 21,
        countedDays: 13,
        dailyRevenue: [1000, 2000],
      }),
    )
  })

  it('soma bônus no total sem contar como dia e guarda no fechamento', async () => {
    await render('store-1')

    act(() => {
      api?.addDailyRevenue('1000')
      api?.addBonusRevenue('500')
    })

    expect(api?.metrics.daysEntered).toBe(1)
    expect(api?.metrics.daysLogged).toBe(1)
    expect(api?.metrics.bonusTotal).toBe(500)
    expect(api?.metrics.totalSold).toBe(1500)

    vi.mocked(saveMetaClosing).mockResolvedValue({
      ...historyEntry,
      dailyRevenue: [1000],
      bonusRevenue: [500],
    })
    await act(async () => {
      await api?.saveDay('create')
    })

    expect(saveMetaClosing).toHaveBeenCalledWith(
      'store-1',
      expect.objectContaining({ dailyRevenue: [1000], bonusRevenue: [500] }),
    )
  })

  it('serializa as gravações do painel para manter o snapshot mais novo por último', async () => {
    const first = deferred()
    const second = deferred()
    vi.mocked(saveMetaPanel)
      .mockImplementationOnce(() => first.promise)
      .mockImplementationOnce(() => second.promise)

    await render('store-1')

    act(() => {
      api?.setMonthlyGoal('1000')
    })
    await advance(2000)
    expect(saveMetaPanel).toHaveBeenCalledTimes(1)

    act(() => {
      api?.setMonthlyGoal('2000')
    })
    await advance(2000)
    expect(saveMetaPanel).toHaveBeenCalledTimes(1)

    await act(async () => {
      first.resolve()
      for (let index = 0; index < 8; index += 1) await Promise.resolve()
    })
    expect(saveMetaPanel).toHaveBeenCalledTimes(2)
    expect(vi.mocked(saveMetaPanel).mock.calls[1][1]).toEqual(
      expect.objectContaining({ monthlyGoal: 2000 }),
    )

    await act(async () => {
      second.resolve()
      for (let index = 0; index < 8; index += 1) await Promise.resolve()
    })
    expect(api?.state.monthlyGoal).toBe(2000)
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
      countedDays: 0,
      bonusRevenue: [],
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
      countedDays: 0,
      bonusRevenue: [],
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
      countedDays: 0,
      bonusRevenue: [],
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
      countedDays: 0,
      bonusRevenue: [],
      dailyRevenue: [],
    })
    expect(api?.state.dailyRevenue).toHaveLength(0)
    expect(api?.history).toHaveLength(1)
  })

  it('mantém o painel atual quando o reset falha no banco', async () => {
    const state: MetaState = {
      monthlyGoal: 22000,
      sellers: 2,
      consideredDays: 22,
      countedDays: 0,
      bonusRevenue: [],
      dailyRevenue: [1000],
    }
    vi.mocked(fetchMetaPanel).mockResolvedValue(state)
    vi.mocked(saveMetaPanel).mockRejectedValueOnce(new Error('falha ao gravar'))

    await render('store-1')

    await act(async () => {
      await api?.resetPanel()
    })

    expect(api?.state).toEqual(state)
    expect(api?.monthlyGoalInput).toBe('22.000,00')
    expect(notify).toHaveBeenCalledWith(
      expect.stringContaining('Não foi possível reiniciar o painel'),
      'error',
    )
  })

  it('não aplica um reset concluído depois da troca de loja', async () => {
    const stateA: MetaState = {
      monthlyGoal: 22000,
      sellers: 2,
      consideredDays: 22,
      countedDays: 0,
      bonusRevenue: [],
      dailyRevenue: [1000],
    }
    const stateB: MetaState = {
      monthlyGoal: 33000,
      sellers: 3,
      consideredDays: 20,
      countedDays: 0,
      bonusRevenue: [],
      dailyRevenue: [2000],
    }
    vi.mocked(fetchMetaPanel).mockImplementation(async (storeId) =>
      storeId === 'store-1' ? stateA : stateB,
    )
    const gate = deferred()
    vi.mocked(saveMetaPanel).mockImplementationOnce(() => gate.promise)

    await render('store-1')

    let pending: Promise<void> | undefined
    act(() => {
      pending = api?.resetPanel()
    })

    await act(async () => {
      root.render(<Harness storeId="store-2" />)
    })
    await settle()
    expect(api?.state).toEqual(stateB)

    await act(async () => {
      gate.resolve()
      await pending
    })
    expect(api?.state).toEqual(stateB)
  })

  it('cai para o espelho local quando a leitura falha por falta de rede', async () => {
    vi.mocked(isOfflineError).mockReturnValue(true)
    vi.mocked(fetchMetaPanel).mockRejectedValue(new TypeError('Failed to fetch'))
    vi.mocked(fetchMetaHistory).mockRejectedValue(new TypeError('Failed to fetch'))
    vi.mocked(readMetaPanel).mockResolvedValue({
      monthlyGoal: 5000,
      sellers: 3,
      consideredDays: 20,
      countedDays: 0,
      bonusRevenue: [],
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

  it('normaliza o espelho offline antes de aplicar painel e histórico', async () => {
    vi.mocked(isOfflineError).mockReturnValue(true)
    vi.mocked(fetchMetaPanel).mockRejectedValue(new TypeError('Failed to fetch'))
    vi.mocked(fetchMetaHistory).mockRejectedValue(new TypeError('Failed to fetch'))
    vi.mocked(readMetaPanel).mockResolvedValue({
      monthlyGoal: 'invalido',
      sellers: 0,
      consideredDays: 0,
      dailyRevenue: [800, 'x', -5],
    } as unknown as MetaState)
    vi.mocked(readMetaHistory).mockResolvedValue([
      { id: '', date: '2026-10-01' },
      { ...historyEntry, dailyRevenue: [1000, 'x'] },
    ] as unknown as MetaHistoryEntry[])

    await render('store-1')

    expect(api?.state).toEqual({
      monthlyGoal: 0,
      sellers: 1,
      consideredDays: 22,
      countedDays: 0,
      bonusRevenue: [],
      dailyRevenue: [800],
    })
    expect(api?.history).toHaveLength(1)
    expect(api?.history[0].id).toBe('entry-1')
    expect(api?.history[0].dailyRevenue).toEqual([1000])
  })

  it('reenvia o autosave pendente quando a conexão volta', async () => {
    await render('store-1')
    await act(async () => {
      window.dispatchEvent(new Event('offline'))
    })

    vi.mocked(saveMetaPanel).mockRejectedValueOnce(new Error('falha ao gravar'))
    act(() => {
      api?.setMonthlyGoal('22000')
    })
    await advance(2000)
    expect(saveMetaPanel).toHaveBeenCalledTimes(1)

    vi.mocked(saveMetaPanel).mockResolvedValue(undefined)
    await act(async () => {
      window.dispatchEvent(new Event('online'))
      for (let index = 0; index < 8; index += 1) await Promise.resolve()
    })

    expect(saveMetaPanel).toHaveBeenCalledTimes(2)
    expect(vi.mocked(saveMetaPanel).mock.calls[1][1]).toEqual(
      expect.objectContaining({ monthlyGoal: 22000 }),
    )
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
