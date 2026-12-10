import type { MetaBackup, MetaHistoryEntry, MetaState } from '../types/meta'
import {
  defaultMetaState,
  sanitizeHistoryEntry,
  sanitizeMetaState,
  sortHistoryDesc,
} from './metaMetrics'

const STATE_PREFIX = 'pedidos:meta:state:'
const HISTORY_PREFIX = 'pedidos:meta:history:'
const GLOBAL_SCOPE = 'global'

export interface MetaPanelData {
  state: MetaState
  history: MetaHistoryEntry[]
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** Escopo de armazenamento do painel — uma meta por loja (sem loja = global). */
export function metaScopeKey(storeId: string | null | undefined): string {
  const trimmed = storeId?.trim() ?? ''
  return trimmed === '' ? GLOBAL_SCOPE : trimmed
}

/** Lê o painel (estado + histórico) da loja do navegador. */
export function loadMetaPanel(storeId: string | null | undefined): MetaPanelData {
  const scope = metaScopeKey(storeId)
  let state = defaultMetaState()
  let history: MetaHistoryEntry[] = []

  try {
    const rawState = window.localStorage.getItem(STATE_PREFIX + scope)
    if (rawState) state = sanitizeMetaState(JSON.parse(rawState))
  } catch {
    state = defaultMetaState()
  }

  try {
    const rawHistory = window.localStorage.getItem(HISTORY_PREFIX + scope)
    if (rawHistory) {
      const parsed: unknown = JSON.parse(rawHistory)
      if (Array.isArray(parsed)) {
        history = parsed
          .map(sanitizeHistoryEntry)
          .filter((entry): entry is MetaHistoryEntry => entry !== null)
      }
    }
  } catch {
    history = []
  }

  return { state, history: sortHistoryDesc(history) }
}

/** Grava o painel (estado + histórico) da loja do navegador. */
export function saveMetaPanel(
  storeId: string | null | undefined,
  data: MetaPanelData,
): void {
  const scope = metaScopeKey(storeId)
  try {
    window.localStorage.setItem(STATE_PREFIX + scope, JSON.stringify(data.state))
    window.localStorage.setItem(HISTORY_PREFIX + scope, JSON.stringify(data.history))
  } catch {
    // Sem storage disponível (modo privado) — segue sem persistir.
  }
}

/** Nome do arquivo de backup de um dia. */
export function backupFileName(date: string): string {
  return `backup-meta-${date}.json`
}

/**
 * Monta e dispara o download do backup (estado atual + histórico completo).
 * Retorna o payload gerado mesmo quando o download não está disponível.
 */
export function downloadMetaBackup(
  state: MetaState,
  history: MetaHistoryEntry[],
  date: string,
): MetaBackup {
  const backup: MetaBackup = {
    app: 'pedidos-meta',
    version: 1,
    exportedAt: new Date().toISOString(),
    state,
    history: sortHistoryDesc(history),
  }

  if (typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') {
    return backup
  }

  try {
    const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = backupFileName(date)
    document.body.appendChild(anchor)
    anchor.click()
    anchor.remove()
    window.setTimeout(() => URL.revokeObjectURL(url), 0)
  } catch {
    // Ambiente sem download (ex.: testes) — o payload ainda é retornado.
  }

  return backup
}

/** Lê o conteúdo de um backup `.json`; devolve `null` quando o formato é inválido. */
export function parseBackupText(text: string): MetaBackup | null {
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    return null
  }
  if (!isRecord(parsed)) return null
  const stateRecord = isRecord(parsed.state) ? parsed.state : null
  if (!stateRecord) return null

  const historySource = Array.isArray(parsed.history) ? parsed.history : []
  const history = historySource
    .map(sanitizeHistoryEntry)
    .filter((entry): entry is MetaHistoryEntry => entry !== null)

  return {
    app: typeof parsed.app === 'string' ? parsed.app : 'pedidos-meta',
    version: typeof parsed.version === 'number' ? parsed.version : 1,
    exportedAt:
      typeof parsed.exportedAt === 'string' ? parsed.exportedAt : new Date().toISOString(),
    state: sanitizeMetaState(stateRecord),
    history: sortHistoryDesc(history),
  }
}
