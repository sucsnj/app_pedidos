import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  calculateMetaMetrics,
  defaultMetaState,
  formatAmountInput,
  isValidDateString,
  parseDailyRevenueBatch,
  parseNonNegativeInt,
  parsePositiveInt,
  sanitizeAmountInput,
  sanitizeHistoryEntry,
  sanitizeMetaState,
  sortHistoryDesc,
} from '../lib/metaMetrics'
import {
  cacheMetaHistory,
  cacheMetaPanel,
  readMetaHistory,
  readMetaPanel,
} from '../lib/localCache'
import {
  deleteMetaClosing,
  fetchMetaHistory,
  fetchMetaPanel,
  saveMetaClosing,
  saveMetaPanel,
} from '../lib/metaStore'
import { isOfflineError } from '../lib/offlineQueue'
import { formatDate, getErrorMessage, parseNumberOrNull } from '../lib/utils'
import { useOnline } from './useOnline'
import type { FlashKind } from '../types/app'
import type { MetaHistoryEntry, MetaState } from '../types/meta'

export type MetaSaveMode = 'create' | 'sum' | 'replace'

const AUTOSAVE_MS = 2000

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

function stateSignature(state: MetaState): string {
  return `${state.monthlyGoal}|${state.sellers}|${state.consideredDays}|${state.countedDays}|${state.dailyRevenue.join(',')}|${state.bonusRevenue.join(',')}`
}

function appendNewEntries(existing: number[], current: number[]): number[] {
  const startsWithSaved =
    current.length >= existing.length &&
    existing.every((value, index) => current[index] === value)
  return [...existing, ...(startsWithSaved ? current.slice(existing.length) : current)]
}

/**
 * Controller do "Calculador de Meta" (`/management`, aba Meta): parâmetros do
 * mês, lançamentos diários, indicadores derivados e fechamentos persistidos
 * por loja no Supabase (com espelho local de leitura).
 */
