// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ConfirmProvider } from '../../src/components/ConfirmDialog'
import { MetaHistoryCard } from '../../src/components/MetaHistoryCard'
import type { MetaHistoryEntry } from '../../src/types/meta'

declare global {
  // eslint-disable-next-line no-var
  var IS_REACT_ACT_ENVIRONMENT: boolean
}

function entry(overrides: Partial<MetaHistoryEntry>): MetaHistoryEntry {
  return {
    id: 'entry-1',
    date: '2026-10-01',
    monthlyGoal: 0,
    sellers: 1,
    consideredDays: 22,
    countedDays: 0,
    dailyRevenue: [1000],
    bonusRevenue: [],
    createdAt: '2026-10-01T10:00:00.000Z',
    updatedAt: '2026-10-01T10:00:00.000Z',
    ...overrides,
  }
}

let container: HTMLDivElement
let root: ReturnType<typeof createRoot>

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  window.localStorage.clear()
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
})

async function render(historyEntry: MetaHistoryEntry) {
  await act(async () => {
    root.render(
      <ConfirmProvider>
        <MetaHistoryCard
          history={[historyEntry]}
          closingDate="2026-10-01"
          hasClosingForDate
          canSave
          onClosingDateChange={vi.fn()}
          onSaveDay={vi.fn()}
          onLoadEntry={vi.fn()}
          onDeleteEntry={vi.fn()}
        />
      </ConfirmProvider>,
    )
  })
}

function screenText(): string {
  return (container.textContent ?? '').replace(/[\u00a0\u202f]/g, ' ')
}

describe('MetaHistoryCard — progresso do fechamento', () => {
  it('mostra “—” quando o fechamento não tem meta definida', async () => {
    await render(entry({ monthlyGoal: 0 }))

    expect(screenText()).toContain('meta não definida')
    expect(screenText()).toContain('—')
    expect(screenText()).not.toContain('0,00%')
  })

  it('mostra o percentual quando o fechamento tem meta', async () => {
    await render(entry({ monthlyGoal: 2000, dailyRevenue: [1000] }))

    expect(screenText()).toContain('50,00%')
  })
})
