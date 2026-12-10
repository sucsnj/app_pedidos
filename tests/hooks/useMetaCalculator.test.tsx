// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useMetaCalculator } from '../../src/hooks/useMetaCalculator'
import { loadMetaPanel } from '../../src/lib/metaStore'
import type { MetaCalculatorParams } from '../../src/hooks/useMetaCalculator'

const notify = vi.fn()

let container: HTMLDivElement
let root: ReturnType<typeof createRoot>
let api: ReturnType<typeof useMetaCalculator> | null = null

function Harness({ storeId, ready = true }: { storeId: string | null; ready?: boolean }) {
  const params: MetaCalculatorParams = { storeId, ready, notify }
  api = useMetaCalculator(params)
  return null
}

async function render(storeId: string | null, ready = true) {
  await act(async () => {
    root.render(<Harness storeId={storeId} ready={ready} />)
  })
  if (!api) throw new Error('hook não inicializado')
  return api
}

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  window.localStorage.clear()
  notify.mockClear()
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  api = null
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
})

describe('useMetaCalculator — painel e persistência', () => {
  it('recalcula os indicadores e persiste por loja', async () => {
    await render('store-1')

    act(() => {
      api?.setMonthlyGoal('22000')
      api?.setSellers('2')
      api?.setConsideredDays('22')
    })
    act(() => {
      api?.addDailyRevenue('1000\n2000')
    })

    expect(api?.state.dailyRevenue).toEqual([1000, 2000])
    expect(api?.metrics.totalSold).toBe(3000)
    expect(api?.metrics.todayGoal).toBe(950)

    const persisted = loadMetaPanel('store-1')
    expect(persisted.state.monthlyGoal).toBe(22000)
    expect(persisted.state.dailyRevenue).toEqual([1000, 2000])
    expect(loadMetaPanel('store-2').state.monthlyGoal).toBe(0)
  })

  it('guarda o dia no histórico e o reset preserva o histórico', async () => {
    await render('store-1')

    act(() => {
      api?.setMonthlyGoal('22000')
      api?.addDailyRevenue('1000')
    })

    let saved = false
    act(() => {
      saved = api?.saveDay('create') ?? false
    })
    expect(saved).toBe(true)
    expect(api?.history).toHaveLength(1)
    expect(loadMetaPanel('store-1').history).toHaveLength(1)

    act(() => {
      api?.resetPanel()
    })
    expect(api?.state.dailyRevenue).toHaveLength(0)
    expect(api?.monthlyGoalInput).toBe('')
    expect(api?.history).toHaveLength(1)
  })

  it('recarrega o painel ao trocar de loja', async () => {
    await render('store-1')
    act(() => {
      api?.setMonthlyGoal('10000')
      api?.addDailyRevenue('500')
    })

    await render('store-2')
    expect(api?.state.monthlyGoal).toBe(0)
    expect(api?.state.dailyRevenue).toHaveLength(0)

    await render('store-1')
    expect(api?.state.monthlyGoal).toBe(10000)
    expect(api?.state.dailyRevenue).toEqual([500])
  })

  it('restaura backup mesclando o histórico por data', async () => {
    await render('store-1')
    act(() => {
      api?.setMonthlyGoal('22000')
      api?.addDailyRevenue('1000')
    })
    act(() => {
      api?.saveDay('create')
    })
    const existing = api?.history[0]
    if (!existing) throw new Error('histórico não criado')

    const backup = JSON.stringify({
      state: { monthlyGoal: 50000, sellers: 2, consideredDays: 22, dailyRevenue: [1500] },
      history: [
        existing,
        {
          id: 'extra',
          date: '2026-09-30',
          monthlyGoal: 10000,
          sellers: 1,
          consideredDays: 20,
          dailyRevenue: [800],
          createdAt: '2026-09-30T10:00:00.000Z',
          updatedAt: '2026-09-30T10:00:00.000Z',
        },
      ],
    })

    let restored = false
    act(() => {
      restored = api?.importBackup(backup, 'merge') ?? false
    })
    expect(restored).toBe(true)
    expect(api?.history).toHaveLength(2)
    expect(api?.state.monthlyGoal).toBe(50000)
    expect(api?.state.dailyRevenue).toEqual([1500])
  })
})