export function useMetaCalculator({
  storeId = null,
  ready = true,
  notify,
}: MetaCalculatorParams) {
  const [monthlyGoalInput, setMonthlyGoalInput] = useState('')
  const [sellersInput, setSellersInput] = useState('1')
  const [consideredDaysInput, setConsideredDaysInput] = useState('22')
  const [countedDaysInput, setCountedDaysInput] = useState('')
  const [dailyRevenue, setDailyRevenue] = useState<number[]>([])
  const [bonusRevenue, setBonusRevenue] = useState<number[]>([])
  const [history, setHistory] = useState<MetaHistoryEntry[]>([])
  const [closingDate, setClosingDate] = useState(localToday)
  const [loadedScope, setLoadedScope] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [reloadKey, setReloadKey] = useState(0)

  const loadedScopeRef = useRef<string | null>(null)
  const savedSignatureRef = useRef<string | null>(null)
  const saveSequenceRef = useRef(0)
  const saveErrorNotifiedRef = useRef(false)
  const panelSaveChainRef = useRef<Promise<void>>(Promise.resolve())
  const resettingScopeRef = useRef<string | null>(null)
  const resetTokenRef = useRef(0)
  const latestRef = useRef<{ scopeKey: string | null; state: MetaState; signature: string }>({
    scopeKey: null,
    state: defaultMetaState(),
    signature: stateSignature(defaultMetaState()),
  })

  const scopeKey = ready && storeId ? storeId : null
  const online = useOnline()

  const applyState = useCallback((next: MetaState): void => {
    setMonthlyGoalInput(next.monthlyGoal > 0 ? formatAmountInput(next.monthlyGoal) : '')
    setSellersInput(String(next.sellers))
    setConsideredDaysInput(String(next.consideredDays))
    setCountedDaysInput(next.countedDays > 0 ? String(next.countedDays) : '')
    setDailyRevenue(next.dailyRevenue)
    setBonusRevenue(next.bonusRevenue)
  }, [])

  const enqueuePanelSave = useCallback(
    (scope: string, snapshot: MetaState): Promise<void> => {
      const task = panelSaveChainRef.current.then(async () => {
        await saveMetaPanel(scope, snapshot)
        await cacheMetaPanel(scope, snapshot)
      })
      panelSaveChainRef.current = task.then(
        () => undefined,
        () => undefined,
      )
      return task
    },
    [],
  )

  const isCurrentScope = useCallback(
    (scope: string): boolean =>
      latestRef.current.scopeKey === scope && loadedScopeRef.current === scope,
    [],
  )

  useEffect(() => {
    if (!scopeKey) {
      setLoadedScope(null)
      setLoading(false)
      setError(null)
      loadedScopeRef.current = null
      savedSignatureRef.current = null
      saveErrorNotifiedRef.current = false
      return
    }

    let cancelled = false
    setLoading(true)
    setLoadedScope(null)
    setError(null)
    loadedScopeRef.current = null
    saveErrorNotifiedRef.current = false

    void (async () => {
      let nextState: MetaState
      let nextHistory: MetaHistoryEntry[]

      try {
        const [panel, entries] = await Promise.all([
          fetchMetaPanel(scopeKey),
          fetchMetaHistory(scopeKey),
        ])
        if (cancelled) return
        nextState = panel ?? defaultMetaState()
        nextHistory = entries
        await Promise.all([
          cacheMetaPanel(scopeKey, nextState),
          cacheMetaHistory(scopeKey, nextHistory),
        ])
      } catch (loadError) {
        if (cancelled) return
        if (isOfflineError(loadError)) {
          nextState = sanitizeMetaState(await readMetaPanel(scopeKey))
          const mirroredHistory = (await readMetaHistory(scopeKey)) ?? []
          nextHistory = sortHistoryDesc(
            mirroredHistory
              .map(sanitizeHistoryEntry)
              .filter((entry): entry is MetaHistoryEntry => entry !== null),
          )
          if (cancelled) return
        } else {
          setError(getErrorMessage(loadError))
          setLoading(false)
          return
        }
      }

      applyState(nextState)
      setHistory(nextHistory)
      setClosingDate(localToday())
      savedSignatureRef.current = stateSignature(nextState)
      loadedScopeRef.current = scopeKey
      setLoadedScope(scopeKey)
      setLoading(false)
    })()

    return () => {
      cancelled = true
    }
  }, [scopeKey, reloadKey, applyState])

  const monthlyGoal = useMemo(() => {
    const parsed = parseNumberOrNull(monthlyGoalInput)
    return parsed !== null && parsed > 0 ? parsed : 0
  }, [monthlyGoalInput])

  const sellers = useMemo(() => parsePositiveInt(sellersInput, 1), [sellersInput])
  const consideredDays = useMemo(
    () => parsePositiveInt(consideredDaysInput, 22),
    [consideredDaysInput],
  )
  const countedDays = useMemo(
    () => parseNonNegativeInt(countedDaysInput),
    [countedDaysInput],
  )

  const state = useMemo<MetaState>(
    () => ({ monthlyGoal, sellers, consideredDays, countedDays, dailyRevenue, bonusRevenue }),
    [monthlyGoal, sellers, consideredDays, countedDays, dailyRevenue, bonusRevenue],
  )

  const metrics = useMemo(() => calculateMetaMetrics(state), [state])
  const signature = useMemo(() => stateSignature(state), [state])

  useEffect(() => {
    latestRef.current = { scopeKey, state, signature }
  }, [scopeKey, state, signature])

  useEffect(() => {
    if (!scopeKey || loadedScope !== scopeKey || loading || error) return
    if (savedSignatureRef.current === signature) return

    const timer = setTimeout(() => {
      if (resettingScopeRef.current === scopeKey) return
      if (savedSignatureRef.current === signature) return
      const sequence = ++saveSequenceRef.current
      const snapshot = state
      setSaving(true)
      void enqueuePanelSave(scopeKey, snapshot)
        .then(() => {
          if (sequence !== saveSequenceRef.current) return
          if (!isCurrentScope(scopeKey)) return
          savedSignatureRef.current = signature
          saveErrorNotifiedRef.current = false
        })
        .catch((saveError) => {
          if (sequence !== saveSequenceRef.current) return
          if (!isCurrentScope(scopeKey)) return
          if (!saveErrorNotifiedRef.current) {
            saveErrorNotifiedRef.current = true
            notify(
              isOfflineError(saveError)
                ? 'Sem conexão — o painel de meta não foi salvo.'
                : `Não foi possível salvar a meta: ${getErrorMessage(saveError)}`,
              'error',
            )
          }
        })
        .finally(() => {
          if (sequence === saveSequenceRef.current) setSaving(false)
        })
    }, AUTOSAVE_MS)

    return () => clearTimeout(timer)
  }, [
    scopeKey,
    loadedScope,
    loading,
    error,
    signature,
    state,
    notify,
    enqueuePanelSave,
    isCurrentScope,
  ])

  useEffect(() => {
    if (!online) return
    const latest = latestRef.current
    const scope = latest.scopeKey
    if (!scope || loadedScopeRef.current !== scope) return
    if (resettingScopeRef.current === scope) return
    if (savedSignatureRef.current === latest.signature) return

    const sequence = ++saveSequenceRef.current
    setSaving(true)
    void enqueuePanelSave(scope, latest.state)
      .then(() => {
        if (sequence !== saveSequenceRef.current) return
        if (!isCurrentScope(scope)) return
        savedSignatureRef.current = latest.signature
        saveErrorNotifiedRef.current = false
      })
      .catch((retryError) => {
        if (sequence !== saveSequenceRef.current) return
        if (!isCurrentScope(scope)) return
        if (!saveErrorNotifiedRef.current) {
          saveErrorNotifiedRef.current = true
          notify(
            isOfflineError(retryError)
              ? 'Sem conexão — o painel de meta não foi salvo.'
              : `Não foi possível salvar a meta: ${getErrorMessage(retryError)}`,
            'error',
          )
        }
      })
      .finally(() => {
        if (sequence === saveSequenceRef.current) setSaving(false)
      })
  }, [online, enqueuePanelSave, isCurrentScope, notify])

  useEffect(() => {
    return () => {
      const latest = latestRef.current
      if (latest.scopeKey && resettingScopeRef.current === latest.scopeKey) return
      if (!latest.scopeKey || loadedScopeRef.current !== latest.scopeKey) return
      if (savedSignatureRef.current === latest.signature) return
      void enqueuePanelSave(latest.scopeKey, latest.state).catch(() => {})
    }
  }, [scopeKey, enqueuePanelSave])

  const historyForClosingDate = useMemo(
    () => history.find((entry) => entry.date === closingDate) ?? null,
    [history, closingDate],
  )

  const setMonthlyGoal = useCallback(
    (value: string) => setMonthlyGoalInput(sanitizeAmountInput(value)),
    [],
  )
  const setSellers = useCallback((value: string) => setSellersInput(value), [])
  const setConsideredDays = useCallback((value: string) => setConsideredDaysInput(value), [])
  const setCountedDays = useCallback((value: string) => setCountedDaysInput(value), [])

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

  /** Adiciona bônus (um ou vários valores). Não conta como dia. */
  const addBonusRevenue = useCallback((raw: string): number => {
    const values = parseDailyRevenueBatch(raw)
    if (values.length === 0) return 0
    setBonusRevenue((previous) => [...previous, ...values])
    return values.length
  }, [])

  const removeBonusRevenue = useCallback((index: number): void => {
    setBonusRevenue((previous) => previous.filter((_, current) => current !== index))
  }, [])

  const clearBonusRevenue = useCallback((): void => {
    setBonusRevenue([])
  }, [])

  const saveDay = useCallback(
    async (mode: MetaSaveMode): Promise<boolean> => {
      if (!scopeKey) {
        notify('Selecione uma loja para guardar o fechamento.', 'error')
        return false
      }
      if (!closingDate || !isValidDateString(closingDate)) {
        notify('Informe uma data de fechamento válida.', 'error')
        return false
      }

      const existing = history.find((entry) => entry.date === closingDate)
      const revenue =
        mode === 'sum' && existing
          ? appendNewEntries(existing.dailyRevenue, dailyRevenue)
          : [...dailyRevenue]
      const bonusRevenueToSave =
        mode === 'sum' && existing
          ? appendNewEntries(existing.bonusRevenue, bonusRevenue)
          : [...bonusRevenue]

      try {
        setSaving(true)
        const entry = await saveMetaClosing(scopeKey, {
          date: closingDate,
          monthlyGoal,
          sellers,
          consideredDays,
          countedDays,
          dailyRevenue: revenue,
          bonusRevenue: bonusRevenueToSave,
        })
        if (!isCurrentScope(scopeKey)) return false
        const nextHistory = sortHistoryDesc([
          entry,
          ...history.filter((current) => current.date !== closingDate),
        ])
        setHistory(nextHistory)
        await cacheMetaHistory(scopeKey, nextHistory)
        saveErrorNotifiedRef.current = false
        notify(`Fechamento de ${formatDateBR(closingDate)} guardado.`, 'success')
        return true
      } catch (saveError) {
        if (isCurrentScope(scopeKey)) {
          notify(
            isOfflineError(saveError)
              ? 'Sem conexão — o fechamento não foi guardado.'
              : `Não foi possível guardar o fechamento: ${getErrorMessage(saveError)}`,
            'error',
          )
        }
        return false
      } finally {
        setSaving(false)
      }
    },
    [
      scopeKey,
      closingDate,
      history,
      dailyRevenue,
      bonusRevenue,
      monthlyGoal,
      sellers,
      consideredDays,
      countedDays,
      notify,
      isCurrentScope,
    ],
  )

  const loadHistoryEntry = useCallback(
    (entry: MetaHistoryEntry): void => {
      applyState(entry)
      setClosingDate(entry.date)
      notify(`Fechamento de ${formatDateBR(entry.date)} carregado no painel.`, 'success')
    },
    [applyState, notify],
  )

  const removeHistoryEntry = useCallback(
    async (id: string): Promise<void> => {
      if (!scopeKey) return
      try {
        setSaving(true)
        await deleteMetaClosing(id)
        if (!isCurrentScope(scopeKey)) return
        const nextHistory = history.filter((entry) => entry.id !== id)
        setHistory(nextHistory)
        await cacheMetaHistory(scopeKey, nextHistory)
        notify('Fechamento excluído do histórico.', 'success')
      } catch (removeError) {
        if (isCurrentScope(scopeKey)) {
          notify(
            isOfflineError(removeError)
              ? 'Sem conexão — o fechamento não foi excluído.'
              : `Não foi possível excluir o fechamento: ${getErrorMessage(removeError)}`,
            'error',
          )
        }
      } finally {
        setSaving(false)
      }
    },
    [scopeKey, history, notify, isCurrentScope],
  )

  /** Zera apenas o painel atual (parâmetros e lançamentos); o histórico fica. */
  const resetPanel = useCallback(async (): Promise<void> => {
    if (!scopeKey) return
    const next = defaultMetaState()
    const nextSignature = stateSignature(next)
    const token = ++resetTokenRef.current
    resettingScopeRef.current = scopeKey
    try {
      setSaving(true)
      await enqueuePanelSave(scopeKey, next)
      if (!isCurrentScope(scopeKey)) return
      applyState(next)
      setClosingDate(localToday())
      savedSignatureRef.current = nextSignature
      saveErrorNotifiedRef.current = false
      notify('Painel reiniciado — o histórico de fechamentos foi preservado.', 'success')
    } catch (resetError) {
      if (isCurrentScope(scopeKey)) {
        notify(
          isOfflineError(resetError)
            ? 'Sem conexão — o painel não foi reiniciado no banco.'
            : `Não foi possível reiniciar o painel: ${getErrorMessage(resetError)}`,
          'error',
        )
      }
    } finally {
      if (resetTokenRef.current === token) resettingScopeRef.current = null
      setSaving(false)
    }
  }, [scopeKey, applyState, enqueuePanelSave, notify, isCurrentScope])

  const reload = useCallback((): void => {
    setReloadKey((current) => current + 1)
  }, [])

  return {
    state,
    metrics,
    monthlyGoalInput,
    sellersInput,
    consideredDaysInput,
    countedDaysInput,
    setMonthlyGoal,
    setSellers,
    setConsideredDays,
    setCountedDays,
    dailyRevenue,
    addDailyRevenue,
    removeDailyRevenue,
    clearDailyRevenue,
    bonusRevenue,
    addBonusRevenue,
    removeBonusRevenue,
    clearBonusRevenue,
    closingDate,
    setClosingDate,
    historyForClosingDate,
    history,
    saveDay,
    loadHistoryEntry,
    removeHistoryEntry,
    resetPanel,
    loading,
    saving,
    error,
    reload,
  }
}
