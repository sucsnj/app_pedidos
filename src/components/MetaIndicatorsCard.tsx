import {
  Banknote,
  CalendarDays,
  Gauge,
  Target,
  UserCheck,
  Users,
} from 'lucide-react'
import { formatCurrency, formatPercentage } from '../lib/utils'
import { CollapsibleCard } from './CollapsibleCard'
import { MetaStatTile } from './MetaStatTile'
import type { MetaMetrics, MetaState } from '../types/meta'

interface MetaIndicatorsCardProps {
  state: MetaState
  metrics: MetaMetrics
}

/** Barra de progresso e cards de meta (planejada e recalculada). */
export function MetaIndicatorsCard({ state, metrics }: MetaIndicatorsCardProps) {
  const hasGoal = state.monthlyGoal > 0
  const status = !hasGoal
    ? { label: 'Defina a meta', className: 'bg-gray-100 text-gray-600' }
    : metrics.goalReached
      ? { label: 'Meta Batida!', className: 'bg-emerald-100 text-emerald-700' }
      : { label: 'Em andamento', className: 'bg-gold-200 text-wine-800' }

  const progress = Math.min(100, Math.max(0, metrics.progressPercentage))

  const goalLabel = metrics.goalReached ? 'Excedente' : 'Falta para a meta'
  const goalValue = !hasGoal
    ? '—'
    : metrics.goalReached
      ? formatCurrency(Math.abs(metrics.differenceToGoal))
      : formatCurrency(metrics.differenceToGoal)
  const goalTone = !hasGoal ? 'gray' : metrics.goalReached ? 'emerald' : 'gold'
  const goalHint = !hasGoal
    ? 'Defina a meta mensal'
    : metrics.goalReached
      ? 'Meta atingida'
      : `${metrics.daysRemaining} dia(s) restante(s)`

  const todayHint = !hasGoal
    ? 'Defina a meta mensal'
    : metrics.goalReached
      ? 'Meta já atingida'
      : metrics.daysRemaining > 0
        ? `${metrics.daysRemaining} dia(s) restante(s)`
        : 'Último dia do ciclo'

  return (
    <CollapsibleCard
      storageKey="management-meta-indicadores"
      title="Meta do mês"
      subtitle="Progresso do ciclo e metas recalculadas em tempo real."
      icon={<Target className="h-5 w-5" />}
      accent="gold"
    >
      <div className="rounded-xl border border-gray-100 bg-gold-100/60 p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-semibold uppercase tracking-wide text-gray-500">
            Progresso do mês
          </span>
          <span className={`rounded-lg px-2 py-0.5 text-xs font-extrabold ${status.className}`}>
            {status.label}
          </span>
        </div>
        <div className="mt-2 h-3 overflow-hidden rounded-full bg-gray-100">
          <div
            className={`h-full rounded-full transition-all ${
              metrics.goalReached
                ? 'bg-emerald-500'
                : 'bg-gradient-to-r from-wine-600 to-gold-400'
            }`}
            style={{ width: `${progress}%` }}
          />
        </div>
        <div className="mt-1 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="text-gray-500">
            {formatCurrency(metrics.totalSold)} de{' '}
            {hasGoal ? formatCurrency(state.monthlyGoal) : 'meta não definida'}
          </span>
          <span className="font-bold tabular-nums text-wine-700">
            {hasGoal ? formatPercentage(metrics.progressPercentage) : '—'}
          </span>
        </div>
      </div>

      <div className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        <MetaStatTile
          label="Total vendido"
          value={formatCurrency(metrics.totalSold)}
          hint={`${metrics.daysLogged} de ${state.consideredDays} dia(s) contado(s)${
            metrics.bonusTotal > 0 ? ` · ${formatCurrency(metrics.bonusTotal)} em bônus` : ''
          }`}
          icon={<Banknote className="h-4 w-4" />}
          tone="wine"
        />
        <MetaStatTile
          label={goalLabel}
          value={goalValue}
          hint={goalHint}
          icon={<Target className="h-4 w-4" />}
          tone={goalTone}
        />
        <MetaStatTile
          label="Meta diária planejada"
          value={formatCurrency(metrics.plannedDailyGoal)}
          hint={`Distribuída em ${state.consideredDays} dias`}
          icon={<CalendarDays className="h-4 w-4" />}
          tone="sky"
        />
        <MetaStatTile
          label="Meta para hoje"
          value={formatCurrency(metrics.todayGoal)}
          hint={todayHint}
          icon={<Gauge className="h-4 w-4" />}
          tone="wine"
        />
        <MetaStatTile
          label="Por vendedor (meta diária)"
          value={formatCurrency(metrics.sellerDailyGoal)}
          hint={`${state.sellers} vendedor(es)`}
          icon={<Users className="h-4 w-4" />}
          tone="sky"
        />
        <MetaStatTile
          label="Por vendedor (meta para hoje)"
          value={formatCurrency(metrics.sellerTodayGoal)}
          hint={`${state.sellers} vendedor(es)`}
          icon={<UserCheck className="h-4 w-4" />}
          tone="gold"
        />
      </div>
    </CollapsibleCard>
  )
}
