import {
  Activity,
  CalendarCheck,
  Minus,
  Target,
  TrendingDown,
  TrendingUp,
  Users,
} from 'lucide-react'
import { formatCurrency, formatPercentage } from '../lib/utils'
import { CollapsibleCard } from './CollapsibleCard'
import { MetaStatTile } from './MetaStatTile'
import type { MetaMetrics, MetaState } from '../types/meta'

interface MetaPerformanceCardProps {
  state: MetaState
  metrics: MetaMetrics
}

/** Estatísticas de desempenho e projeção de fechamento do ciclo. */
export function MetaPerformanceCard({ state, metrics }: MetaPerformanceCardProps) {
  const hasGoal = state.monthlyGoal > 0
  const variation = metrics.variation
  const variationStyle = !hasGoal
    ? { box: 'border-gray-200 bg-gray-50', chip: 'bg-gray-100 text-gray-600', icon: Minus }
    : variation.direction === 'improvement'
      ? { box: 'border-emerald-200 bg-emerald-50', chip: 'bg-emerald-100 text-emerald-700', icon: TrendingDown }
      : variation.direction === 'pressure'
        ? { box: 'border-amber-200 bg-amber-50', chip: 'bg-amber-100 text-amber-700', icon: TrendingUp }
        : { box: 'border-gray-200 bg-gray-50', chip: 'bg-gray-100 text-gray-600', icon: Minus }
  const variationLabel = !hasGoal
    ? 'Sem meta definida'
    : variation.direction === 'improvement'
      ? 'Desempenho Acima da Meta'
      : variation.direction === 'pressure'
        ? 'Aumento de Pressão'
        : 'No Ritmo'
  const variationDetail = !hasGoal
    ? 'Informe a meta mensal para acompanhar o ritmo e a projeção.'
    : variation.direction === 'improvement'
      ? `${formatCurrency(Math.abs(variation.difference))}/dia a menos de exigência`
      : variation.direction === 'pressure'
        ? `${formatCurrency(variation.difference)}/dia a mais de exigência`
        : 'Exigência mantida conforme o planejado'
  const VariationIcon = variationStyle.icon

  const projectionHint = !hasGoal
    ? 'Defina a meta mensal'
    : metrics.projectedDifference > 0
      ? `Superávit estimado de ${formatCurrency(metrics.projectedDifference)}`
      : metrics.projectedDifference < 0
        ? `Déficit estimado de ${formatCurrency(Math.abs(metrics.projectedDifference))}`
        : 'Projeção alinhada à meta'

  return (
    <CollapsibleCard
      storageKey="management-meta-desempenho"
      title="Desempenho"
      subtitle="Leitura do ritmo atual e projeção para o fim do ciclo."
      icon={<Activity className="h-5 w-5" />}
      accent="sky"
    >
      <div className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border p-3 ${variationStyle.box}`}>
        <div className="flex min-w-0 items-center gap-2">
          <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${variationStyle.chip}`}>
            <VariationIcon className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <p className="text-sm font-bold text-gray-800">{variationLabel}</p>
            <p className="text-xs text-gray-500">{variationDetail}</p>
          </div>
        </div>
        <span className={`rounded-lg px-2 py-0.5 text-xs font-extrabold tabular-nums ${variationStyle.chip}`}>
          {!hasGoal
            ? '—'
            : `${variation.difference > 0 ? '+' : variation.difference < 0 ? '−' : ''}${formatCurrency(Math.abs(variation.difference))}/dia`}
        </span>
      </div>

      <div className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <MetaStatTile
          label="Média diária realizada"
          value={formatCurrency(metrics.averageDaily)}
          hint={`Melhor dia: ${formatCurrency(metrics.bestDay)} · Pior dia: ${formatCurrency(metrics.worstDay)}`}
          icon={<Activity className="h-4 w-4" />}
          tone="sky"
        />
        <MetaStatTile
          label="Projeção de fechamento"
          value={formatCurrency(metrics.projectedTotal)}
          hint={projectionHint}
          icon={<Target className="h-4 w-4" />}
          tone={!hasGoal ? 'gray' : metrics.projectedDifference >= 0 ? 'emerald' : 'amber'}
        />
        <MetaStatTile
          label="Taxa de aproveitamento"
          value={hasGoal ? formatPercentage(metrics.successRate) : '—'}
          hint={hasGoal ? `${metrics.daysMeetingGoal} de ${metrics.daysLogged} dia(s) contados bateram a meta` : 'Defina a meta mensal'}
          icon={<CalendarCheck className="h-4 w-4" />}
          tone={!hasGoal ? 'gray' : metrics.successRate >= 80 ? 'emerald' : metrics.successRate >= 50 ? 'amber' : 'gray'}
        />
        <MetaStatTile
          label="Média diária por vendedor"
          value={formatCurrency(metrics.averageDailyPerSeller)}
          hint={`${state.sellers} vendedor(es)`}
          icon={<Users className="h-4 w-4" />}
          tone="sky"
        />
      </div>

      {metrics.daysEntered === 0 ? (
        <p className="mt-3 text-xs text-gray-400">
          Lance o faturamento de ao menos um dia para ver a análise completa.
        </p>
      ) : null}
    </CollapsibleCard>
  )
}
