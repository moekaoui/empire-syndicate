import { getBusiness, resources } from '../domain/economy'
import type { Economy } from '../domain/economy'
import { plots } from '../domain/empire'
import { ownedPlots } from '../domain/management'
import { contractBond, procurementRules, reservedUnits } from '../domain/procurement'
import type { ContractDelivery, ContractOffer, ProcurementAction, ProcurementState } from '../domain/procurement'
import { entry } from './ledger'

const hour = 3_600_000

export function isProcurementAction(action: { kind: string } | null): action is ProcurementAction {
  return action?.kind === 'contract-accept' || action?.kind === 'contract-bid' || action?.kind === 'contract-reserve' ||
    action?.kind === 'contract-release' || action?.kind === 'contract-deliver'
}

function startDelivery(offer: ContractOffer, unitCents: number, bond: number, at: number): ContractDelivery {
  return { offer, unitCents, bond, installment: 1, opensAt: at, dueAt: at + offer.deliveryHours * hour, delivered: 0, reserved: {} }
}

function takeReservation(state: Economy, delivery: ContractDelivery, quantity: number, restore: boolean) {
  const resource = delivery.offer.resource
  const origins = state.management.origin[resource] ??= {}
  for (const { id } of plots) {
    const held = delivery.reserved[id] ?? 0
    const taken = Math.min(held, quantity)
    if (!taken) continue
    if (taken === held) delete delivery.reserved[id]
    else delivery.reserved[id] = held - taken
    if (restore) {
      state.inventory[resource] += taken
      if (state.buildings[id]) origins[id] = (origins[id] ?? 0) + taken
    }
    quantity -= taken
    if (!quantity) break
  }
}

export function defaultProcurement(state: Economy, at: number) {
  const procurement = state.management.procurement
  const delivery = procurement?.active
  if (!procurement || !delivery) return
  takeReservation(state, delivery, reservedUnits(procurement), true)
  procurement.defaults++
  procurement.forfeited += delivery.bond
  state.management.procurementLosses = (state.management.procurementLosses ?? 0) + delivery.bond
  procurement.reputation = Math.max(0, procurement.reputation - procurementRules.defaultReputation)
  procurement.latest = { at, text: `${delivery.offer.name} defaulted. Remaining bond forfeited.` }
  entry(state.management, at, 'capital', -delivery.bond, 'Procurement performance bond forfeited')
  delete procurement.active
}

function completeDelivery(state: Economy, procurement: ProcurementState, delivery: ContractDelivery, quantity: number, at: number) {
  const offer = delivery.offer
  const completed = delivery.delivered + quantity === offer.units
  const gross = offer.units * delivery.unitCents
  const fee = Math.ceil(gross * procurementRules.handlingPercent / 100)
  const refund = Math.ceil(gross * procurementRules.bondPercent / 100)
  if (completed && (!Number.isSafeInteger(state.cashCents + gross - fee + refund) ||
      !Number.isSafeInteger(state.finance.revenue + gross) || !Number.isSafeInteger(state.finance.freight + fee))) {
    return 'This delivery would exceed the accounting limit.'
  }
  takeReservation(state, delivery, quantity, false)
  delivery.delivered += quantity
  if (!completed) return
  delivery.bond -= refund
  state.cashCents += gross - fee + refund
  state.finance.revenue += gross
  state.finance.freight += fee
  entry(state.management, at, 'trade', gross, `Paid contract tranche · ${offer.name}`)
  entry(state.management, at, 'freight', -fee, `Contract handling · ${offer.name}`)
  entry(state.management, at, 'bond', refund, 'Procurement bond released')
  if (delivery.installment < offer.installments) {
    delivery.installment++
    delivery.opensAt = delivery.dueAt
    delivery.dueAt += offer.deliveryHours * hour
    delivery.delivered = 0
    procurement.latest = { at, text: `Delivery paid. Tranche ${delivery.installment} is next.` }
  } else {
    procurement.completed++
    procurement.reputation = Math.min(procurementRules.maximumReputation, procurement.reputation + offer.reward)
    procurement.latest = { at, text: `${offer.name} completed. Reputation increased.` }
    delete procurement.active
  }
}

export function nextProcurementAt(state: Economy, tenderWon?: boolean) {
  const procurement = state.management.procurement
  return procurement?.active?.dueAt ?? (tenderWon !== undefined ? procurement?.pending?.offer.closesAt : undefined) ?? Infinity
}

