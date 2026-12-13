import { describe, expect, it } from 'vitest'
import { createEconomy, warehouseUsed } from '../domain/economy'
import { recoveryCash } from '../domain/management'
import { reservedUnits, contractBond, procurementRules } from '../domain/procurement'
import { financialSummary, transact } from './actions'
import { addOutput } from './ledger'
import { applyProcurement } from './procurement'
import { procurementOffers } from './procurementCatalog'

const hour = 3_600_000
const epoch = 1_800_000_000_000

function loggingEstate() {
  const { state } = transact(createEconomy(epoch), epoch, { kind: 'construct', plot: 'north-yard', business: 'logging' })
  return state
}

describe('corporate procurement', () => {
  it('separates purchased and reserved stock, preserves warehouse space and pays only whole tranches', () => {
    const state = loggingEstate()
    const offers = procurementOffers(epoch, 16, epoch)
    const offer = offers[0]!
    const offerId = offer.id
    expect(applyProcurement(state, epoch, { kind: 'contract-accept', offerId }, offers)).toBeUndefined()
    expect(state.cashCents).toBe(loggingEstate().cashCents - contractBond(offer.unitCents, offer))
    const action = { kind: 'contract-reserve', offerId, quantity: offer.units } as const
    state.inventory.logs += 50
    expect(applyProcurement(state, epoch, action, offers)).toMatch(/own sites/)
    addOutput(state, 'north-yard', 'logs', offer.units)
    const storage = warehouseUsed(state)
    const worth = financialSummary(state, epoch).netWorth
    expect(applyProcurement(state, epoch, action, offers)).toBeUndefined()
    expect(state.inventory.logs).toBe(50)
    expect(warehouseUsed(state)).toBe(storage)
    expect(financialSummary(state, epoch).netWorth).toBe(worth)
    expect(transact(state, epoch, { kind: 'sell', resource: 'logs', quantity: 51 }).error).toBeTruthy()
    expect(applyProcurement(state, epoch, { kind: 'contract-deliver', offerId, quantity: 10 }, offers)).toBeUndefined()
    expect(state.finance.revenue).toBe(0)
    expect(applyProcurement(state, epoch, { kind: 'contract-deliver', offerId, quantity: offer.units - 10 }, offers)).toBeUndefined()
    expect(state.finance.revenue).toBe(offer.unitCents * offer.units)
    expect(state.management.procurement).toMatchObject({ completed: 1, reputation: 2 })
    expect(applyProcurement(state, epoch, { kind: 'contract-accept', offerId }, offers)).toMatch(/one procurement/)
  })

  it('settles recurring tranches at their own deadlines beyond the production cap', () => {
    const state = loggingEstate()
    const offers = procurementOffers(epoch, 16, epoch)
    const offer = offers.find(row => row.kind === 'recurring')!
    const offerId = offer.id
    const at = epoch + 100 * hour
    state.buildings['north-yard']!.paused = true
    addOutput(state, 'north-yard', 'logs', offer.units)
    applyProcurement(state, epoch, { kind: 'contract-accept', offerId }, offers)
    applyProcurement(state, epoch, { kind: 'contract-reserve', offerId, quantity: offer.units }, offers)
    const first = transact(state, epoch + 49 * hour, undefined, [], true)
    expect(first.capped).toBe(true)
    expect(first.state.finance.revenue).toBe(offer.units * offer.unitCents)
    expect(first.state.management.procurement?.active?.installment).toBe(2)
    const second = transact(first.state, at, undefined, [], true)
    expect(second.state.management.procurement).toMatchObject({ completed: 0, defaults: 1, reputation: 0 })
    expect(second.state.management.procurement?.forfeited).toBe(contractBond(offer.unitCents, offer) / 2)
    expect(transact(second.state, at, undefined, [], true).state).toBe(second.state)
  })

  it('allows pre-reservation and release, rejects early shipments and protects the bond on canceled stock', () => {
    const state = loggingEstate()
    const offers = procurementOffers(epoch, 16, epoch)
    const offer = offers.find(row => row.kind === 'recurring')!
    const offerId = offer.id
    const quantity = offer.units
    addOutput(state, 'north-yard', 'logs', quantity * 2)
    applyProcurement(state, epoch, { kind: 'contract-accept', offerId }, offers)
    applyProcurement(state, epoch, { kind: 'contract-reserve', offerId, quantity }, offers)
    applyProcurement(state, epoch, { kind: 'contract-deliver', offerId, quantity }, offers)
    applyProcurement(state, epoch, { kind: 'contract-reserve', offerId, quantity }, offers)
    expect(applyProcurement(state, epoch, { kind: 'contract-deliver', offerId, quantity }, offers)).toMatch(/not opened/)
    expect(applyProcurement(state, epoch, { kind: 'contract-release', offerId, quantity }, offers)).toBeUndefined()
    expect(state.inventory.logs).toBe(quantity)
    expect(reservedUnits(state.management.procurement)).toBe(0)
    expect(state.management.origin.logs?.['north-yard']).toBe(quantity)
  })

  it('returns unused escrow on default and keeps the round lock', () => {
    const state = loggingEstate()
    state.buildings['north-yard']!.paused = true
    const offers = procurementOffers(epoch, 16, epoch)
    const offer = offers[0]!
    const offerId = offer.id
    addOutput(state, 'north-yard', 'logs', 12)
    applyProcurement(state, epoch, { kind: 'contract-accept', offerId }, offers)
    applyProcurement(state, epoch, { kind: 'contract-reserve', offerId, quantity: 12 }, offers)
    const after = transact(state, epoch + offer.deliveryHours * hour, undefined, [], true).state
    expect(after.inventory.logs).toBe(12)
    expect(after.finance.revenue).toBe(0)
    expect(after.management.procurement?.reputation).toBe(0)
    expect(applyProcurement(after, after.settledAt, { kind: 'contract-accept', offerId }, offers)).toMatch(/one procurement/)
  })

  it('does not let a pending refundable bond increase bankruptcy restart funding', () => {
    const state = createEconomy(epoch)
    const offer = procurementOffers(epoch, 16, epoch).find(row => row.kind === 'tender')!
    const bond = contractBond(offer.unitCents, offer)
    state.cashCents = 0
    state.management.procurement = {
      reputation: 9, completed: 4, defaults: 0, forfeited: 0, usedRound: offer.round,
      pending: { offer, unitCents: offer.unitCents, bond },
    }
    const recovered = transact(state, epoch, { kind: 'recover' }, [], true).state
    expect(recovered.cashCents).toBe(recoveryCash - bond)
    const lost = transact(recovered, offer.closesAt, undefined, [], true, false).state
    expect(lost.cashCents).toBe(recoveryCash)
    expect(lost.management.procurement?.reputation).toBe(9)
    expect(lost.management.procurement?.pending).toBeUndefined()
  })

  it('requires a producer, explicit enablement, adequate cash and reputation, and checks the exact close', () => {
    const state = loggingEstate()
    const offers = procurementOffers(epoch, 16, epoch)
    const [logs, grain, industrial] = offers
    const accept = (offerId: string) => ({ kind: 'contract-accept', offerId } as const)
    expect(applyProcurement(state, epoch, accept(logs!.id), offers, false)).toMatch(/disabled/)
    expect(applyProcurement(state, epoch, accept(grain!.id), offers)).toMatch(/producer/)
    expect(applyProcurement(state, epoch, accept(industrial!.id), offers)).toMatch(/reputation/)
    expect(applyProcurement(state, epoch + procurementRules.roundMs, accept(logs!.id), offers)).toMatch(/closed/)
    state.cashCents = 0
    expect(applyProcurement(state, epoch, accept(logs!.id), offers)).toMatch(/Cash/)
    expect(state.management.procurement).toBeUndefined()
  })
})
