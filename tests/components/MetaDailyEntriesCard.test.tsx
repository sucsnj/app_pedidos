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

async function render(
  props: {
    entries?: number[]
    bonusEntries?: number[]
    onClear?: () => void
    onAddBonus?: (raw: string) => number
  } = {},
) {
  await act(async () => {
    root.render(
      <ConfirmProvider>
        <MetaDailyEntriesCard
          entries={props.entries ?? []}
          bonusEntries={props.bonusEntries ?? []}
          plannedDailyGoal={1000}
          onAdd={vi.fn()}
          onRemove={vi.fn()}
          onAddBonus={props.onAddBonus ?? vi.fn()}
          onRemoveBonus={vi.fn()}
          onClear={props.onClear ?? vi.fn()}
        />
      </ConfirmProvider>,
    )
  })
}

function inputField(): HTMLInputElement {
  const input = container.querySelector<HTMLInputElement>(
    'input[aria-label="Faturamento do dia"]',
  )
  if (!input) throw new Error('campo de lançamento não encontrado')
  return input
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
    const input = inputField()

    await act(async () => {
      typeInto(input, 'R$ abc1.234,56xyz')
    })

    expect(input.value).toBe('1.234,56')
  })

  it('limpa o texto pendente quando os lançamentos são limpos por fora', async () => {
    await render({ entries: [1000] })
    const input = inputField()

    await act(async () => {
      typeInto(input, '500')
    })
    expect(input.value).toBe('500')

    await render({ entries: [] })
    expect(inputField().value).toBe('')
  })

  it('lança bônus mantendo apenas números e separadores', async () => {
    const onAddBonus = vi.fn(() => 1)
    await render({ onAddBonus })
    const input = container.querySelector<HTMLInputElement>(
      'input[aria-label="Valor do bônus"]',
    )
    if (!input) throw new Error('campo de bônus não encontrado')

    await act(async () => {
      typeInto(input, 'R$ abc500,00xyz')
    })
    expect(input.value).toBe('500,00')

    const bonusButton = Array.from(container.querySelectorAll('button')).find((button) =>
      button.textContent?.includes('Lançar bônus'),
    )
    if (!bonusButton) throw new Error('botão de bônus não encontrado')
    await act(async () => {
      bonusButton.click()
    })

    expect(onAddBonus).toHaveBeenCalledWith('500,00')
    expect(input.value).toBe('')
  })

  it('limpa o texto pendente ao confirmar "Limpar lançamentos"', async () => {
    const onClear = vi.fn()
    await render({ entries: [1000], onClear })
    const input = inputField()

    await act(async () => {
      typeInto(input, '500')
    })

    const clearButton = container.querySelector<HTMLButtonElement>(
      '[aria-label="Limpar lançamentos"]',
    )
    if (!clearButton) throw new Error('botão de limpar não encontrado')
    await act(async () => {
      clearButton.click()
    })

    const acceptButton = container.querySelector<HTMLButtonElement>(
      '[data-confirm-accept]',
    )
    if (!acceptButton) throw new Error('diálogo de confirmação não encontrado')
    await act(async () => {
      acceptButton.click()
    })

    expect(onClear).toHaveBeenCalled()
    expect(inputField().value).toBe('')
  })
})
