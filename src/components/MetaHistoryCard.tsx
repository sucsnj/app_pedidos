import type { ChangeEvent } from 'react'
import {
  ChevronRight,
  Download,
  FolderOpen,
  History,
  Save,
  Trash2,
  Upload,
} from 'lucide-react'
import { calculateMetaMetrics } from '../lib/metaMetrics'
import { formatCurrency, formatDate, formatPercentage } from '../lib/utils'
import { inputClass } from './ui'
import { CollapsibleCard } from './CollapsibleCard'
import type { MetaHistoryEntry } from '../types/meta'

interface MetaHistoryCardProps {
  history: MetaHistoryEntry[]
  closingDate: string
  hasClosingForDate: boolean
  canSave: boolean
  onClosingDateChange: (value: string) => void
  onSaveDay: () => void
  onLoadEntry: (entry: MetaHistoryEntry) => void
  onDeleteEntry: (id: string) => void
  onExport: () => void
  onImport: (text: string, mode: 'merge' | 'replace') => boolean
}

function progressTone(percentage: number): string {
  if (percentage >= 100) return 'bg-emerald-100 text-emerald-700'
  if (percentage >= 75) return 'bg-amber-100 text-amber-700'
  return 'bg-gray-100 text-gray-600'
}

/** Fechamentos diários: guardar o dia, histórico, carregar/excluir e backup. */
export function MetaHistoryCard({
  history,
  closingDate,
  hasClosingForDate,
  canSave,
  onClosingDateChange,
  onSaveDay,
  onLoadEntry,
  onDeleteEntry,
  onExport,
  onImport,
}: MetaHistoryCardProps) {
  const handleFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    let text: string
    try {
      text = await file.text()
    } catch {
      return
    }
    const merge = window.confirm(
      'Restaurar backup.\n\nOK = Mesclar o histórico por data\nCancelar = ver opção de substituir tudo',
    )
    if (!merge) {
      const replace = window.confirm(
        'Substituir todos os dados atuais pelo backup? Esta ação não pode ser desfeita.',
      )
      if (!replace) return
    }
    onImport(text, merge ? 'merge' : 'replace')
  }

  const handleLoad = (entry: MetaHistoryEntry) => {
    const confirmed = window.confirm(
      `Carregar o fechamento de ${formatDate(new Date(`${entry.date}T12:00:00`))} no painel? Os lançamentos atuais serão substituídos.`,
    )
    if (confirmed) onLoadEntry(entry)
  }

  const handleDelete = (entry: MetaHistoryEntry) => {
    const confirmed = window.confirm(
      `Excluir o fechamento de ${formatDate(new Date(`${entry.date}T12:00:00`))} do histórico?`,
    )
    if (confirmed) onDeleteEntry(entry.id)
  }

  return (
    <CollapsibleCard
      storageKey="management-meta-historico"
      title="Histórico de fechamentos"
      subtitle="Guarde o dia para salvar um backup e revisar os lançamentos depois."
      icon={<History className="h-5 w-5" />}
      accent="emerald"
      badge={<span className="text-xs text-gray-500">{history.length} dia(s)</span>}
    >
      <div className="flex flex-col gap-2 lg:flex-row lg:items-end">
        <label className="block lg:w-48">
          <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-gray-500">
            Data do fechamento
          </span>
          <input
            type="date"
            value={closingDate}
            onChange={(event) => onClosingDateChange(event.target.value)}
            aria-label="Data do fechamento"
            className={inputClass}
          />
        </label>
        <button
          type="button"
          onClick={onSaveDay}
          disabled={!canSave}
          title={
            canSave
              ? 'Guardar o dia no histórico e baixar o backup'
              : 'Lance ao menos um dia para guardar'
          }
          className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-wine-500 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-wine-600 active:scale-95 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <Save className="h-4 w-4" /> Guardar o dia
        </button>
        <div className="flex flex-wrap gap-2 lg:ml-auto">
          <button
            type="button"
            onClick={onExport}
            className="inline-flex items-center gap-1.5 rounded-xl bg-gray-100 px-3 py-2 text-sm font-semibold text-gray-700 transition hover:bg-gray-200 active:scale-95"
          >
            <Download className="h-4 w-4" /> Exportar backup
          </button>
          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-gray-100 px-3 py-2 text-sm font-semibold text-gray-700 transition hover:bg-gray-200 active:scale-95">
            <Upload className="h-4 w-4" /> Restaurar backup
            <input
              type="file"
              accept=".json,application/json"
              onChange={(event) => void handleFile(event)}
              aria-label="Restaurar backup"
              className="hidden"
            />
          </label>
        </div>
      </div>

      {hasClosingForDate ? (
        <p className="mt-2 text-xs font-medium text-amber-600">
          Já existe um fechamento para esta data — ao guardar, você poderá somar aos lançamentos ou
          substituir o dia.
        </p>
      ) : null}

      {history.length === 0 ? (
        <p className="mt-4 text-sm text-gray-400">
          Nenhum fechamento guardado ainda. Lance os dias e use “Guardar o dia”.
        </p>
      ) : (
        <ul className="mt-4 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
          {history.map((entry) => {
            const entryMetrics = calculateMetaMetrics({
              monthlyGoal: entry.monthlyGoal,
              sellers: entry.sellers,
              consideredDays: entry.consideredDays,
              dailyRevenue: entry.dailyRevenue,
            })
            return (
              <li
                key={entry.id}
                className="min-w-0 self-start rounded-xl border border-gray-200 bg-white"
              >
                <details className="group">
                  <summary className="flex cursor-pointer list-none items-center gap-2 px-3 py-2.5 transition hover:bg-gray-50 [&::-webkit-details-marker]:hidden">
                    <ChevronRight className="h-4 w-4 shrink-0 text-gray-400 transition-transform group-open:rotate-90" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-gray-800">
                        {formatDate(new Date(`${entry.date}T12:00:00`))}
                      </p>
                      <p className="truncate text-xs text-gray-500">
                        {entryMetrics.daysLogged} dia(s) · {formatCurrency(entryMetrics.totalSold)}{' '}
                        {entry.monthlyGoal > 0
                          ? `de ${formatCurrency(entry.monthlyGoal)}`
                          : '· meta não definida'}
                      </p>
                    </div>
                    <span
                      className={`shrink-0 rounded-lg px-2 py-0.5 text-xs font-extrabold tabular-nums ${progressTone(entryMetrics.progressPercentage)}`}
                    >
                      {formatPercentage(entryMetrics.progressPercentage)}
                    </span>
                  </summary>
                  <div className="border-t border-gray-100 p-3">
                    <p className="text-xs text-gray-500">
                      {entry.sellers} vendedor(es) · {entry.consideredDays} dias no ciclo
                    </p>
                    <ul className="mt-2 grid gap-1.5">
                      {entry.dailyRevenue.length === 0 ? (
                        <li className="text-xs text-gray-400">Sem lançamentos.</li>
                      ) : (
                        entry.dailyRevenue.map((value, index) => (
                          <li
                            key={`${entry.id}-${index}`}
                            className="flex items-center justify-between rounded-lg bg-gray-50 px-2 py-1 text-xs"
                          >
                            <span className="text-gray-500">Dia {index + 1}</span>
                            <span className="font-semibold tabular-nums text-wine-700">
                              {formatCurrency(value)}
                            </span>
                          </li>
                        ))
                      )}
                    </ul>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => handleLoad(entry)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-wine-50 px-2.5 py-1.5 text-xs font-semibold text-wine-700 transition hover:bg-wine-100 active:scale-95"
                      >
                        <FolderOpen className="h-3.5 w-3.5" /> Carregar no painel
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(entry)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-red-50 px-2.5 py-1.5 text-xs font-semibold text-red-600 transition hover:bg-red-100 active:scale-95"
                      >
                        <Trash2 className="h-3.5 w-3.5" /> Excluir
                      </button>
                    </div>
                  </div>
                </details>
              </li>
            )
          })}
        </ul>
      )}
    </CollapsibleCard>
  )
}
