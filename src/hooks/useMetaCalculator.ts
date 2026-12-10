import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  calculateMetaMetrics,
  formatAmountInput,
  mergeHistoryByDate,
  parseDailyRevenueBatch,
  parsePositiveInt,
  sortHistoryDesc,
} from '../lib/metaMetrics'
import {
  downloadMetaBackup,
  loadMetaPanel,
  metaScopeKey,
  parseBackupText,
  saveMetaPanel,
} from '../lib/metaStore'
import { formatDate, newId, parseNumberOrNull } from '../lib/utils'
import type { FlashKind } from '../types/app'
import type { MetaHistoryEntry, MetaState } from '../types/meta'

export type MetaSaveMode = 'create' | 'sum' | 'replace'
export type MetaRestoreMode = 'merge' | 'replace'

export interface MetaCalculatorParams {
  storeId?: string | null
  /** A loja já foi resolvida? Enquanto não, o painel não é carregado nem gravado. */
  ready?: boolean
  notify: (message: string, kind?: FlashKind) => void
}

function pad(value: number): string {
  return value < 10 ? `0${value}` : String(value)
}

function localToday(): string {
  const now = new Date()
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
}

function formatDateBR(date: string): string {
  return formatDate(new Date(`${date}T12:00:00`))
}

/**
 * Controller do "Calculador de Meta" (`/management`, aba Meta): parâmetros do
 * mês, lançamentos diários, indicadores derivados, fechamentos salvos e backup.
 */
