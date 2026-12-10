import { useCallback } from 'react'
import { useMetaCalculator } from '../hooks/useMetaCalculator'
import { MetaDailyEntriesCard } from './MetaDailyEntriesCard'
import { MetaHistoryCard } from './MetaHistoryCard'
import { MetaIndicatorsCard } from './MetaIndicatorsCard'
import { MetaParametersCard } from './MetaParametersCard'
import { MetaPerformanceCard } from './MetaPerformanceCard'
import type { FlashKind } from '../types/app'
import type { MetaSaveMode } from '../hooks/useMetaCalculator'

interface MetaBoardProps {
  storeId: string | null
  ready: boolean
  notify: (message: string, kind?: FlashKind) => void
}

/** Conteúdo da aba Meta do `/management`: calculador de meta e fechamentos. */
export function MetaBoard({ storeId, ready, notify }: MetaBoardProps) {
  const meta = useMetaCalculator({ storeId, ready, notify })

  const handleSaveDay = useCallback(() => {
    let mode: MetaSaveMode = 'create'
    if (meta.historyForClosingDate) {
      const sum = window.confirm(
        'Já existe um fechamento para esta data.\n\nOK = Somar os lançamentos atuais aos guardados\nCancelar = ver opção de substituir',
      )
      if (sum) {
        mode = 'sum'
      } else {
        const replace = window.confirm(
          'Substituir o fechamento guardado pelos lançamentos atuais?\n\nOK = Substituir\nCancelar = Não salvar',
        )
        if (!replace) return
        mode = 'replace'
      }
    }

    const saved = meta.saveDay(mode)
    if (!saved) return

    if (meta.dailyRevenue.length > 0) {
      const clear = window.confirm(
        'Fechamento guardado!\n\nDeseja limpar os lançamentos atuais para iniciar o próximo ciclo?\nOK = Limpar\nCancelar = Manter',
      )
      if (clear) meta.clearDailyRevenue()
    }
  }, [meta])

  const handleReset = useCallback(() => {
    const confirmed = window.confirm(
      'Resetar os parâmetros e lançamentos do painel? O histórico de fechamentos será preservado.',
    )
    if (confirmed) meta.resetPanel()
  }, [meta])

  return (
    <div className="grid gap-4 pt-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
      <div className="min-w-0">
        <MetaParametersCard
          monthlyGoalInput={meta.monthlyGoalInput}
          sellersInput={meta.sellersInput}
          consideredDaysInput={meta.consideredDaysInput}
          onMonthlyGoalChange={meta.setMonthlyGoal}
          onSellersChange={meta.setSellers}
          onConsideredDaysChange={meta.setConsideredDays}
          onReset={handleReset}
        />
      </div>

      <div className="min-w-0">
        <MetaDailyEntriesCard
          entries={meta.dailyRevenue}
          plannedDailyGoal={meta.metrics.plannedDailyGoal}
          onAdd={meta.addDailyRevenue}
          onRemove={meta.removeDailyRevenue}
          onClear={meta.clearDailyRevenue}
        />
      </div>

      <div className="min-w-0 xl:col-span-2">
        <MetaIndicatorsCard state={meta.state} metrics={meta.metrics} />
      </div>

      <div className="min-w-0 xl:col-span-2">
        <MetaPerformanceCard state={meta.state} metrics={meta.metrics} />
      </div>

      <div className="min-w-0 xl:col-span-2">
        <MetaHistoryCard
          history={meta.history}
          closingDate={meta.closingDate}
          hasClosingForDate={meta.historyForClosingDate !== null}
          canSave={meta.dailyRevenue.length > 0}
          onClosingDateChange={meta.setClosingDate}
          onSaveDay={handleSaveDay}
          onLoadEntry={meta.loadHistoryEntry}
          onDeleteEntry={meta.removeHistoryEntry}
          onExport={meta.exportBackup}
          onImport={meta.importBackup}
        />
      </div>
    </div>
  )
}
