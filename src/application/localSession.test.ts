import { describe, expect, it } from 'vitest'
import { cycleMs, offlineCapMs } from '../domain/economy'
import { createEmpire } from '../domain/empire'
import { loadSave, saveVersion } from '../persistence/localSave'
import { createLocalSession } from './localSession'

const now = 1_800_000_000_000

function memory(initial: string | null = null) {
  let raw = initial
  let writable = true
  return {
    getItem: () => raw,
    setItem: (_: string, value: string) => {
      if (!writable) throw new Error('Quota exhausted')
      raw = value
    },
    setWritable: (value: boolean) => { writable = value },
  }
}

describe('local session transactions', () => {
  it('persists migration on first settlement and preserves the original player fields', () => {
    const empire = { ...createEmpire(), name: 'Older empire', cashCents: 12345 }
    const disk = memory(JSON.stringify({ version: 1, empire }))
    const session = createLocalSession(disk, now)
    const result = session.run(now)
    expect(result.offline).toBeUndefined()
    expect(JSON.parse(disk.getItem() ?? '').version).toBe(saveVersion)
    expect(loadSave(disk, now).empire).toMatchObject(empire)
  })

  it('settles a returning player once across reloads and independent tab sessions', () => {
    const disk = memory()
    const first = createLocalSession(disk, now)
    first.run(now, { kind: 'construct', plot: 'north-yard', business: 'logging' })
    const reopen = now + offlineCapMs * 2
    const tab1 = createLocalSession(disk, reopen)
    const tab2 = createLocalSession(disk, reopen)
    const result = tab1.run(reopen)
    expect(result.offline).toMatchObject({ produced: 83, capped: true })
    expect(result.empire.inventory.logs).toBe(498)

    const parallel = tab2.run(reopen)
    expect(parallel.empire).toEqual(result.empire)
    expect(parallel.offline).toBeUndefined()
    const reloaded = createLocalSession(disk, reopen + 1000).run(reopen + 1000)
    expect(reloaded.empire).toEqual(result.empire)
    expect(reloaded.offline).toBeUndefined()
  })

  it.each(['{invalid', '{"version":99,"data":"preserve"}'])('allows temporary play and preserves %s', raw => {
    const disk = memory(raw)
    const session = createLocalSession(disk, now)
    session.run(now, { kind: 'construct', plot: 'north-yard', business: 'logging' })
    expect(session.run(now + cycleMs).empire.inventory.logs).toBe(6)
    expect(disk.getItem()).toBe(raw)
  })

  it('does not lose in-memory mutations on a transient write error', () => {
    const disk = memory()
    const session = createLocalSession(disk, now)
    session.run(now)
    disk.setWritable(false)
    expect(session.run(now, { kind: 'construct', plot: 'north-yard', business: 'logging' }).status).toBe('unavailable')
    disk.setWritable(true)
    expect(session.run(now + cycleMs)).toMatchObject({ status: 'saved', empire: { inventory: { logs: 6 } } })
    expect(loadSave(disk, now).empire.inventory.logs).toBe(6)
  })
})
