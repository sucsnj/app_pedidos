// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ConfirmProvider } from '../../src/components/ConfirmDialog'
import { ManagementScreen } from '../../src/components/ManagementScreen'
import { fetchMetaPanel } from '../../src/lib/metaStore'
import { createSeller, deactivateSeller, deleteCalculation, fetchHistory, fetchSalesRecords, fetchSellers, recordSales } from '../../src/lib/salesStore'

declare global {
  // eslint-disable-next-line no-var
  var IS_REACT_ACT_ENVIRONMENT: boolean
}

vi.mock('../../src/lib/salesStore', () => ({
  fetchSellers: vi.fn(async () => [
    { id: 'seller-1', name: 'Ana Souza', store_id: 'store-1', is_active: true, created_at: '2026-01-01' },
    { id: 'seller-2', name: 'Bruno Lima', store_id: 'store-1', is_active: true, created_at: '2026-01-01' },
  ]),
  fetchHistory: vi.fn(async () => []),
  fetchSalesRecords: vi.fn(async () => []),
  deleteCalculation: vi.fn(async () => undefined),
  createSeller: vi.fn(
    async (name: string, storeId: string | null) => ({
      id: 'seller-2',
      name,
      store_id: storeId,
      is_active: true,
      created_at: '2026-01-01',
    }),
  ),
  updateSeller: vi.fn(),
  deactivateSeller: vi.fn(async () => undefined),
  recordSales: vi.fn(),
}))

vi.mock('../../src/lib/metaStore', () => ({
  fetchMetaPanel: vi.fn(async () => null),
  fetchMetaHistory: vi.fn(async () => []),
  saveMetaPanel: vi.fn(async () => undefined),
  saveMetaClosing: vi.fn(),
  deleteMetaClosing: vi.fn(async () => undefined),
}))

vi.mock('../../src/lib/supabase', () => ({
  supabase: {
    from: () => ({
      select: () => ({
        order: async () => ({
          data: [
            {
              id: 'store-1',
              code: 'L1',
              name: 'Loja Central',
              is_active: true,
              created_at: '2026-01-01',
            },
            {
              id: 'store-2',
              code: 'L2',
              name: 'Loja Norte',
              is_active: true,
              created_at: '2026-01-01',
            },
          ],
          error: null,
        }),
      }),
    }),
  },
}))

const historyEntry = {
  id: 'calc-1',
  store_id: null,
  reference_date: '2026-10-01',
  total_sold: 3289.49,
  effective_base_total: 50000,
  custom_total_base: 50000,
  average_ticket: 3289.49,
  record_count: 1,
  target_achievement_percentage: 6.58,
  top_sale: { id: 'seller-1', name: 'Ana Souza', value: 3289.49 },
  created_at: '2026-10-01T10:00:00.000Z',
  created_by: null,
}

let container: HTMLDivElement
let root: ReturnType<typeof createRoot>

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  window.localStorage.clear()
  vi.mocked(fetchHistory).mockReset().mockResolvedValue([])
  vi.mocked(fetchSalesRecords).mockReset().mockResolvedValue([])
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
})

function inputByLabel(label: string): HTMLInputElement {
  const element = container.querySelector<HTMLInputElement>(`[aria-label="${label}"]`)
  if (!element) throw new Error(`input não encontrado: ${label}`)
  return element
}

