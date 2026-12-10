import { History, Trash2 } from 'lucide-react'
import { formatCurrency, formatDate, formatPercentage } from '../lib/utils'
import { percentageOf } from '../lib/salesMetrics'
import { CollapsibleCard } from './CollapsibleCard'
import { useConfirm } from './ConfirmDialog'
import type { SalesCalculation, Store } from '../types/database'

interface SalesHistoryPanelProps {
  history: SalesCalculation[]
  stores: Store[]
  loading: boolean
  revealSignal?: number
  onLoad: (entry: SalesCalculation) => Promise<boolean>
  onDelete: (id: string) => Promise<void>
}

interface TopSaleInfo {
  name: string
  value: number
}

function topSaleInfo(entry: SalesCalculation): TopSaleInfo | null {
  const top = entry.top_sale
  if (!top || typeof top !== 'object' || Array.isArray(top)) return null
  const name = (top as { name?: unknown }).name
  const value = (top as { value?: unknown }).value
  if (typeof name !== 'string' || name === '') return null
  if (typeof value !== 'number' || !Number.isFinite(value)) return null
  return { name, value }
}

export function SalesHistoryPanel({
  history,
  stores,
  loading,
  revealSignal,
  onLoad,
  onDelete,
}: SalesHistoryPanelProps) {
  const confirm = useConfirm()
  const total = history.reduce((sum, entry) => sum + Number(entry.total_sold), 0)

  const handleDelete = async (id: string) => {
    const confirmed = await confirm({
      title: 'Excluir lançamento',
      message:
        'Excluir este lançamento do histórico? As vendas vinculadas também serão removidas.',
      confirmLabel: 'Excluir',
      tone: 'danger',
    })
    if (confirmed) await onDelete(id)
  }

  return (
    <CollapsibleCard
      storageKey="management-historico"
      title="Histórico"
      subtitle="Clique em um lançamento para carregá-lo no formulário."
      icon={<History className="h-5 w-5" />}
      accent="emerald"
      revealSignal={revealSignal}
      badge={
        history.length > 0 ? (
          <span className="text-xs text-gray-500">
            Acumulado: <strong className="text-wine-700">{formatCurrency(total)}</strong>
          </span>
        ) : null
      }
    >
      {loading ? (
        <p className="text-sm text-gray-400">Carregando histórico...</p>
      ) : history.length === 0 ? (
        <p className="text-sm text-gray-400">
          Nenhum registro ainda. Lance as vendas para começar o histórico.
        </p>
      ) : (
        <ul className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
          {history.map((entry) => {
            const top = topSaleInfo(entry)
            const base = Number(entry.effective_base_total)
            const topPercentage = top ? percentageOf(top.value, base) : null
            const storeName = stores.find((store) => store.id === entry.store_id)?.name
            const metaPercentage =
              entry.target_achievement_percentage === null
                ? null
                : Number(entry.target_achievement_percentage)
            return (
              <li
                key={entry.id}
                className="flex min-w-0 items-stretch gap-1 rounded-xl border border-gray-200 bg-white p-1"
              >
                <button
                  type="button"
                  onClick={() => void onLoad(entry)}
                  aria-label={`Carregar lançamento de ${entry.reference_date}`}
                  className="flex min-w-0 flex-1 flex-wrap items-start justify-between gap-2 px-3 py-2.5 text-left transition hover:bg-wine-50/50 active:scale-[0.99]"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-gray-800">
                      {formatDate(new Date(`${entry.reference_date}T12:00:00`))}
                    </p>
                    <p className="text-xs text-gray-500">
                      {entry.record_count} vendedor(es) · base {formatCurrency(base)}
                    </p>
                    {storeName ? (
                      <span className="mt-1 inline-flex rounded-md bg-sky-50 px-1.5 py-0.5 text-[11px] font-semibold text-sky-700">
                        {storeName}
                      </span>
                    ) : null}
                    {top ? (
                      <p className="mt-1 text-xs text-gray-500">
                        Melhor:{' '}
                        <span className="inline-flex rounded-md bg-gold-100 px-1.5 py-0.5 font-semibold text-wine-800">
                          {top.name}
                        </span>{' '}
                        {formatCurrency(top.value)}
                        {topPercentage !== null ? (
                          <span className="ml-1 rounded bg-wine-100 px-1.5 py-0.5 font-bold tabular-nums text-wine-700">
                            {formatPercentage(topPercentage)}
                          </span>
                        ) : null}
                      </p>
                    ) : null}
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1">
                    <p className="text-sm font-bold tabular-nums text-wine-700">
                      {formatCurrency(Number(entry.total_sold))}
                    </p>
                    {metaPercentage !== null ? (
                      <span
                        className={`rounded-lg px-2 py-0.5 text-xs font-extrabold tabular-nums ${
                          metaPercentage >= 100
                            ? 'bg-green-100 text-green-700'
                            : metaPercentage >= 75
                              ? 'bg-amber-100 text-amber-700'
                              : 'bg-gray-100 text-gray-600'
                        }`}
                      >
                        {formatPercentage(metaPercentage)} da meta
                      </span>
                    ) : null}
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => void handleDelete(entry.id)}
                  aria-label={`Excluir lançamento de ${entry.reference_date}`}
                  className="my-1 mr-1 inline-flex w-9 shrink-0 items-center justify-center self-stretch rounded-lg text-gray-500 transition hover:bg-red-50 hover:text-red-600 active:scale-95"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </CollapsibleCard>
  )
}
