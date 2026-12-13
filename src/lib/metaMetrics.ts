import type {
  MetaHistoryEntry,
  MetaMetrics,
  MetaState,
  MetaVariationDirection,
} from '../types/meta'
import { parseNumberOrNull } from './utils'

/** Arredonda para 2 casas decimais, evitando o erro de ponto flutuante clássico. */
export function round2(value: number): number {
  if (!Number.isFinite(value)) return 0
  return Number(`${Math.round(Number(`${value}e2`))}e-2`)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function nonNegative(value: unknown, fallback = 0): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return fallback
  return round2(value)
}

function positiveInt(value: unknown, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 1) return fallback
  return Math.max(1, Math.floor(value))
}

function nonNegativeInt(value: unknown, fallback = 0): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return fallback
  return Math.floor(value)
}

/** Normaliza uma lista de faturamentos diários vinda do armazenamento/banco. */
export function sanitizeDailyRevenue(value: unknown): number[] {
  if (!Array.isArray(value)) return []
  return value
    .filter((item): item is number => typeof item === 'number' && Number.isFinite(item) && item >= 0)
    .map(round2)
}

/** Valida uma data de calendário no formato `YYYY-MM-DD` (rejeita 2026-02-31). */
export function isValidDateString(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(`${value}T00:00:00Z`)
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
}

/** Estado padrão do painel: sem meta, 1 vendedor, 22 dias e nenhum lançamento. */
export function defaultMetaState(): MetaState {
  return {
    monthlyGoal: 0,
    sellers: 1,
    consideredDays: 22,
    countedDays: 0,
    dailyRevenue: [],
    bonusRevenue: [],
  }
}

/** Normaliza um estado vindo do armazenamento para o contrato. */
export function sanitizeMetaState(raw: unknown): MetaState {
  const base = defaultMetaState()
  if (!isRecord(raw)) return base
  return {
    monthlyGoal: nonNegative(raw.monthlyGoal),
    sellers: positiveInt(raw.sellers, base.sellers),
    consideredDays: positiveInt(raw.consideredDays, base.consideredDays),
    countedDays: nonNegativeInt(raw.countedDays),
    dailyRevenue: sanitizeDailyRevenue(raw.dailyRevenue),
    bonusRevenue: sanitizeDailyRevenue(raw.bonusRevenue),
  }
}

/** Normaliza um fechamento diário `YYYY-MM-DD`; retorna `null` quando inválido. */
export function sanitizeHistoryEntry(raw: unknown): MetaHistoryEntry | null {
  if (!isRecord(raw)) return null
  const id = typeof raw.id === 'string' && raw.id.trim() !== '' ? raw.id : null
  const date = typeof raw.date === 'string' && isValidDateString(raw.date) ? raw.date : null
  if (!id || !date) return null
  const state = sanitizeMetaState(raw)
  const createdAt =
    typeof raw.createdAt === 'string' && raw.createdAt !== '' ? raw.createdAt : new Date().toISOString()
  const updatedAt =
    typeof raw.updatedAt === 'string' && raw.updatedAt !== '' ? raw.updatedAt : createdAt
  return { ...state, id, date, createdAt, updatedAt }
}

/** Histórico da data mais recente para a mais antiga. */
export function sortHistoryDesc(history: MetaHistoryEntry[]): MetaHistoryEntry[] {
  return [...history].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0))
}

/** Mescla históricos por data — em duplicidade, vale o registro mais recente. */
export function mergeHistoryByDate(
  current: MetaHistoryEntry[],
  incoming: MetaHistoryEntry[],
): MetaHistoryEntry[] {
  const byDate = new Map(current.map((entry) => [entry.date, entry]))
  for (const entry of incoming) {
    const existing = byDate.get(entry.date)
    if (!existing || entry.updatedAt >= existing.updatedAt) byDate.set(entry.date, entry)
  }
  return sortHistoryDesc([...byDate.values()])
}