export function settleProcurement(state: Economy, at: number, tenderWon?: boolean) {
  const procurement = state.management.procurement
  if (!procurement) return
  const bid = procurement.pending
  if (bid && bid.offer.closesAt <= at && tenderWon !== undefined) {
    delete procurement.pending
    if (tenderWon) {
      procurement.active = startDelivery(bid.offer, bid.unitCents, bid.bond, bid.offer.closesAt)
      procurement.latest = { at, text: 'Your sealed bid won. Check the delivery deadline.' }
    } else {
      state.cashCents += bid.bond
      entry(state.management, at, 'bond', bid.bond, 'Unsuccessful tender bond released')
      procurement.latest = { at, text: 'Your sealed bid did not win. The bond was released.' }
    }
  }
  const delivery = procurement.active
  if (!delivery || delivery.dueAt > at) return
  const needed = delivery.offer.units - delivery.delivered
  if (reservedUnits(procurement) < needed || completeDelivery(state, procurement, delivery, needed, at)) {
    defaultProcurement(state, at)
  }
}

export function applyProcurement(state: Economy, now: number, action: ProcurementAction, offers: readonly ContractOffer[], acceptsNew = true) {
  if (action.kind === 'contract-accept' || action.kind === 'contract-bid') {
    if (!acceptsNew) return 'New procurement commitments are disabled.'
    const offer = offers.find(row => row.id === action.offerId)
    if (!offer || now >= offer.closesAt) return 'This opportunity has closed.'
    if ((action.kind === 'contract-bid') !== (offer.kind === 'tender')) return 'Choose the appropriate acceptance or bidding option.'
    const procurement = state.management.procurement
    if (procurement?.active || procurement?.pending || procurement?.usedRound === offer.round) {
      return 'Only one procurement commitment is allowed per round.'
    }
    const reputation = procurement?.reputation ?? 0
    if (reputation < offer.minimumRep) return 'More procurement reputation is required.'
    if (!Object.values(state.buildings).some(site => getBusiness(site.business).output.resource === offer.resource)) {
      return `Build a producer of ${resources[offer.resource].name.toLowerCase()} to qualify.`
    }
    const price = action.kind === 'contract-bid' ? action.unitCents : offer.unitCents
    if (!Number.isSafeInteger(price) || price < offer.minimumBid || price > offer.unitCents) return 'The price is outside the posted bid range.'
    const bond = contractBond(price, offer)
    if (bond > state.cashCents) return 'Cash is too low for the required performance bond.'
    const updated: ProcurementState = procurement ?? { reputation, usedRound: -1, completed: 0, defaults: 0, forfeited: 0 }
    state.management.procurement = updated
    updated.usedRound = offer.round
    state.cashCents -= bond
    entry(state.management, now, 'bond', -bond, 'Procurement performance bond posted')
    if (offer.kind === 'tender') updated.pending = { offer, unitCents: price, bond }
    else updated.active = startDelivery(offer, price, bond, now)
    return
  }

  const procurement = state.management.procurement
  const delivery = procurement?.active
  if (!procurement || !delivery || delivery.offer.id !== action.offerId || now >= delivery.dueAt) {
    return 'There is no matching open delivery.'
  }
  const quantity = action.quantity
  if (!Number.isSafeInteger(quantity) || quantity <= 0) return 'Enter a positive whole number of units.'
  const held = reservedUnits(procurement)
  if (action.kind === 'contract-release') {
    if (quantity > held) return 'That many units are not reserved.'
    takeReservation(state, delivery, quantity, true)
    return
  }
  if (action.kind === 'contract-deliver') {
    if (now < delivery.opensAt) return 'The next delivery window has not opened.'
    if (quantity > held) return 'Reserve enough qualifying stock before shipping.'
    return completeDelivery(state, procurement, delivery, quantity, now)
  }

  const resource = delivery.offer.resource
  const origins = state.management.origin[resource] ?? {}
  const produced = Object.values(origins).reduce((sum, amount) => sum + amount, 0)
  if (quantity > Math.min(produced, state.inventory[resource])) return 'Only goods made at your own sites qualify.'
  if (held + quantity + delivery.delivered > delivery.offer.units) return 'This would reserve more than the current tranche requires.'
  let remaining = quantity
  for (const { id } of ownedPlots(state.management.extraPlots)) {
    const current = origins[id] ?? 0
    const taken = Math.min(current, remaining)
    if (!taken) continue
    if (current === taken) delete origins[id]
    else origins[id] = current - taken
    delivery.reserved[id] = (delivery.reserved[id] ?? 0) + taken
    remaining -= taken
    if (!remaining) break
  }
  state.inventory[resource] -= quantity
}
