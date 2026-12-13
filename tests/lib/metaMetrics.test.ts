import { describe, expect, it } from 'vitest'
import {
  calculateMetaMetrics,
  defaultMetaState,
  mergeHistoryByDate,
  parseDailyRevenueBatch,
  parseNonNegativeInt,
  parsePositiveInt,
  sanitizeAmountInput,
  sanitizeHistoryEntry,
  sanitizeMetaState,
  sortHistoryDesc,
} from '../../src/lib/metaMetrics'
import type { MetaHistoryEntry } from '../../src/types/meta'

function entry(overrides: Partial<MetaHistoryEntry>): MetaHistoryEntry {
  return {
    id: 'entry-1',
    date: '2026-10-01',
    monthlyGoal: 0,
    sellers: 1,
    consideredDays: 22,
    countedDays: 0,
    dailyRevenue: [],
    bonusRevenue: [],
    createdAt: '2026-10-01T10:00:00.000Z',
    updatedAt: '2026-10-01T10:00:00.000Z',
    ...overrides,
  }
}

describe('metaMetrics — estado padrão', () => {
  it('começa sem meta, 1 vendedor, 22 dias e nenhum lançamento', () => {
    const state = defaultMetaState()
    expect(state).toEqual({
      monthlyGoal: 0,
      sellers: 1,
      consideredDays: 22,
      countedDays: 0,
      bonusRevenue: [],
      dailyRevenue: [],
    })

    const metrics = calculateMetaMetrics(state)
    expect(metrics.daysLogged).toBe(0)
    expect(metrics.daysRemaining).toBe(22)
    expect(metrics.totalSold).toBe(0)
    expect(metrics.progressPercentage).toBe(0)
    expect(metrics.plannedDailyGoal).toBe(0)
    expect(metrics.todayGoal).toBe(0)
    expect(metrics.bestDay).toBe(0)
    expect(metrics.worstDay).toBe(0)
  })
})

describe('metaMetrics — cálculo do ciclo', () => {
  it('calcula total, falta, progresso e metas recalculadas', () => {
    const metrics = calculateMetaMetrics({
      monthlyGoal: 22000,
      sellers: 2,
      consideredDays: 22,
      countedDays: 0,
      bonusRevenue: [],
      dailyRevenue: [1000, 2000],
    })

    expect(metrics.daysLogged).toBe(2)
    expect(metrics.daysRemaining).toBe(20)
    expect(metrics.totalSold).toBe(3000)
    expect(metrics.differenceToGoal).toBe(19000)
    expect(metrics.progressPercentage).toBe(13.64)
    expect(metrics.plannedDailyGoal).toBe(1000)
    expect(metrics.todayGoal).toBe(950)
    expect(metrics.sellerDailyGoal).toBe(500)
    expect(metrics.sellerTodayGoal).toBe(475)
    expect(metrics.averageDaily).toBe(1500)
    expect(metrics.bestDay).toBe(2000)
    expect(metrics.worstDay).toBe(1000)
    expect(metrics.variation.direction).toBe('improvement')
    expect(metrics.variation.difference).toBe(-50)
    expect(metrics.projectedTotal).toBe(33000)
    expect(metrics.projectedDifference).toBe(11000)
    expect(metrics.daysMeetingGoal).toBe(2)
    expect(metrics.successRate).toBe(100)
    expect(metrics.averageDailyPerSeller).toBe(750)
  })

  it('usa “Dias contados” no lugar da quantidade de lançamentos quando informado', () => {
    const metrics = calculateMetaMetrics({
      monthlyGoal: 21000,
      sellers: 1,
      consideredDays: 21,
      countedDays: 13,
      bonusRevenue: [],
      dailyRevenue: [1000, 2000],
    })

    expect(metrics.daysEntered).toBe(2)
    expect(metrics.daysLogged).toBe(13)
    expect(metrics.daysRemaining).toBe(8)
    expect(metrics.todayGoal).toBe(2250)
    expect(metrics.averageDaily).toBe(230.77)
  })

  it('soma bônus nas vendas sem contar como dia', () => {
    const metrics = calculateMetaMetrics({
      monthlyGoal: 5000,
      sellers: 1,
      consideredDays: 22,
      countedDays: 0,
      dailyRevenue: [1000, 2000],
      bonusRevenue: [500],
    })

    expect(metrics.daysEntered).toBe(2)
    expect(metrics.daysLogged).toBe(2)
    expect(metrics.bonusTotal).toBe(500)
    expect(metrics.totalSold).toBe(3500)
    expect(metrics.averageDaily).toBe(1750)
  })

  it('considera a meta batida e zera a meta de hoje', () => {
    const metrics = calculateMetaMetrics({
      monthlyGoal: 1000,
      sellers: 1,
      consideredDays: 22,
      countedDays: 0,
      bonusRevenue: [],
      dailyRevenue: [1500],
    })

    expect(metrics.goalReached).toBe(true)
    expect(metrics.differenceToGoal).toBe(-500)
    expect(metrics.progressPercentage).toBe(150)
    expect(metrics.todayGoal).toBe(0)
    expect(metrics.sellerTodayGoal).toBe(0)
  })

  it('concentra o saldo no último dia quando não restam dias', () => {
    const metrics = calculateMetaMetrics({
      monthlyGoal: 1000,
      sellers: 1,
      consideredDays: 2,
      countedDays: 0,
      bonusRevenue: [],
      dailyRevenue: [200, 100],
    })

    expect(metrics.daysRemaining).toBe(0)
    expect(metrics.differenceToGoal).toBe(700)
    expect(metrics.todayGoal).toBe(700)
  })

  it('sinaliza aumento de pressão quando o ritmo está abaixo da meta', () => {
    const metrics = calculateMetaMetrics({
      monthlyGoal: 22000,
      sellers: 1,
      consideredDays: 22,
      countedDays: 0,
      bonusRevenue: [],
      dailyRevenue: [0],
    })

    expect(metrics.plannedDailyGoal).toBe(1000)
    expect(metrics.todayGoal).toBe(1047.62)
    expect(metrics.variation.direction).toBe('pressure')
    expect(metrics.variation.difference).toBe(47.62)
  })
})

