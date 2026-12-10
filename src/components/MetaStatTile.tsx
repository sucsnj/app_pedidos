import type { ReactNode } from 'react'

export type MetaStatTone = 'wine' | 'gold' | 'sky' | 'emerald' | 'amber' | 'gray'

const TONES: Record<MetaStatTone, { box: string; icon: string; value: string }> = {
  wine: { box: 'bg-wine-100', icon: 'text-wine-600', value: 'text-wine-700' },
  gold: { box: 'bg-gold-100', icon: 'text-gold-600', value: 'text-wine-800' },
  sky: { box: 'bg-sky-50', icon: 'text-sky-600', value: 'text-sky-800' },
  emerald: { box: 'bg-emerald-50', icon: 'text-emerald-600', value: 'text-emerald-700' },
  amber: { box: 'bg-amber-50', icon: 'text-amber-600', value: 'text-amber-700' },
  gray: { box: 'bg-gray-100', icon: 'text-gray-500', value: 'text-gray-700' },
}

interface MetaStatTileProps {
  label: string
  value: string
  hint?: string
  icon: ReactNode
  tone?: MetaStatTone
}

/** Indicador compacto usado nos cards de meta e desempenho. */
export function MetaStatTile({ label, value, hint, icon, tone = 'gray' }: MetaStatTileProps) {
  const style = TONES[tone]
  return (
    <div className={`min-w-0 rounded-xl border border-gray-100 p-3 ${style.box}`}>
      <div className="flex items-start justify-between gap-2">
        <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">{label}</p>
        <span className={`shrink-0 ${style.icon}`}>{icon}</span>
      </div>
      <p className={`mt-1 text-xl font-extrabold tabular-nums ${style.value}`}>{value}</p>
      {hint ? <p className="mt-0.5 text-[11px] text-gray-500">{hint}</p> : null}
    </div>
  )
}
