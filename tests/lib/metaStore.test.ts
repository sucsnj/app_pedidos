// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import {
  backupFileName,
  downloadMetaBackup,
  loadMetaPanel,
  metaScopeKey,
  parseBackupText,
  saveMetaPanel,
} from '../../src/lib/metaStore'
import type { MetaHistoryEntry } from '../../src/types/meta'

const historyEntry: MetaHistoryEntry = {
  id: 'entry-1',
  date: '2026-10-01',
  monthlyGoal: 50000,
  sellers: 2,
  consideredDays: 22,
  dailyRevenue: [1500, 2000],
  createdAt: '2026-10-01T10:00:00.000Z',
  updatedAt: '2026-10-01T10:00:00.000Z',
}

describe('metaStore — painel por loja', () => {
  beforeEach(() => {
    window.localStorage.clear()
  })

  it('isola o painel por loja (sem loja cai no escopo global)', () => {
    expect(metaScopeKey(null)).toBe('global')
    expect(metaScopeKey('store-1')).toBe('store-1')

    saveMetaPanel('store-1', {
      state: { monthlyGoal: 50000, sellers: 2, consideredDays: 22, dailyRevenue: [1500] },
      history: [historyEntry],
    })

    const storeOne = loadMetaPanel('store-1')
    expect(storeOne.state.monthlyGoal).toBe(50000)
    expect(storeOne.history).toHaveLength(1)

    const storeTwo = loadMetaPanel('store-2')
    expect(storeTwo.state.monthlyGoal).toBe(0)
    expect(storeTwo.history).toHaveLength(0)
  })

  it('restaura backup válido e recusa conteúdo inválido', () => {
    const backup = downloadMetaBackup(
      { monthlyGoal: 50000, sellers: 2, consideredDays: 22, dailyRevenue: [1500] },
      [historyEntry],
      '2026-10-01',
    )

    const parsed = parseBackupText(JSON.stringify(backup))
    expect(parsed?.state.monthlyGoal).toBe(50000)
    expect(parsed?.history).toHaveLength(1)

    expect(parseBackupText('não é json')).toBeNull()
    expect(parseBackupText(JSON.stringify({ history: [] }))).toBeNull()
  })

  it('nomeia o backup com a data', () => {
    expect(backupFileName('2026-10-01')).toBe('backup-meta-2026-10-01.json')
  })
})