describe('metaMetrics — entrada e normalização', () => {
  it('aceita colagem em lote com quebra de linha, tabulação e ponto e vírgula', () => {
    const values = parseDailyRevenueBatch(
      '1.500,00\n2000;R$ 3.000,50\tinvalido\n-5',
    )
    expect(values).toEqual([1500, 2000, 3000.5])
  })

  it('normaliza estado e fechamento inválidos', () => {
    expect(sanitizeMetaState(null)).toEqual(defaultMetaState())
    expect(sanitizeMetaState({ monthlyGoal: -10, sellers: 0, consideredDays: 0 })).toEqual(
      defaultMetaState(),
    )
    expect(sanitizeHistoryEntry({ id: '', date: 'ontem' })).toBeNull()
    expect(sanitizeHistoryEntry({ id: 'x', date: '2026-10-01' })?.monthlyGoal).toBe(0)
  })

  it('mantém apenas números e separadores na digitação monetária', () => {
    expect(sanitizeAmountInput('R$ abc1.234,56xyz')).toBe('1.234,56')
    expect(sanitizeAmountInput('12a,3b4')).toBe('12,34')
    expect(sanitizeAmountInput('texto')).toBe('')
  })

  it('valida inteiro positivo com fallback', () => {
    expect(parsePositiveInt('12', 22)).toBe(12)
    expect(parsePositiveInt('', 22)).toBe(22)
    expect(parsePositiveInt('abc', 1)).toBe(1)
    expect(parseNonNegativeInt('0')).toBe(0)
    expect(parseNonNegativeInt('8')).toBe(8)
    expect(parseNonNegativeInt('')).toBe(0)
  })

  it('mescla históricos por data mantendo o registro mais recente', () => {
    const current = [entry({ id: 'a', date: '2026-10-01', updatedAt: '2026-10-01T10:00:00.000Z' })]
    const incoming = [
      entry({ id: 'b', date: '2026-10-01', updatedAt: '2026-10-02T10:00:00.000Z' }),
      entry({ id: 'c', date: '2026-10-03' }),
    ]

    const merged = mergeHistoryByDate(current, incoming)
    expect(merged.map((item) => item.id)).toEqual(['c', 'b'])

    const sorted = sortHistoryDesc([
      entry({ id: 'old', date: '2026-09-01' }),
      entry({ id: 'new', date: '2026-10-01' }),
    ])
    expect(sorted.map((item) => item.id)).toEqual(['new', 'old'])
  })
})
