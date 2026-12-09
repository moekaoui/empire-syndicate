import { describe, expect, it, vi } from 'vitest'
import { createEconomy, cycleMs } from '../domain/economy'
import { transact } from '../simulation/actions'
import { loadSave, saveKey, saveVersion, writeSave } from './localSave'

const now = 1_800_000_000_000

function memoryStorage(raw?: string) {
  const values = new Map<string, string>()
  if (raw !== undefined) values.set(saveKey, raw)
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: vi.fn((key: string, value: string) => { values.set(key, value) }),
  }
}

describe('versioned local save', () => {
  it('supplies defaults for a missing save', () => {
    expect(loadSave(memoryStorage(), now)).toEqual({ status: 'new', empire: createEconomy(now) })
  })

  it('round-trips buildings, inventory, finance and timers through a versioned envelope', () => {
    const storage = memoryStorage()
    const built = transact(createEconomy(now), now, { kind: 'construct', plot: 'south-basin', business: 'logging' }).state
    const empire = transact(built, now + cycleMs).state
    expect(writeSave(storage, empire)).toBe(true)
    expect(JSON.parse(storage.getItem(saveKey) ?? '')).toEqual({ version: saveVersion, empire })
    expect(loadSave(storage, now + cycleMs * 2)).toEqual({ status: 'saved', empire })
  })

  it('migrates a Milestone 1 save, preserving identity, balance and plot without granting elapsed production', () => {
    const legacy = { name: 'River Works', cashCents: 2_499_999, selectedPlotId: 'south-basin' } as const
    const raw = JSON.stringify({ version: 1, empire: legacy })
    const storage = memoryStorage(raw)
    const loaded = loadSave(storage, now)
    expect(loaded).toEqual({ status: 'saved', migrated: true, empire: createEconomy(now, legacy) })
    expect(storage.getItem(saveKey)).toBe(raw)
    expect(writeSave(storage, loaded.empire)).toBe(true)
    expect(loadSave(storage, now + 60_000)).toEqual({ status: 'saved', empire: loaded.empire })
  })

  it.each([
    '{invalid',
    'null',
    '{"version":1}',
    '{"version":1,"empire":{"name":"  ","cashCents":100,"selectedPlotId":"south-basin"}}',
    '{"version":1,"empire":{"name":"River Works","cashCents":100,"selectedPlotId":"missing"}}',
    '{"version":1,"empire":{"name":"River Works","cashCents":2.5,"selectedPlotId":"south-basin"}}',
    '{"version":1,"empire":{"name":"River Works","cashCents":-5,"selectedPlotId":"south-basin"}}',
  ])('recognizes malformed data %s', raw => {
    const storage = memoryStorage(raw)
    expect(loadSave(storage, now).status).toBe('corrupt')
    expect(storage.getItem(saveKey)).toBe(raw)
  })

  it.each([
    { inventory: { ...createEconomy(now).inventory, logs: -1 } },
    { inventory: { ...createEconomy(now).inventory, logs: 501 } },
    { inventory: {} },
    { buildings: { 'central-works': { business: 'missing', paused: false, level: 1, nextCycleAt: now + cycleMs } } },
    { buildings: { 'central-works': { business: 'logging', paused: false, level: 11, nextCycleAt: now + cycleMs } } },
    { buildings: { 'central-works': { business: 'logging', paused: false, level: 1, nextCycleAt: now } } },
    { finance: { ...createEconomy(now).finance, wages: .5 } },
    { settledAt: -1 },
  ])('rejects invalid current state (%j)', fields => {
    const storage = memoryStorage(JSON.stringify({ version: saveVersion, empire: { ...createEconomy(now), ...fields } }))
    expect(loadSave(storage, now).status).toBe('corrupt')
  })

  it('migrates version 2 buildings, inventory, financials and the original next cycle', () => {
    const built = transact(createEconomy(now), now, { kind: 'construct', plot: 'central-works', business: 'farm' }).state
    const legacy = {
      name: built.name, cashCents: built.cashCents, selectedPlotId: built.selectedPlotId,
      buildings: { 'central-works': { business: 'farm', level: 1, paused: false, nextCycleAt: now + cycleMs } },
      finance: built.finance, inventory: { ...built.inventory, grain: 14 },
      settledAt: now,
    }
    const storage = memoryStorage(JSON.stringify({ version: 2, empire: legacy }))
    const loaded = loadSave(storage, now + 5000)
    expect(loaded).toMatchObject({ migrated: true, status: 'saved', empire: legacy })
    expect(loaded.empire.management).toMatchObject({ extraPlots: 0, allowGrid: true, loan: null, ledger: [] })
    const settled = transact(loaded.empire, now + cycleMs)
    expect(settled.state.inventory.grain).toBe(22)
    expect(writeSave(storage, settled.state)).toBe(true)
    expect(loadSave(storage, now + cycleMs).empire).toEqual(settled.state)
  })

  it('preserves version 3 investment basis, rates, and cursors while adding freight state', () => {
    const stamp = now + cycleMs
    const estate = createEconomy(now)
    const old = {
      ...estate,
      cashCents: 1_550_000,
      selectedPlotId: 'pine-ridge',
      buildings: { 'pine-ridge': { business: 'sawmill', level: 2, paused: false, nextCycleAt: stamp } },
      management: {
        ...estate.management,
        extraPlots: 1,
        loan: { principal: 300_000, duePrincipal: 0, interestDue: 0, installment: 100_000,
          nextDueAt: now + 86_400_000, missed: 0 },
      },
    }
    const loaded = loadSave(memoryStorage(JSON.stringify({ version: 3, empire: old })), now)
    expect(loaded).toMatchObject({
      migrated: true,
      status: 'saved',
      empire: {
        cashCents: old.cashCents,
        buildings: { 'pine-ridge': { investedCents: 696_000, level: 2, nextCycleAt: stamp } },
        finance: { freight: 0 },
        management: { landInvestments: [650_000], hubLevel: 0, freightUsed: 0, loan: { rateBps: 100 } },
      },
    })
  })

  it('round-trips an expanded estate with production provenance, policies and debt', () => {
    let state = createEconomy(now)
    state = transact(state, now, { kind: 'land', plot: 'pine-ridge' }).state
    state = transact(state, now, { kind: 'construct', plot: 'pine-ridge', business: 'logging' }).state
    state = transact(state, now, { kind: 'borrow', amount: 300_000, term: 3 }).state
    state = transact(state, now, { kind: 'rule', resource: 'logs', rule: {
      buyEnabled: false, sellEnabled: true, sellAbove: 10, buyBelow: 0, dailyLimit: 0,
    } }).state
    state = transact(state, now + cycleMs).state
    const storage = memoryStorage()
    expect(writeSave(storage, state)).toBe(true)
    expect(loadSave(storage, now + cycleMs)).toEqual({ status: 'saved', empire: state })
  })

  it.each([
    { extraPlots: 7 },
    { loan: { principal: -1 } },
    { ledger: [{ at: -1, kind: 'trade', amount: 0, description: 'bad time' }] },
    { origin: { grain: { 'north-yard': 3 } } },
    { rules: { grain: { buyEnabled: true, sellEnabled: true, buyBelow: 20, sellAbove: 10,
      dailyLimit: 500, day: 0, spent: 0 } } },
  ])('rejects an invalid management snapshot (%j)', fields => {
    const empire = createEconomy(now)
    const raw = JSON.stringify({ version: saveVersion, empire: { ...empire, management: { ...empire.management, ...fields } } })
    expect(loadSave(memoryStorage(raw), now).status).toBe('corrupt')
  })

  it('recognizes unsupported formats and handles unavailable storage', () => {
    const storage = memoryStorage('{"version":5,"payload":"future data"}')
    expect(loadSave(storage, now).status).toBe('unsupported')
    storage.setItem.mockImplementation(() => { throw new Error('Quota exhausted') })
    expect(writeSave(storage, createEconomy(now))).toBe(false)
    const disabled = { getItem: () => { throw new Error('Disabled') } }
    expect(loadSave(disabled, now).status).toBe('unavailable')
  })
})