async function type(element: HTMLInputElement, text: string): Promise<void> {
  const setter = Object.getOwnPropertyDescriptor(
    window.HTMLInputElement.prototype,
    'value',
  )?.set
  await act(async () => {
    setter?.call(element, text)
    element.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

function screenText(): string {
  return (container.textContent ?? '').replace(/[\u00a0\u202f]/g, ' ')
}

async function settle() {
  await act(async () => {
    for (let index = 0; index < 8; index += 1) await Promise.resolve()
  })
}

function Screen(props: Parameters<typeof ManagementScreen>[0]) {
  return (
    <ConfirmProvider>
      <ManagementScreen {...props} />
    </ConfirmProvider>
  )
}

async function answerConfirm(accept: boolean) {
  const button = container.querySelector<HTMLButtonElement>(
    accept ? '[data-confirm-accept]' : '[data-confirm-cancel]',
  )
  if (!button) throw new Error('diálogo de confirmação não encontrado')
  await act(async () => {
    button.click()
  })
  await settle()
}

describe('ManagementScreen — digitação do valor do vendedor', () => {
  it('aceita "3289,49" e limpa o erro de validação', async () => {
    await act(async () => {
      root.render(<Screen />)
    })

    const valueInput = inputByLabel('Valor de Ana Souza')
    await type(valueInput, '3289,49')

    expect(valueInput.value).toBe('3289,49')
    expect(screenText()).not.toContain('informe um valor numérico')
    expect(screenText()).toContain('R$ 3.289,49')
  })

  it('aceita "3289.49" e "3.289,49"', async () => {
    await act(async () => {
      root.render(<Screen />)
    })

    const valueInput = inputByLabel('Valor de Ana Souza')
    await type(valueInput, '3289.49')
    expect(screenText()).toContain('R$ 3.289,49')

    await type(valueInput, '3.289,49')
    expect(screenText()).toContain('R$ 3.289,49')
  })

  it('não acusa erro enquanto o valor está em branco', async () => {
    await act(async () => {
      root.render(<Screen />)
    })

    expect(screenText()).not.toContain('Erro 400')
  })

  it('mostra o erro 400 somente ao clicar em "Registrar vendas"', async () => {
    await act(async () => {
      root.render(<Screen />)
    })

    expect(screenText()).not.toContain('Erro 400')

    // valor inválido: o erro só aparece ao tentar registrar
    await type(inputByLabel('Valor de Ana Souza'), 'abc')

    const registerButton = Array.from(container.querySelectorAll('button')).find((button) =>
      button.textContent?.includes('Registrar vendas'),
    )
    if (!registerButton) throw new Error('botão Registrar vendas não encontrado')

    expect(screenText()).not.toContain('Erro 400')

    await act(async () => {
      registerButton.click()
    })

    expect(screenText()).toContain('Erro 400')
    expect(screenText()).toContain('informe um valor numérico')
  })

  it('pede confirmação ao registrar com vendedor em 0,00', async () => {
    await act(async () => {
      root.render(<Screen />)
    })

    await type(inputByLabel('Meta de vendas'), '50000')
    await type(inputByLabel('Valor de Ana Souza'), '3289,49')
    // Bruno fica sem valor → assumido como 0,00

    const registerButton = Array.from(container.querySelectorAll('button')).find((button) =>
      button.textContent?.includes('Registrar vendas'),
    )
    if (!registerButton) throw new Error('botão Registrar vendas não encontrado')

    await act(async () => {
      registerButton.click()
    })

    expect(screenText()).toContain('0,00')
    await answerConfirm(true)
    expect(recordSales).toHaveBeenCalled()
  })

  it('cancela o registro quando o usuário recusa a confirmação de 0,00', async () => {
    await act(async () => {
      root.render(<Screen />)
    })

    await type(inputByLabel('Meta de vendas'), '50000')
    await type(inputByLabel('Valor de Ana Souza'), '3289,49')

    const registerButton = Array.from(container.querySelectorAll('button')).find((button) =>
      button.textContent?.includes('Registrar vendas'),
    )
    if (!registerButton) throw new Error('botão Registrar vendas não encontrado')

    await act(async () => {
      registerButton.click()
    })

    await answerConfirm(false)
    expect(recordSales).not.toHaveBeenCalled()
  })

  it('troca "Registrar vendas" por "Novas vendas" após registrar e limpa os valores', async () => {
    await act(async () => {
      root.render(<Screen />)
    })

    await type(inputByLabel('Valor de Ana Souza'), '3289,49')
    await type(inputByLabel('Valor de Bruno Lima'), '12750')

    const registerButton = Array.from(container.querySelectorAll('button')).find((button) =>
      button.textContent?.includes('Registrar vendas'),
    )
    if (!registerButton) throw new Error('botão Registrar vendas não encontrado')

    await act(async () => {
      registerButton.click()
    })
    await answerConfirm(true)

    expect(inputByLabel('Valor de Ana Souza').value).toBe('3289,49')
    // os dois botões coexistem, lado a lado, nos dois lugares da tela
    expect(screenText().match(/Registrar vendas/g)?.length).toBeGreaterThanOrEqual(2)
    expect(screenText().match(/Novas vendas/g)?.length).toBeGreaterThanOrEqual(2)

    const newSalesButton = Array.from(container.querySelectorAll('button')).find((button) =>
      button.textContent?.includes('Novas vendas'),
    )
    if (!newSalesButton) throw new Error('botão Novas vendas não encontrado')

    await act(async () => {
      newSalesButton.click()
    })

    expect(inputByLabel('Valor de Ana Souza').value).toBe('')
    expect(inputByLabel('Valor de Bruno Lima').value).toBe('')
  })

  it('mantém "Registrar vendas" habilitado depois do registro', async () => {
    await act(async () => {
      root.render(<Screen />)
    })

    await type(inputByLabel('Valor de Ana Souza'), '3289,49')
    await type(inputByLabel('Valor de Bruno Lima'), '12750')

    const registerButton = Array.from(container.querySelectorAll('button')).find((button) =>
      button.textContent?.includes('Registrar vendas'),
    )
    if (!registerButton) throw new Error('botão Registrar vendas não encontrado')

    await act(async () => {
      registerButton.click()
    })
    await answerConfirm(true)

    const buttons = Array.from(container.querySelectorAll('button')).filter((button) =>
      button.textContent?.includes('Registrar vendas'),
    )
    expect(buttons.length).toBeGreaterThanOrEqual(2)
    expect(buttons.every((button) => !(button as HTMLButtonElement).disabled)).toBe(true)
  })

  it('revela o card de histórico ao registrar e o de vendedores ao limpar', async () => {
    const scrolled: string[] = []
    const original = Element.prototype.scrollIntoView
    Element.prototype.scrollIntoView = function scrollIntoView(this: Element) {
      scrolled.push(this.id)
    }

    try {
      await act(async () => {
        root.render(<Screen />)
      })

      await type(inputByLabel('Meta de vendas'), '50000')
      await type(inputByLabel('Valor de Ana Souza'), '3289,49')
      await type(inputByLabel('Valor de Bruno Lima'), '12750')

      const registerButton = Array.from(container.querySelectorAll('button')).find((button) =>
        button.textContent?.includes('Registrar vendas'),
      )
      if (!registerButton) throw new Error('botão Registrar vendas não encontrado')

      await act(async () => {
        registerButton.click()
      })

      expect(scrolled).toContain('management-historico')

      const newSalesButton = Array.from(container.querySelectorAll('button')).find((button) =>
        button.textContent?.includes('Novas vendas'),
      )
      if (!newSalesButton) throw new Error('botão Novas vendas não encontrado')

      await act(async () => {
        newSalesButton.click()
      })

      expect(scrolled).toContain('management-vendedores')
      expect(inputByLabel('Valor de Ana Souza').value).toBe('')
    } finally {
      Element.prototype.scrollIntoView = original
    }
  })

  it('mantém o rodapé na aba Meta e mostra as ações de vendas só na aba Vendas', async () => {
    await act(async () => {
      root.render(<Screen />)
    })

    await type(inputByLabel('Valor de Ana Souza'), '3289,49')

    // rodapé fixo: loja, total vendido e qtde de vendedores
    const footer = container.querySelector('footer')
    expect(footer?.textContent).toContain('vendedor(es)')
    expect(footer?.textContent).toMatch(/R\$\s*3\.289,49/)

    const meta = Array.from(container.querySelectorAll<HTMLButtonElement>('nav button')).find(
      (button) => button.textContent?.includes('Meta'),
    )
    if (!meta) throw new Error('aba Meta não encontrada')

    await act(async () => {
      meta.click()
    })
    await settle()

    expect(container.querySelector('footer')?.textContent).toMatch(/R\$\s*3\.289,49/)
    const registerButtons = Array.from(container.querySelectorAll('button')).filter(
      (button) => button.textContent?.includes('Registrar vendas'),
    )
    expect(registerButtons.length).toBeGreaterThan(0)
    expect(registerButtons.every((button) => button.closest('[hidden]') !== null)).toBe(true)
    expect(screenText()).toContain('Guardar o dia')
  })

  it('mantém a aba Meta montada ao alternar entre abas', async () => {
    await act(async () => {
      root.render(<Screen />)
    })

    const navButton = (label: string): HTMLButtonElement => {
      const button = Array.from(container.querySelectorAll<HTMLButtonElement>('nav button')).find(
        (candidate) => candidate.textContent?.includes(label),
      )
      if (!button) throw new Error(`aba ${label} não encontrada`)
      return button
    }

    await act(async () => {
      navButton('Meta').click()
    })
    await settle()
    const callsAfterFirstVisit = vi.mocked(fetchMetaPanel).mock.calls.length
    expect(callsAfterFirstVisit).toBeGreaterThan(0)

    await act(async () => {
      navButton('Vendas').click()
    })
    await settle()
    await act(async () => {
      navButton('Meta').click()
    })
    await settle()

    expect(fetchMetaPanel).toHaveBeenCalledTimes(callsAfterFirstVisit)
  })

  it('desabilita "Registrar vendas" quando todos os vendedores estão vazios ou em 0', async () => {
    await act(async () => {
      root.render(<Screen />)
    })

    await type(inputByLabel('Valor de Ana Souza'), '0,00')

    const disabled = Array.from(container.querySelectorAll('button')).filter((button) =>
      button.textContent?.includes('Registrar vendas'),
    )
    expect(disabled.length).toBeGreaterThanOrEqual(2)
    expect(disabled.every((button) => (button as HTMLButtonElement).disabled)).toBe(true)

    // sem cálculo enquanto ninguém tiver valor acima de zero
    expect(screenText()).toContain('Informe o valor de ao menos um vendedor para ver o cálculo.')
    expect(screenText()).not.toContain('Total vendido')

    // com um valor acima de zero o botão volta a ficar habilitado
    await type(inputByLabel('Valor de Bruno Lima'), '10')
    const enabled = Array.from(container.querySelectorAll('button')).filter((button) =>
      button.textContent?.includes('Registrar vendas'),
    )
    expect(enabled.every((button) => !(button as HTMLButtonElement).disabled)).toBe(true)
    expect(screenText()).toContain('Total vendido')
  })

  it('carrega o lançamento do histórico no formulário ao clicar nele', async () => {
    vi.mocked(fetchHistory).mockResolvedValue([historyEntry])
    vi.mocked(fetchSalesRecords).mockResolvedValue([{
        id: 'rec-1',
        calculation_id: 'calc-1',
        seller_id: 'seller-1',
        seller_name: 'Ana Souza',
        amount: 3289.49,
        percentage: 6.58,
        reference_date: '2026-10-01',
        created_at: '2026-10-01T10:00:00.000Z',
        created_by: null,
      },
    ])

    await act(async () => {
      root.render(<Screen />)
    })

    const historyButton = container.querySelector<HTMLButtonElement>(
      '[aria-label="Carregar lançamento de 2026-10-01"]',
    )
    if (!historyButton) throw new Error('lançamento do histórico não encontrado')

    await act(async () => {
      historyButton.click()
    })

    expect(inputByLabel('Valor de Ana Souza').value).toBe('3289,49')
    expect(inputByLabel('Meta de vendas').value).toBe('50000,00')
    expect(inputByLabel('Data de referência').value).toBe('2026-10-01')
  })

  it('exclui um lançamento do histórico', async () => {
    vi.mocked(fetchHistory).mockResolvedValue([historyEntry])

    await act(async () => {
      root.render(<Screen />)
    })

    const deleteButton = container.querySelector<HTMLButtonElement>(
      '[aria-label="Excluir lançamento de 2026-10-01"]',
    )
    if (!deleteButton) throw new Error('botão de exclusão não encontrado')

    await act(async () => {
      deleteButton.click()
    })
    await answerConfirm(true)

    expect(deleteCalculation).toHaveBeenCalledWith('calc-1')
  })

  it('mostra o seletor de loja para o admin e a loja fixa para o gerente', async () => {
    await act(async () => {
      root.render(<Screen isAdmin userId="user-1" />)
    })

    const select = container.querySelector<HTMLSelectElement>(
      '[aria-label="Selecionar loja"]',
    )
    if (!select) throw new Error('seletor de loja não encontrado')
    expect(select.textContent).toContain('Loja Central')

    await act(async () => {
      root.unmount()
    })
    root = createRoot(container)
    await act(async () => {
      root.render(<Screen userId="user-1" preferredStoreId="store-1" />)
    })

    expect(container.querySelector('[aria-label="Selecionar loja"]')).toBeNull()
    expect(screenText()).toContain('Loja Central')
  })

  it('permite vendedor com 0,00 e avisa o usuário', async () => {
    await act(async () => {
      root.render(<Screen />)
    })

    await type(inputByLabel('Valor de Ana Souza'), '0,00')
    await type(inputByLabel('Valor de Bruno Lima'), '100')

    // aviso na linha do vendedor
    expect(screenText()).toContain('sem vendas no período')
    // aviso no card de cálculo
    expect(screenText()).toContain('1 vendedor(es) com R$ 0,00')

    const registerButton = Array.from(container.querySelectorAll('button')).find((button) =>
      button.textContent?.includes('Registrar vendas'),
    )
    if (!registerButton) throw new Error('botão Registrar vendas não encontrado')

    await act(async () => {
      registerButton.click()
    })
    await answerConfirm(true)
    await answerConfirm(true)

    // 0,00 é gravado como venda do período (sem bloqueio)
    expect(recordSales).toHaveBeenCalled()
    const items = vi.mocked(recordSales).mock.calls[0][0].items
    expect(items).toHaveLength(2)
    expect(items.find((item) => item.sellerName === 'Ana Souza')?.amount).toBe(0)
  })

  it('possui as abas Vendas e Meta, com o calculador de meta', async () => {
    await act(async () => {
      root.render(<Screen />)
    })

    const tabs = Array.from(container.querySelectorAll('nav button'))
    const labels = tabs.map((button) => button.textContent ?? '')
    expect(labels.some((label) => label.includes('Vendas'))).toBe(true)
    expect(labels.some((label) => label.includes('Meta'))).toBe(true)
    expect(screenText()).not.toContain('Em construção')

    const meta = tabs.find(
      (button) => button.textContent?.includes('Meta'),
    ) as HTMLButtonElement | undefined
    if (!meta) throw new Error('aba Meta não encontrada')

    await act(async () => {
      meta.click()
    })
    await settle()

    expect(container.querySelector('[aria-label="Meta total do mês"]')).not.toBeNull()
    expect(screenText()).toContain('Meta do mês')
    expect(screenText()).toContain('Guardar o dia')
  })

  it('recarrega vendedores e histórico ao trocar de loja', async () => {
    await act(async () => {
      root.render(<Screen isAdmin userId="user-1" preferredStoreId="store-1" />)
    })

    expect(fetchSellers).toHaveBeenCalledWith('store-1')
    expect(fetchHistory).toHaveBeenCalledWith(20, 'store-1')

    const select = container.querySelector<HTMLSelectElement>(
      '[aria-label="Selecionar loja"]',
    )
    if (!select) throw new Error('seletor de loja não encontrado')

    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(
        window.HTMLSelectElement.prototype,
        'value',
      )?.set
      setter?.call(select, 'store-2')
      select.dispatchEvent(new Event('change', { bubbles: true }))
    })

    expect(fetchSellers).toHaveBeenLastCalledWith('store-2')
    expect(fetchHistory).toHaveBeenLastCalledWith(20, 'store-2')
  })

  it('vincula o vendedor e o histórico à loja selecionada', async () => {
    await act(async () => {
      root.render(<Screen isAdmin userId="user-1" preferredStoreId="store-1" />)
    })

    expect(fetchSellers).toHaveBeenCalledWith('store-1')
    expect(fetchHistory).toHaveBeenCalledWith(20, 'store-1')

    const nameInput = container.querySelector<HTMLInputElement>(
      '[aria-label="Nome do novo vendedor"]',
    )
    if (!nameInput) throw new Error('campo de nome do vendedor não encontrado')

    await type(nameInput, 'Bruno Lima')

    const addButton = Array.from(container.querySelectorAll('button')).find((button) =>
      button.textContent?.includes('Cadastrar vendedor'),
    )
    if (!addButton) throw new Error('botão cadastrar vendedor não encontrado')

    await act(async () => {
      addButton.click()
    })

    expect(createSeller).toHaveBeenCalledWith('Bruno Lima', 'store-1')
  })

  it('mostra no histórico a % do melhor vendedor e a % da meta', async () => {
    vi.mocked(fetchHistory).mockResolvedValue([historyEntry])

    await act(async () => {
      root.render(<Screen />)
    })

    const text = screenText()
    // melhor vendedor: 3289,49 sobre a base 50000 → 6,58%
    expect(text).toContain('Melhor:')
    expect(text).toContain('Ana Souza')
    expect(text).toContain('6,58%')
    // atingimento da meta: 3289,49 / 50000 → 6,58%
    expect(text).toContain('da meta')
  })

  it('colapsa o card e mantém o estado ao remontar a tela', async () => {
    await act(async () => {
      root.render(<Screen />)
    })

    const collapseButton = container.querySelector<HTMLButtonElement>(
      '[aria-label="Recolher Cálculo de vendas"]',
    )
    if (!collapseButton) throw new Error('botão de colapso não encontrado')

    await act(async () => {
      collapseButton.click()
    })

    expect(container.querySelector('[aria-label="Meta de vendas"]')).toBeNull()
    expect(window.localStorage.getItem('pedidos:card:management-calculo')).toBe('0')

    await act(async () => {
      root.unmount()
    })
    root = createRoot(container)
    await act(async () => {
      root.render(<Screen />)
    })

    expect(container.querySelector('[aria-label="Meta de vendas"]')).toBeNull()
    expect(
      container.querySelector('[aria-label="Expandir Cálculo de vendas"]'),
    ).not.toBeNull()
  })

  it('pede confirmação antes de excluir um vendedor', async () => {
    await act(async () => {
      root.render(<Screen />)
    })

    const removeButton = container.querySelector<HTMLButtonElement>(
      '[aria-label="Desativar Ana Souza"]',
    )
    if (!removeButton) throw new Error('botão de desativação não encontrado')

    await act(async () => {
      removeButton.click()
    })
    await answerConfirm(false)

    expect(deactivateSeller).not.toHaveBeenCalled()
  })

  it('limpa os valores digitados dos vendedores', async () => {
    await act(async () => {
      root.render(<Screen />)
    })

    const valueInput = inputByLabel('Valor de Ana Souza')
    await type(valueInput, '3289,49')
    expect(valueInput.value).toBe('3289,49')

    const clearButton = container.querySelector<HTMLButtonElement>(
      '[aria-label="Limpar valores dos vendedores"]',
    )
    if (!clearButton) throw new Error('botão de limpar valores não encontrado')

    await act(async () => {
      clearButton.click()
    })

    expect(inputByLabel('Valor de Ana Souza').value).toBe('')
  })

  it('pede confirmação ao registrar sem meta informada', async () => {
    await act(async () => {
      root.render(<Screen />)
    })

    await type(inputByLabel('Valor de Ana Souza'), '3289,49')
    await type(inputByLabel('Valor de Bruno Lima'), '12750')

    const registerButton = Array.from(container.querySelectorAll('button')).find((button) =>
      button.textContent?.includes('Registrar vendas'),
    )
    if (!registerButton) throw new Error('botão Registrar vendas não encontrado')

    await act(async () => {
      registerButton.click()
    })
    await answerConfirm(false)

    expect(recordSales).not.toHaveBeenCalled()
  })

  it('registra sem meta quando o usuário confirma', async () => {
    await act(async () => {
      root.render(<Screen />)
    })

    await type(inputByLabel('Valor de Ana Souza'), '3289,49')
    await type(inputByLabel('Valor de Bruno Lima'), '12750')

    const registerButton = Array.from(container.querySelectorAll('button')).find((button) =>
      button.textContent?.includes('Registrar vendas'),
    )
    if (!registerButton) throw new Error('botão Registrar vendas não encontrado')

    await act(async () => {
      registerButton.click()
    })
    await answerConfirm(true)

    expect(recordSales).toHaveBeenCalled()
  })
})

