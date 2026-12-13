import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  deleteMetaClosing,
  fetchMetaHistory,
  fetchMetaPanel,
  saveMetaClosing,
  saveMetaPanel,
} from '../../src/lib/metaStore'
import { supabase } from '../../src/lib/supabase'

vi.mock('../../src/lib/supabase', () => ({
  supabase: {
    from: vi.fn(),
  },
}))

const fromMock = vi.mocked(supabase.from)

interface ChainResult {
  data?: unknown
  error?: unknown
}

function chain(result: ChainResult) {
  const promise = Promise.resolve(result)
  const api = {
    select: () => api,
    eq: () => api,
    order: () => api,
    limit: () => promise,
    maybeSingle: () => promise,
    single: () => promise,
    upsert: () => api,
    delete: () => api,
    then: promise.then.bind(promise),
    catch: promise.catch.bind(promise),
    finally: promise.finally.bind(promise),
  }
  return api
}

const panelRow = {
  store_id: 'store-1',
  monthly_goal: 50000,
  sellers: 2,
  considered_days: 22,
  counted_days: 8,
  daily_revenue: [1500, 'ignorar', 2000],
  bonus_revenue: [300, 'ignorar'],
  created_at: '2026-10-01T10:00:00.000Z',
  updated_at: '2026-10-01T10:00:00.000Z',
  created_by: null,
  updated_by: null,
}

const closingRow = {
  id: 'closing-1',
  store_id: 'store-1',
  closing_date: '2026-10-01',
  monthly_goal: 50000,
  sellers: 2,
  considered_days: 22,
  counted_days: 8,
  daily_revenue: [1500, 2000],
  bonus_revenue: [300],
  created_at: '2026-10-01T10:00:00.000Z',
  updated_at: '2026-10-01T10:00:00.000Z',
  created_by: null,
  updated_by: null,
}

beforeEach(() => {
  fromMock.mockReset()
})

describe('metaStore — Supabase', () => {
  it('lê e normaliza o painel da loja', async () => {
    fromMock.mockReturnValue(chain({ data: panelRow, error: null }) as never)

    const state = await fetchMetaPanel('store-1')

    expect(fromMock).toHaveBeenCalledWith('meta_panels')
    expect(state).toEqual({
      monthlyGoal: 50000,
      sellers: 2,
      consideredDays: 22,
      countedDays: 8,
      dailyRevenue: [1500, 2000],
      bonusRevenue: [300],
    })
  })

  it('devolve null quando a loja ainda não tem painel', async () => {
    fromMock.mockReturnValue(chain({ data: null, error: null }) as never)
    await expect(fetchMetaPanel('store-1')).resolves.toBeNull()
  })

  it('grava o painel com upsert por loja', async () => {
    const upsert = vi.fn(async () => ({ error: null }))
    fromMock.mockReturnValue({ upsert } as never)

    await saveMetaPanel('store-1', {
      monthlyGoal: 22000,
      sellers: 3,
      consideredDays: 20,
      countedDays: 5,
      dailyRevenue: [1000, 2000],
      bonusRevenue: [300],
    })

    expect(fromMock).toHaveBeenCalledWith('meta_panels')
    expect(upsert).toHaveBeenCalledWith(
      {
        store_id: 'store-1',
        monthly_goal: 22000,
        sellers: 3,
        considered_days: 20,
        counted_days: 5,
        daily_revenue: [1000, 2000],
        bonus_revenue: [300],
      },
      { onConflict: 'store_id' },
    )
  })

  it('lê o histórico ordenado e descarta datas inválidas', async () => {
    fromMock.mockReturnValue(
      chain({
        data: [
          { ...closingRow, id: 'old', closing_date: '2026-10-01' },
          { ...closingRow, id: 'new', closing_date: '2026-10-03' },
          { ...closingRow, id: 'invalid', closing_date: '2026-13-40' },
        ],
        error: null,
      }) as never,
    )

    const history = await fetchMetaHistory('store-1')

    expect(fromMock).toHaveBeenCalledWith('meta_closings')
    expect(history.map((entry) => entry.id)).toEqual(['new', 'old'])
  })

  it('grava o fechamento com upsert por loja + data e devolve o registro do banco', async () => {
    const single = vi.fn(async () => ({ data: closingRow, error: null }))
    const upsert = vi.fn(() => ({ select: () => ({ single }) }))
    fromMock.mockReturnValue({ upsert } as never)

    const entry = await saveMetaClosing('store-1', {
      date: '2026-10-01',
      monthlyGoal: 50000,
      sellers: 2,
      consideredDays: 22,
      countedDays: 8,
      dailyRevenue: [1500, 2000],
      bonusRevenue: [300],
    })

    expect(upsert).toHaveBeenCalledWith(
      {
        store_id: 'store-1',
        closing_date: '2026-10-01',
        monthly_goal: 50000,
        sellers: 2,
        considered_days: 22,
        counted_days: 8,
        daily_revenue: [1500, 2000],
        bonus_revenue: [300],
      },
      { onConflict: 'store_id,closing_date' },
    )
    expect(entry.id).toBe('closing-1')
    expect(entry.countedDays).toBe(8)
    expect(entry.dailyRevenue).toEqual([1500, 2000])
    expect(entry.bonusRevenue).toEqual([300])
  })

  it('exclui um fechamento pelo id', async () => {
    const eq = vi.fn(async () => ({ error: null }))
    const remove = vi.fn(() => ({ eq }))
    fromMock.mockReturnValue({ delete: remove } as never)

    await deleteMetaClosing('closing-1')

    expect(fromMock).toHaveBeenCalledWith('meta_closings')
    expect(remove).toHaveBeenCalled()
    expect(eq).toHaveBeenCalledWith('id', 'closing-1')
  })
})
