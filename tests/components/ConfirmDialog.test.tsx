// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { ConfirmProvider, useConfirm } from '../../src/components/ConfirmDialog'

declare global {
  // eslint-disable-next-line no-var
  var IS_REACT_ACT_ENVIRONMENT: boolean
}

let container: HTMLDivElement
let root: ReturnType<typeof createRoot>
let result: boolean | null

function Harness() {
  const confirm = useConfirm()
  const open = async () => {
    result = await confirm({
      title: 'Título do diálogo',
      message: 'Mensagem de confirmação',
      confirmLabel: 'Aceitar',
      cancelLabel: 'Recusar',
      tone: 'danger',
    })
  }
  return (
    <button type="button" onClick={() => void open()}>
      Abrir
    </button>
  )
}

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  result = null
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
        <Harness />
      </ConfirmProvider>,
    )
  })
}

async function openDialog() {
  const button = container.querySelector('button')
  if (!button) throw new Error('botão de abertura não encontrado')
  await act(async () => {
    button.click()
  })
}

function dialogButton(selector: string): HTMLButtonElement {
  const button = container.querySelector<HTMLButtonElement>(selector)
  if (!button) throw new Error('botão do diálogo não encontrado')
  return button
}

describe('ConfirmDialog — diálogo do app', () => {
  it('mostra os textos informados e resolve true ao aceitar', async () => {
    await render()
    await openDialog()

    expect(container.textContent).toContain('Título do diálogo')
    expect(container.textContent).toContain('Mensagem de confirmação')
    expect(container.textContent).toContain('Recusar')

    await act(async () => {
      dialogButton('[data-confirm-accept]').click()
    })

    expect(result).toBe(true)
    expect(container.textContent).not.toContain('Título do diálogo')
  })

  it('resolve false ao cancelar ou pressionar Escape', async () => {
    await render()
    await openDialog()

    await act(async () => {
      dialogButton('[data-confirm-cancel]').click()
    })
    expect(result).toBe(false)

    result = null
    await openDialog()
    await act(async () => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    })
    expect(result).toBe(false)
  })
})
