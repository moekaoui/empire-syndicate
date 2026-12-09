import { describe, expect, it } from 'vitest'
import { createEconomy, cycleMs } from '../domain/economy'
import type { Economy } from '../domain/economy'
import { completedOpeningOrders } from '../domain/management'
import { tuning } from '../domain/tuning'
import { loadSave, saveVersion, writeSave } from '../persistence/localSave'
import { transact } from './actions'
import type { Action } from './actions'
import { freightQuote } from './freight'

const now = 1_800_057_600_000
const { units, slots, award } = tuning.openingOrders

function apply(state: Economy, at: number, action: Action) {
  const next = transact(state, at, action)
  expect(next.error).toBeUndefined()
  return next.state
}

describe('opening orders', () => {
  it('counts eligible production across shipments and excludes purchased inventory', () => {
    let state = apply(createEconomy(now), now, { kind: 'construct', plot: 'north-yard', business: 'logging' })
    state = apply(state, now, { kind: 'buy', resource: 'logs', quantity: units })
    const at = now + cycleMs * Math.ceil(units / 6)
    state = transact(state, at).state
    state = apply(state, at, { kind: 'sell', resource: 'logs', quantity: units })
    expect(state.management.openingOrders).toEqual({})
    state = apply(state, at, { kind: 'sell', resource: 'logs', quantity: units - 1 })
    expect(state.management.openingOrders.logs).toBe(units - 1)
    const sale = freightQuote(state.management, 'logs', at, 1)
    const next = apply(state, at, { kind: 'sell', resource: 'logs', quantity: 1 })
    expect(next.cashCents - state.cashCents).toBe(sale.net + award)
    expect(completedOpeningOrders(next.management.openingOrders)).toBe(1)
    expect(next.management.ledger).toContainEqual({
      at, amount: award, kind: 'opening-order', description: 'Opening order · Logs',
    })
  })

  it('caps awards across renewal, save reload, and estate recovery', () => {
    let state = createEconomy(now)
    state = apply(state, now, { kind: 'construct', plot: 'north-yard', business: 'logging' })
    state = apply(state, now, { kind: 'construct', plot: 'iron-crossing', business: 'farm' })
    state = apply(state, now, { kind: 'construct', plot: 'central-works', business: 'coalMine' })
    state = apply(state, now, { kind: 'construct', plot: 'east-terminal', business: 'ironMine' })
    const at = now + 5 * cycleMs
    state = transact(state, at).state
    for (const resource of ['logs', 'grain', 'coal', 'ironOre'] as const) {
      state = apply(state, at, { kind: 'sell', resource, quantity: units })
    }
    expect(completedOpeningOrders(state.management.openingOrders)).toBe(slots)
    expect(state.management.openingOrders.ironOre).toBeUndefined()
    expect(state.management.ledger.filter(row => row.kind === 'opening-order')).toHaveLength(slots)

    // The existing estate has no liquid assets other than a negligible cash balance.
    const distressed = { ...createEconomy(at), cashCents: 1, management: {
      ...createEconomy(at).management, openingOrders: state.management.openingOrders,
    } }
    const recovered = apply(distressed, at, { kind: 'recover' })
    let raw: string | null = null
    const disk = { getItem: () => raw, setItem: (_: string, data: string) => { raw = data } }
    expect(writeSave(disk, recovered)).toBe(true)
    state = loadSave(disk, at).empire
    expect(completedOpeningOrders(state.management.openingOrders)).toBe(slots)
    state = apply(state, at, { kind: 'construct', plot: 'north-yard', business: 'logging' })
    const later = at + cycleMs * Math.ceil(units / 6)
    state = apply(state, later, { kind: 'sell', resource: 'logs', quantity: units })
    expect(state.management.ledger.filter(row => row.kind === 'opening-order')).toHaveLength(0)
  })

  it('loads an existing save without opening orders and rejects out-of-range counts', () => {
    const state = createEconomy(now)
    const raw = { version: saveVersion, empire: { ...state, management: { ...state.management, openingOrders: undefined } } }
    const loaded = loadSave({ getItem: () => JSON.stringify(raw) }, now)
    expect(loaded).toMatchObject({ status: 'saved', empire: { management: { openingOrders: {} } } })
    expect(loadSave({ getItem: () => JSON.stringify({
      ...raw, empire: { ...state, management: { ...state.management, openingOrders: { logs: units + 1 } } },
    }) }, now).status).toBe('corrupt')
  })
})
