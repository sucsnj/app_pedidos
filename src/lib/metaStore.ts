import { supabase } from './supabase'
import { sanitizeDailyRevenue, sanitizeHistoryEntry, sortHistoryDesc } from './metaMetrics'
import type {
  MetaClosing,
  MetaClosingInsert,
  MetaPanel,
  MetaPanelInsert,
  Recordish,
} from '../types/database'
import type { MetaHistoryEntry, MetaState } from '../types/meta'

function panelState(row: MetaPanel): MetaState {
  return {
    monthlyGoal: Number(row.monthly_goal) || 0,
    sellers: Math.max(1, Math.floor(Number(row.sellers) || 1)),
    consideredDays: Math.max(1, Math.floor(Number(row.considered_days) || 22)),
    countedDays: Math.max(0, Math.floor(Number(row.counted_days) || 0)),
    dailyRevenue: sanitizeDailyRevenue(row.daily_revenue),
    bonusRevenue: sanitizeDailyRevenue(row.bonus_revenue),
  }
}

function closingEntry(row: MetaClosing): MetaHistoryEntry | null {
  return sanitizeHistoryEntry({
    id: row.id,
    date: row.closing_date,
    monthlyGoal: Number(row.monthly_goal) || 0,
    sellers: Number(row.sellers) || 1,
    consideredDays: Number(row.considered_days) || 22,
    countedDays: Number(row.counted_days) || 0,
    dailyRevenue: sanitizeDailyRevenue(row.daily_revenue),
    bonusRevenue: sanitizeDailyRevenue(row.bonus_revenue),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  })
}

/** Lê o painel atual da loja; `null` quando a loja ainda não tem painel salvo. */
export async function fetchMetaPanel(storeId: string): Promise<MetaState | null> {
  const { data, error } = await supabase
    .from('meta_panels')
    .select('*')
    .eq('store_id', storeId)
    .maybeSingle()
  if (error) throw error
  return data ? panelState(data) : null
}

/** Grava (upsert) o painel atual da loja. */
export async function saveMetaPanel(
  storeId: string,
  state: MetaState,
): Promise<void> {
  const payload: Recordish<MetaPanelInsert> = {
    store_id: storeId,
    monthly_goal: state.monthlyGoal,
    sellers: state.sellers,
    considered_days: state.consideredDays,
    counted_days: state.countedDays,
    daily_revenue: state.dailyRevenue,
    bonus_revenue: state.bonusRevenue,
  }
  const { error } = await supabase
    .from('meta_panels')
    .upsert(payload, { onConflict: 'store_id' })
  if (error) throw error
}

/** Histórico de fechamentos da loja (mais recente primeiro). */
export async function fetchMetaHistory(
  storeId: string,
  limit = 120,
): Promise<MetaHistoryEntry[]> {
  const { data, error } = await supabase
    .from('meta_closings')
    .select('*')
    .eq('store_id', storeId)
    .order('closing_date', { ascending: false })
    .limit(limit)
  if (error) throw error
  const entries = data
    .map(closingEntry)
    .filter((entry): entry is MetaHistoryEntry => entry !== null)
  return sortHistoryDesc(entries)
}

export interface MetaClosingInput {
  date: string
  monthlyGoal: number
  sellers: number
  consideredDays: number
  countedDays: number
  dailyRevenue: number[]
  bonusRevenue: number[]
}

/**
 * Grava (upsert por loja + data) um fechamento diário e devolve o registro
 * persistido (com o `id`/timestamps do banco).
 */
export async function saveMetaClosing(
  storeId: string,
  input: MetaClosingInput,
): Promise<MetaHistoryEntry> {
  const payload: Recordish<MetaClosingInsert> = {
    store_id: storeId,
    closing_date: input.date,
    monthly_goal: input.monthlyGoal,
    sellers: input.sellers,
    considered_days: input.consideredDays,
    counted_days: input.countedDays,
    daily_revenue: input.dailyRevenue,
    bonus_revenue: input.bonusRevenue,
  }
  const { data, error } = await supabase
    .from('meta_closings')
    .upsert(payload, { onConflict: 'store_id,closing_date' })
    .select()
    .single()
  if (error) throw error
  const entry = closingEntry(data)
  if (!entry) throw new Error('O fechamento salvo veio com data inválida.')
  return entry
}

/** Exclui um fechamento diário do histórico da loja. */
export async function deleteMetaClosing(id: string): Promise<void> {
  const { error } = await supabase.from('meta_closings').delete().eq('id', id)
  if (error) throw error
}
