import { describe, expect, it } from 'vitest'
import {
  businessIds, createEconomy, cycleMs, getBusiness, offlineCapMs, resourceIds, storageCapacity, totalOperatingCost,
} from '../domain/economy'
import type { BusinessId, Economy } from '../domain/economy'
import { transact } from './actions'
import { productionStatus, settle } from './production'
import { createSite } from '../domain/management'
import { productionPlan } from './site'

const now = 1_800_000_000_000
const plot = 'north-yard'

function build(business: BusinessId, state: Economy = createEconomy(now)) {
  return transact(state, now, { kind: 'construct', plot, business }).state
}

describe('production and operating costs', () => {
  it.each(businessIds)('applies the %s recipe and expense breakdown exactly once', business => {
    const state = build(business)
    const definition = getBusiness(business)
    const inventory = { ...state.inventory, ...definition.inputs }
    const supplied = { ...state, inventory }
    expect(settle(supplied, now + cycleMs - 1).state).toBe(supplied)
    const { state: next, produced } = settle(supplied, now + cycleMs)
    expect(produced).toBe(1)
    for (const id of resourceIds) {
      expect(next.inventory[id]).toBe(id === definition.output.resource ? definition.output.quantity : 0)
    }
    const building = supplied.buildings[plot]
    if (!building) throw new Error('Missing building')
    const { costs } = productionPlan(supplied, building, createSite(), now + cycleMs)
    expect(next.cashCents).toBe(supplied.cashCents - totalOperatingCost(costs))
    expect(next.finance).toMatchObject(costs)
    expect(supplied.inventory).toEqual(inventory)
    expect(settle(next, now + cycleMs).state).toBe(next)
  })

  it('blocks unavailable inputs and records no expense or output', () => {
    const state = build('steelMill')
    const building = state.buildings[plot]
    if (!building) throw new Error('Missing building')
    state.inventory.ironOre = 4
    expect(productionStatus(state, building)).toEqual({
      kind: 'inputs', missing: [{ resource: 'ironOre', quantity: 1 }, { resource: 'coal', quantity: 4 }],
    })
    const result = settle(state, now + cycleMs)
    expect(result).toMatchObject({ produced: 0, skipped: 1 })
    expect(result.state.inventory).toEqual(state.inventory)
    expect(result.state.finance).toEqual(state.finance)
  })

  it('blocks growth exceeding capacity but lets recipes use inputs to free space', () => {
    const state = build('logging')
    state.inventory.grain = storageCapacity - 5
    const blocked = settle(state, now + cycleMs)
    expect(blocked).toMatchObject({ skipped: 1, produced: 0 })
    expect(blocked.state.cashCents).toBe(state.cashCents)

    const processor = build('foodPlant')
    processor.inventory.grain = storageCapacity
    const result = settle(processor, now + cycleMs)
    expect(result.produced).toBe(1)
    expect(result.state.inventory).toMatchObject({ grain: storageCapacity - 8, food: 7 })
  })

  it('skips an unfunded cycle without a negative balance', () => {
    const state = build('logging')
    state.cashCents = 3700
    const result = settle(state, now + cycleMs)
    expect(result.skipped).toBe(1)
    expect(result.state.cashCents).toBe(3700)
    expect(result.state.finance.wages).toBe(0)
  })

  it('resolves simultaneous production in plot order using shared inventory', () => {
    const state = build('logging')
    const pair = transact(state, now, { kind: 'construct', plot: 'central-works', business: 'sawmill' }).state
    const result = settle(pair, now + cycleMs)
    expect(result.produced).toBe(2)
    expect(result.state.inventory).toMatchObject({ lumber: 6, logs: 0 })
  })

  it('settles elapsed work before applying a purchase or pause', () => {
    const state = build('sawmill')
    const buy = transact(state, now + cycleMs, { kind: 'buy', resource: 'logs', quantity: 6 })
    expect(buy).toMatchObject({ produced: 0, skipped: 1 })
    expect(buy.state.inventory.lumber).toBe(0)

    const pause = transact(buy.state, now + cycleMs * 2, { kind: 'pause', plot, paused: true })
    expect(pause.produced).toBe(1)
    expect(pause.state.inventory).toMatchObject({ logs: 0, lumber: 6 })
    expect(pause.state.buildings[plot]?.paused).toBe(true)
  })
})

describe('timestamp-based settlement', () => {
  it('matches incremental settlement before the cap and survives clock rollback', () => {
    const state = build('logging')
    const time = now + cycleMs * 3
    const once = settle(state, time).state
    let incremental = state
    for (let i = 1; i <= 3; i++) incremental = settle(incremental, now + cycleMs * i).state
    expect(once).toEqual(incremental)
    expect(settle(once, time - cycleMs).state).toBe(once)
    expect(settle(once, time + cycleMs - 1).produced).toBe(0)
    expect(settle(once, time + cycleMs).state.inventory.logs).toBe(24)
  })

  it('caps older time at exactly 24 hours and does not claim the discarded cycles later', () => {
    const state = build('logging')
    const reopen = now + offlineCapMs * 3 + 1234
    const settled = settle(state, reopen)
    expect(settled.capped).toBe(true)
    expect(settled.produced + settled.skipped).toBe(offlineCapMs / cycleMs)
    expect(settled.state.inventory.logs).toBe(498)
    expect(settled.state.settledAt).toBe(reopen)
    expect(settle(settled.state, reopen)).toMatchObject({ state: settled.state, produced: 0, skipped: 0 })
    expect(settle(settled.state, reopen + 1000).produced).toBe(0)
  })
})