export function useMetaCalculator({
  storeId = null,
  ready = true,
  notify,
}: MetaCalculatorParams) {
  const [monthlyGoalInput, setMonthlyGoalInput] = useState('')
  const [sellersInput, setSellersInput] = useState('1')
  const [consideredDaysInput, setConsideredDaysInput] = useState('22')
  const [dailyRevenue, setDailyRevenue] = useState<number[]>([])
  const [history, setHistory] = useState<MetaHistoryEntry[]>([])
  const [closingDate, setClosingDate] = useState(localToday)
  const [loadedScope, setLoadedScope] = useState<string | null>(null)

  const scopeKey = ready ? metaScopeKey(storeId) : null

  // Trocar de loja recarrega o painel daquela loja (reset no render, antes de
  // pintar a tela). Sem loja resolvida, nada é carregado nem gravado.
  if (scopeKey !== loadedScope) {
    setLoadedScope(scopeKey)
    if (scopeKey) {
      const data = loadMetaPanel(storeId)
      setMonthlyGoalInput(
        data.state.monthlyGoal > 0 ? formatAmountInput(data.state.monthlyGoal) : '',
      )
      setSellersInput(String(data.state.sellers))
      setConsideredDaysInput(String(data.state.consideredDays))
      setDailyRevenue(data.state.dailyRevenue)
      setHistory(data.history)
      setClosingDate(localToday())
    }
  }

  const monthlyGoal = useMemo(() => {
    const parsed = parseNumberOrNull(monthlyGoalInput)
    return parsed !== null && parsed > 0 ? parsed : 0
  }, [monthlyGoalInput])

  const sellers = useMemo(
    () => parsePositiveInt(sellersInput, 1),
    [sellersInput],
  )
  const consideredDays = useMemo(
    () => parsePositiveInt(consideredDaysInput, 22),
    [consideredDaysInput],
  )

  const state = useMemo<MetaState>(
    () => ({ monthlyGoal, sellers, consideredDays, dailyRevenue }),
    [monthlyGoal, sellers, consideredDays, dailyRevenue],
  )

  const metrics = useMemo(() => calculateMetaMetrics(state), [state])

  useEffect(() => {
    if (!scopeKey) return
    saveMetaPanel(storeId, { state, history })
  }, [scopeKey, storeId, state, history])

  const historyForClosingDate = useMemo(
    () => history.find((entry) => entry.date === closingDate) ?? null,
    [history, closingDate],
  )

  const setMonthlyGoal = useCallback((value: string) => setMonthlyGoalInput(value), [])
  const setSellers = useCallback((value: string) => setSellersInput(value), [])
  const setConsideredDays = useCallback((value: string) => setConsideredDaysInput(value), [])

  /** Adiciona um ou vários dias (colagem em lote). Retorna quantos foram aceitos. */
  const addDailyRevenue = useCallback((raw: string): number => {
    const values = parseDailyRevenueBatch(raw)
    if (values.length === 0) return 0
    setDailyRevenue((previous) => [...previous, ...values])
    return values.length
  }, [])

  const removeDailyRevenue = useCallback((index: number): void => {
    setDailyRevenue((previous) => previous.filter((_, current) => current !== index))
  }, [])

  const clearDailyRevenue = useCallback((): void => {
    setDailyRevenue([])
  }, [])

  const saveDay = useCallback(
    (mode: MetaSaveMode): boolean => {
      if (!closingDate) {
        notify('Informe a data do fechamento.', 'error')
        return false
      }
      const existing = history.find((entry) => entry.date === closingDate)
      const now = new Date().toISOString()
      let entry: MetaHistoryEntry

      if (existing) {
        const revenue =
          mode === 'sum' ? [...existing.dailyRevenue, ...dailyRevenue] : [...dailyRevenue]
        entry = {
          ...existing,
          monthlyGoal,
          sellers,
          consideredDays,
          dailyRevenue: revenue,
          updatedAt: now,
        }
      } else {
        entry = {
          id: newId(),
          date: closingDate,
          monthlyGoal,
          sellers,
          consideredDays,
          dailyRevenue: [...dailyRevenue],
          createdAt: now,
          updatedAt: now,
        }
      }

      const nextHistory = sortHistoryDesc([
        entry,
        ...history.filter((current) => current.date !== closingDate),
      ])
      setHistory(nextHistory)
      downloadMetaBackup(state, nextHistory, closingDate)
      notify(`Fechamento de ${formatDateBR(closingDate)} guardado — backup baixado.`, 'success')
      return true
    },
    [closingDate, history, dailyRevenue, monthlyGoal, sellers, consideredDays, state, notify],
  )

  const loadHistoryEntry = useCallback(
    (entry: MetaHistoryEntry): void => {
      setMonthlyGoalInput(
        entry.monthlyGoal > 0 ? formatAmountInput(entry.monthlyGoal) : '',
      )
      setSellersInput(String(entry.sellers))
      setConsideredDaysInput(String(entry.consideredDays))
      setDailyRevenue([...entry.dailyRevenue])
      setClosingDate(entry.date)
      notify(`Fechamento de ${formatDateBR(entry.date)} carregado no painel.`, 'success')
    },
    [notify],
  )

  const removeHistoryEntry = useCallback(
    (id: string): void => {
      setHistory((previous) => previous.filter((entry) => entry.id !== id))
      notify('Fechamento excluído do histórico.', 'success')
    },
    [notify],
  )

  /** Zera apenas o painel atual (parâmetros e lançamentos); o histórico fica. */
  const resetPanel = useCallback((): void => {
    setMonthlyGoalInput('')
    setSellersInput('1')
    setConsideredDaysInput('22')
    setDailyRevenue([])
    setClosingDate(localToday())
    notify('Painel reiniciado — o histórico de fechamentos foi preservado.', 'success')
  }, [notify])

  const exportBackup = useCallback((): void => {
    downloadMetaBackup(state, history, closingDate || localToday())
    notify('Backup exportado.', 'success')
  }, [state, history, closingDate, notify])

  const importBackup = useCallback(
    (text: string, mode: MetaRestoreMode): boolean => {
      const backup = parseBackupText(text)
      if (!backup) {
        notify('Arquivo de backup inválido — selecione um .json gerado pelo app.', 'error')
        return false
      }
      setMonthlyGoalInput(
        backup.state.monthlyGoal > 0 ? formatAmountInput(backup.state.monthlyGoal) : '',
      )
      setSellersInput(String(backup.state.sellers))
      setConsideredDaysInput(String(backup.state.consideredDays))
      setDailyRevenue(backup.state.dailyRevenue)
      setHistory(
        mode === 'merge'
          ? mergeHistoryByDate(history, backup.history)
          : sortHistoryDesc(backup.history),
      )
      notify(
        mode === 'merge'
          ? 'Backup restaurado — histórico mesclado por data.'
          : 'Backup restaurado — dados substituídos.',
        'success',
      )
      return true
    },
    [history, notify],
  )

  return {
    state,
    metrics,
    monthlyGoalInput,
    sellersInput,
    consideredDaysInput,
    setMonthlyGoal,
    setSellers,
    setConsideredDays,
    dailyRevenue,
    addDailyRevenue,
    removeDailyRevenue,
    clearDailyRevenue,
    closingDate,
    setClosingDate,
    historyForClosingDate,
    history,
    saveDay,
    loadHistoryEntry,
    removeHistoryEntry,
    resetPanel,
    exportBackup,
    importBackup,
  }
}
