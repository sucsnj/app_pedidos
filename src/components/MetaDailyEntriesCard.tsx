import { useEffect, useState } from 'react'
import type { ClipboardEvent, KeyboardEvent } from 'react'
import { CalendarDays, CheckCircle2, Eraser, Plus, Trash2 } from 'lucide-react'
import { sanitizeAmountInput } from '../lib/metaMetrics'
import { formatCurrency } from '../lib/utils'
import { EmptyState, IconButton, inputClass } from './ui'
import { CollapsibleCard } from './CollapsibleCard'
import { useConfirm } from './ConfirmDialog'

interface MetaDailyEntriesCardProps {
  entries: number[]
  plannedDailyGoal: number
  onAdd: (raw: string) => number
  onRemove: (index: number) => void
  onClear: () => void
}

/** Lançamento do faturamento por dia (envio manual ou colagem em lote). */
export function MetaDailyEntriesCard({
  entries,
  plannedDailyGoal,
  onAdd,
  onRemove,
  onClear,
}: MetaDailyEntriesCardProps) {
  const confirm = useConfirm()
  const [input, setInput] = useState('')

  useEffect(() => {
    if (entries.length === 0) setInput('')
  }, [entries.length])

  const commit = (raw: string) => {
    if (raw.trim() === '') return
    const added = onAdd(raw)
    if (added > 0) setInput('')
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') {
      event.preventDefault()
      commit(input)
    }
  }

  const handlePaste = (event: ClipboardEvent<HTMLInputElement>) => {
    const text = event.clipboardData.getData('text')
    if (!/(?:[\n\r\t;]|,\s)/.test(text)) return
    event.preventDefault()
    const added = onAdd(text)
    if (added > 0) setInput('')
  }

  const handleClear = async () => {
    const confirmed = await confirm({
      title: 'Limpar lançamentos',
      message:
        'Limpar todos os lançamentos do painel? O histórico de fechamentos é preservado.',
      confirmLabel: 'Limpar',
      tone: 'danger',
    })
    if (confirmed) {
      setInput('')
      onClear()
    }
  }

  return (
    <CollapsibleCard
      storageKey="management-meta-lancamentos"
      title="Lançamentos por dia"
      subtitle="Informe o faturamento de cada dia — cole vários valores de uma vez, se preferir."
      icon={<CalendarDays className="h-5 w-5" />}
      accent="wine"
      badge={<span className="text-xs text-gray-500">{entries.length} dia(s)</span>}
    >
      <div className="flex flex-col gap-2 sm:flex-row">
        <input
          type="text"
          inputMode="decimal"
          value={input}
          onChange={(event) => setInput(sanitizeAmountInput(event.target.value))}
          onKeyDown={handleKeyDown}
          onPaste={handlePaste}
          placeholder="Ex.: 1.500,00 (Enter para lançar)"
          aria-label="Faturamento do dia"
          className={inputClass}
        />
        <button
          type="button"
          onClick={() => commit(input)}
          disabled={input.trim() === ''}
          className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-wine-500 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-wine-600 active:scale-95 disabled:opacity-40"
        >
          <Plus className="h-4 w-4" /> Lançar dia
        </button>
      </div>
      <p className="mt-1 text-xs text-gray-400">
        Dica: cole vários dias separados por quebra de linha, tabulação, ponto e vírgula ou
        vírgula seguida de espaço.
      </p>

      {entries.length === 0 ? (
        <div className="mt-3">
          <EmptyState>
            Nenhum dia lançado ainda. Informe o faturamento acima para acompanhar a meta.
          </EmptyState>
        </div>
      ) : (
        <>
          <div className="mt-4 flex items-center justify-between gap-2">
            <span className="text-xs text-gray-500">
              Meta diária planejada: {formatCurrency(plannedDailyGoal)}
            </span>
            <button
              type="button"
              onClick={() => void handleClear()}
              aria-label="Limpar lançamentos"
              className="inline-flex items-center gap-1.5 rounded-lg bg-gray-100 px-2.5 py-1.5 text-xs font-semibold text-gray-700 transition hover:bg-gray-200 active:scale-95"
            >
              <Eraser className="h-3.5 w-3.5" /> Limpar lançamentos
            </button>
          </div>
          <ul className="mt-2 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
            {entries.map((value, index) => {
              const hitGoal = plannedDailyGoal > 0 && value >= plannedDailyGoal
              return (
                <li
                  key={`${index}-${value}`}
                  className="flex min-w-0 items-center justify-between gap-2 rounded-xl border border-gray-200 bg-white p-3"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">
                      Dia {index + 1}
                    </p>
                    <p className="mt-0.5 text-sm font-bold tabular-nums text-wine-700">
                      {formatCurrency(value)}
                    </p>
                    {hitGoal ? (
                      <span className="mt-1 inline-flex items-center gap-1 rounded-md bg-emerald-100 px-1.5 py-0.5 text-[11px] font-semibold text-emerald-700">
                        <CheckCircle2 className="h-3 w-3" /> Meta do dia
                      </span>
                    ) : null}
                  </div>
                  <IconButton
                    label={`Excluir dia ${index + 1}`}
                    onClick={() => onRemove(index)}
                    className="h-9 w-9 shrink-0"
                  >
                    <Trash2 className="h-4 w-4" />
                  </IconButton>
                </li>
              )
            })}
          </ul>
        </>
      )}
    </CollapsibleCard>
  )
}
