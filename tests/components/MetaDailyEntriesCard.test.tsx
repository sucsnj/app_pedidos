// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ConfirmProvider } from '../../src/components/ConfirmDialog'
import { MetaDailyEntriesCard } from '../../src/components/MetaDailyEntriesCard'

declare global {
  // eslint-disable-next-line no-var
  var IS_REACT_ACT_ENVIRONMENT: boolean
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

async function render() {
  await act(async () => {
    root.render(
      <ConfirmProvider>
        <MetaDailyEntriesCard
          entries={[]}
          plannedDailyGoal={1000}
          onAdd={vi.fn()}
          onRemove={vi.fn()}
          onClear={vi.fn()}
        />
      </ConfirmProvider>,
    )
  })
}

function typeInto(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(
    window.HTMLInputElement.prototype,
    'value',
  )?.set
  setter?.call(input, value)
  input.dispatchEvent(new Event('input', { bubbles: true }))
}

describe('MetaDailyEntriesCard — campo de lançamento', () => {
  it('aceita apenas números e separadores', async () => {
    await render()
    const input = container.querySelector<HTMLInputElement>(
      'input[aria-label="Faturamento do dia"]',
    )
    if (!input) throw new Error('campo de lançamento não encontrado')

    await act(async () => {
      typeInto(input, 'R$ abc1.234,56xyz')
    })

    expect(input.value).toBe('1.234,56')
  })
})
