import { RotateCcw, Target } from 'lucide-react'
import { parseNonNegativeInt, parsePositiveInt } from '../lib/metaMetrics'
import { inputClass } from './ui'
import { CollapsibleCard } from './CollapsibleCard'

interface MetaParametersCardProps {
  monthlyGoalInput: string
  sellersInput: string
  consideredDaysInput: string
  countedDaysInput: string
  daysRemaining: number
  onMonthlyGoalChange: (value: string) => void
  onSellersChange: (value: string) => void
  onConsideredDaysChange: (value: string) => void
  onCountedDaysChange: (value: string) => void
  onReset: () => void
}

/** Parâmetros do ciclo: meta do mês, vendedores ativos e dias considerados. */
export function MetaParametersCard({
  monthlyGoalInput,
  sellersInput,
  consideredDaysInput,
  countedDaysInput,
  daysRemaining,
  onMonthlyGoalChange,
  onSellersChange,
  onConsideredDaysChange,
  onCountedDaysChange,
  onReset,
}: MetaParametersCardProps) {
  return (
    <CollapsibleCard
      storageKey="management-meta-parametros"
      title="Parâmetros do mês"
      subtitle="Base do cálculo — os indicadores são recalculados automaticamente."
      icon={<Target className="h-5 w-5" />}
      accent="gold"
    >
      <div className="grid gap-3">
        <label className="block">
          <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-gray-500">
            Meta total do mês
          </span>
          <input
            type="text"
            inputMode="decimal"
            value={monthlyGoalInput}
            onChange={(event) => onMonthlyGoalChange(event.target.value)}
            placeholder="Ex.: 50.000,00"
            aria-label="Meta total do mês"
            className={inputClass}
          />
        </label>

        <div className="grid gap-3 sm:grid-cols-3">
          <label className="block">
            <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-gray-500">
              Vendedores ativos
            </span>
            <input
              type="number"
              min={1}
              step={1}
              value={sellersInput}
              onChange={(event) => onSellersChange(event.target.value)}
              onBlur={() => onSellersChange(String(parsePositiveInt(sellersInput, 1)))}
              aria-label="Vendedores ativos"
              className={inputClass}
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-gray-500">
              Dias considerados
            </span>
            <input
              type="number"
              min={1}
              step={1}
              value={consideredDaysInput}
              onChange={(event) => onConsideredDaysChange(event.target.value)}
              onBlur={() =>
                onConsideredDaysChange(String(parsePositiveInt(consideredDaysInput, 22)))
              }
              aria-label="Dias considerados"
              className={inputClass}
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-gray-500">
              Dias contados
            </span>
            <input
              type="number"
              min={0}
              step={1}
              value={countedDaysInput}
              onChange={(event) => onCountedDaysChange(event.target.value)}
              onBlur={() =>
                onCountedDaysChange(
                  countedDaysInput.trim() === ''
                    ? ''
                    : String(parseNonNegativeInt(countedDaysInput)),
                )
              }
              placeholder="Automático"
              aria-label="Dias contados"
              className={inputClass}
            />
            <span className="mt-0.5 block text-xs text-gray-400">
              Vazio ou 0 usa os dias lançados.
            </span>
          </label>
        </div>
      </div>

      <div className="mt-3 flex items-center justify-between rounded-lg border border-gray-200 bg-gray-50 px-3 py-2">
        <span className="text-xs font-semibold uppercase tracking-wide text-gray-500">
          Dias restantes
        </span>
        <span className="text-sm font-extrabold tabular-nums text-wine-700">
          {daysRemaining}
        </span>
      </div>

      <div className="mt-4 flex items-center justify-between gap-2 border-t border-gray-100 pt-3">
        <span className="text-xs text-gray-400">O histórico de fechamentos é preservado.</span>
        <button
          type="button"
          onClick={onReset}
          title="Zerar parâmetros e lançamentos do painel (mantém o histórico)"
          className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-gray-100 px-2.5 py-1.5 text-xs font-semibold text-gray-700 transition hover:bg-red-50 hover:text-red-600 active:scale-95"
        >
          <RotateCcw className="h-3.5 w-3.5" /> Resetar
        </button>
      </div>
    </CollapsibleCard>
  )
}
