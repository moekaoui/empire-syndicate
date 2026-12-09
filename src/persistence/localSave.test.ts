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
  ])('rejects invalid version 2 state (%j)', fields => {
    const storage = memoryStorage(JSON.stringify({ version: saveVersion, empire: { ...createEconomy(now), ...fields } }))
    expect(loadSave(storage, now).status).toBe('corrupt')
  })

  it('recognizes unsupported formats and handles unavailable storage', () => {
    const storage = memoryStorage('{"version":3,"payload":"future data"}')
    expect(loadSave(storage, now).status).toBe('unsupported')
    storage.setItem.mockImplementation(() => { throw new Error('Quota exhausted') })
    expect(writeSave(storage, createEconomy(now))).toBe(false)
    const disabled = { getItem: () => { throw new Error('Disabled') } }
    expect(loadSave(disabled, now).status).toBe('unavailable')
  })
})
