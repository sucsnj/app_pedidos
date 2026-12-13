import { useCallback } from 'react'
import { useMetaCalculator } from '../hooks/useMetaCalculator'
import { useConfirm } from './ConfirmDialog'
import { MetaDailyEntriesCard } from './MetaDailyEntriesCard'
import { MetaHistoryCard } from './MetaHistoryCard'
import { MetaIndicatorsCard } from './MetaIndicatorsCard'
import { MetaParametersCard } from './MetaParametersCard'
import { MetaPerformanceCard } from './MetaPerformanceCard'
import { Spinner } from './ui'
import type { FlashKind } from '../types/app'
import type { MetaSaveMode } from '../hooks/useMetaCalculator'

interface MetaBoardProps {
  storeId: string | null
  ready: boolean
  notify: (message: string, kind?: FlashKind) => void
}

function MetaLoading({ message }: { message: string }) {
  return (
    <div className="flex items-center justify-center gap-2 py-10 text-wine-700">
      <Spinner className="h-5 w-5" />
      <span className="text-sm font-semibold">{message}</span>
    </div>
  )
}

/** Conteúdo da aba Meta do `/management`: calculador de meta e fechamentos. */
export function MetaBoard({ storeId, ready, notify }: MetaBoardProps) {
  const confirm = useConfirm()
  const meta = useMetaCalculator({ storeId, ready, notify })

  const clearEntries = useCallback(() => {
    meta.clearDailyRevenue()
    meta.clearBonusRevenue()
  }, [meta])

  const handleSaveDay = useCallback(async () => {
    let mode: MetaSaveMode = 'create'
    if (meta.historyForClosingDate) {
      const sum = await confirm({
        title: 'Fechamento já existe',
        message:
          'Já existe um fechamento para esta data. Somar os lançamentos atuais aos guardados?',
        confirmLabel: 'Somar',
        cancelLabel: 'Substituir',
      })
      if (sum) {
        mode = 'sum'
      } else {
        const replace = await confirm({
          title: 'Substituir fechamento',
          message: 'Substituir o fechamento guardado pelos lançamentos atuais?',
          confirmLabel: 'Substituir',
          cancelLabel: 'Não salvar',
          tone: 'danger',
        })
        if (!replace) return
        mode = 'replace'
      }
    }

    const saved = await meta.saveDay(mode)
    if (!saved) return

    if (meta.dailyRevenue.length > 0 || meta.bonusRevenue.length > 0) {
      const clear = await confirm({
        title: 'Fechamento guardado',
        message:
          'Deseja limpar os lançamentos atuais para iniciar o próximo ciclo?',
        confirmLabel: 'Limpar',
        cancelLabel: 'Manter',
      })
      if (clear) clearEntries()
    }
  }, [meta, confirm, clearEntries])

  const handleReset = useCallback(async () => {
    const confirmed = await confirm({
      title: 'Resetar painel',
      message:
        'Resetar os parâmetros e lançamentos do painel? O histórico de fechamentos será preservado.',
      confirmLabel: 'Resetar',
      tone: 'danger',
    })
    if (confirmed) await meta.resetPanel()
  }, [meta, confirm])

  if (!ready) {
    return <MetaLoading message="Carregando a loja selecionada…" />
  }

  if (!storeId) {
    return (
      <p className="pt-6 text-center text-sm text-gray-500">
        Selecione uma loja para usar o calculador de meta.
      </p>
    )
  }

  if (meta.loading) {
    return <MetaLoading message="Carregando a meta da loja…" />
  }

  if (meta.error) {
    return (
      <div className="pt-6 text-center">
        <p className="text-sm font-medium text-red-600">{meta.error}</p>
        <button
          type="button"
          onClick={meta.reload}
          className="mt-3 rounded-xl bg-gray-100 px-4 py-2 text-sm font-semibold text-gray-700 transition hover:bg-gray-200 active:scale-95"
        >
          Tentar novamente
        </button>
      </div>
    )
  }

  return (
    <div className="grid gap-4 pt-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
      {meta.saving ? (
        <p className="text-xs text-gray-400 xl:col-span-2">Salvando alterações…</p>
      ) : null}

      <div className="min-w-0">
        <MetaParametersCard
          monthlyGoalInput={meta.monthlyGoalInput}
          sellersInput={meta.sellersInput}
          consideredDaysInput={meta.consideredDaysInput}
          countedDaysInput={meta.countedDaysInput}
          daysRemaining={meta.metrics.daysRemaining}
          onMonthlyGoalChange={meta.setMonthlyGoal}
          onSellersChange={meta.setSellers}
          onConsideredDaysChange={meta.setConsideredDays}
          onCountedDaysChange={meta.setCountedDays}
          onReset={handleReset}
        />
      </div>

      <div className="min-w-0">
        <MetaDailyEntriesCard
          entries={meta.dailyRevenue}
          bonusEntries={meta.bonusRevenue}
          plannedDailyGoal={meta.metrics.plannedDailyGoal}
          onAdd={meta.addDailyRevenue}
          onRemove={meta.removeDailyRevenue}
          onAddBonus={meta.addBonusRevenue}
          onRemoveBonus={meta.removeBonusRevenue}
          onClear={clearEntries}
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
          canSave={
            (meta.dailyRevenue.length > 0 || meta.bonusRevenue.length > 0) &&
            !meta.saving
          }
          onClosingDateChange={meta.setClosingDate}
          onSaveDay={handleSaveDay}
          onLoadEntry={meta.loadHistoryEntry}
          onDeleteEntry={meta.removeHistoryEntry}
        />
      </div>
    </div>
  )
}