/** Formata um número para o campo de texto (pt-BR, 2 casas). */
export function formatAmountInput(value: number): string {
  if (!Number.isFinite(value)) return ''
  return value.toLocaleString('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })
}

/** Mantém apenas dígitos e separadores ao digitar/colar um valor monetário. */
export function sanitizeAmountInput(raw: string): string {
  return raw.replace(/[^0-9.,]/g, '')
}

/** Inteiro positivo digitado (vazio/inválido cai no fallback). */
export function parsePositiveInt(raw: string, fallback: number): number {
  const parsed = Number.parseFloat(raw.trim().replace(',', '.'))
  return Number.isFinite(parsed) && parsed >= 1 ? Math.floor(parsed) : fallback
}

/** Inteiro não negativo digitado (vazio/inválido cai no fallback). */
export function parseNonNegativeInt(raw: string, fallback = 0): number {
  const parsed = Number.parseFloat(raw.trim().replace(',', '.'))
  return Number.isFinite(parsed) && parsed >= 0 ? Math.floor(parsed) : fallback
}

/**
 * Converte a digitação/colagem em uma lista de faturamentos diários.
 * Aceita múltiplos valores separados por quebra de linha, tabulação, ponto e vírgula
 * ou vírgula seguida de espaço, com formatação BRL ("R$ 1.500,00").
 * Valores inválidos são ignorados.
 */
export function parseDailyRevenueBatch(raw: string): number[] {
  const tokens = raw.split(/[\n\r\t;]+|,\s+/)
  const values: number[] = []
  for (const token of tokens) {
    if (token.trim() === '') continue
    const parsed = parseNumberOrNull(token)
    if (parsed !== null && parsed >= 0) values.push(round2(parsed))
  }
  return values
}

function variationDirection(difference: number): MetaVariationDirection {
  if (difference < 0) return 'improvement'
  if (difference > 0) return 'pressure'
  return 'on-track'
}

/** Motor matemático do painel: todos os indicadores derivados do estado. */
export function calculateMetaMetrics(state: MetaState): MetaMetrics {
  const monthlyGoal = Math.max(0, state.monthlyGoal)
  const sellers = Math.max(1, Math.floor(state.sellers))
  const consideredDays = Math.max(1, Math.floor(state.consideredDays))
  const dailyRevenue = sanitizeDailyRevenue(state.dailyRevenue)
  const bonusRevenue = sanitizeDailyRevenue(state.bonusRevenue)

  const daysEntered = dailyRevenue.length
  const countedDays = nonNegativeInt(state.countedDays)
  const daysLogged = countedDays > 0 ? countedDays : daysEntered
  const daysRemaining = Math.max(0, consideredDays - daysLogged)
  const bonusTotal = round2(bonusRevenue.reduce((sum, value) => sum + value, 0))
  const totalSold = round2(
    dailyRevenue.reduce((sum, value) => sum + value, bonusTotal),
  )
  const differenceToGoal = round2(monthlyGoal - totalSold)
  const goalReached = monthlyGoal > 0 && differenceToGoal <= 0
  const progressPercentage = monthlyGoal > 0 ? round2((totalSold / monthlyGoal) * 100) : 0
  const plannedDailyGoal = round2(monthlyGoal / consideredDays)

  let todayGoal = 0
  if (differenceToGoal > 0) {
    todayGoal = daysRemaining > 0 ? round2(differenceToGoal / daysRemaining) : differenceToGoal
  }

  const sellerDailyGoal = round2(plannedDailyGoal / sellers)
  const sellerTodayGoal = round2(todayGoal / sellers)

  const averageDaily = daysLogged > 0 ? round2(totalSold / daysLogged) : 0
  const bestDay = daysEntered > 0 ? Math.max(...dailyRevenue) : 0
  const worstDay = daysEntered > 0 ? Math.min(...dailyRevenue) : 0

  const variationDifference = round2(todayGoal - plannedDailyGoal)
  const projectedTotal = round2(averageDaily * consideredDays)
  const projectedDifference = round2(projectedTotal - monthlyGoal)
  const daysMeetingGoal =
    plannedDailyGoal > 0 ? dailyRevenue.filter((value) => value >= plannedDailyGoal).length : 0
  const successRate = daysLogged > 0 ? round2((daysMeetingGoal / daysLogged) * 100) : 0
  const averageDailyPerSeller = round2(averageDaily / sellers)

  return {
    daysEntered,
    daysLogged,
    daysRemaining,
    totalSold,
    bonusTotal,
    differenceToGoal,
    goalReached,
    progressPercentage,
    plannedDailyGoal,
    todayGoal,
    sellerDailyGoal,
    sellerTodayGoal,
    averageDaily,
    bestDay,
    worstDay,
    variation: { direction: variationDirection(variationDifference), difference: variationDifference },
    projectedTotal,
    projectedDifference,
    daysMeetingGoal,
    successRate,
    averageDailyPerSeller,
  }
}
