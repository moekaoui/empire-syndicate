import type { Economy, ResourceId } from '../domain/economy'
import { resourceIds, resources, storedUnits } from '../domain/economy'
import { capacity, dayMs } from '../domain/management'
import { entry, takeInventory } from './ledger'
import { recordOpeningOrder } from './openingOrders'
import { marketQuote } from './market'
import { freightQuote, recordFreight, standardFreight } from './freight'

export function trade(
  state: Economy, now: number, kind: 'buy' | 'sell', resource: ResourceId, quantity: number,
  limit?: number, automatic = false, minimumProceeds?: number,
): string | undefined {
  if (!Number.isSafeInteger(quantity) || quantity <= 0) return 'Enter a positive whole number of units.'
  if (!resourceIds.includes(resource)) return 'Unknown resource.'
  const quote = marketQuote(resource, now, state.management.marketSeed, state.management.marketEvents)[kind]
  if (limit !== undefined && (kind === 'buy' ? quote > limit : quote < limit)) {
    return 'The market price changed. Review the updated quote and try again.'
  }
  const total = quote * quantity
  const finance = state.finance
  if (kind === 'buy') {
    if (quantity > capacity(state.management.extraPlots, state.management.hubLevel) - storedUnits(state.inventory)) return 'There is insufficient warehouse space.'
    if (total > state.cashCents) return 'Insufficient cash for this transaction.'
    if (!Number.isSafeInteger(finance.purchases + total)) return 'This transaction would exceed the accounting limit.'
    state.cashCents -= total
    finance.purchases += total
    state.inventory[resource] += quantity
  } else {
    if (quantity > state.inventory[resource]) return 'You do not have enough units to sell.'
    const delivery = freightQuote(state.management, resource, now, quantity)
    if (minimumProceeds !== undefined && delivery.net < minimumProceeds) {
      return 'The market price or freight charge changed. Review the updated payout and try again.'
    }
    if (!Number.isSafeInteger(state.cashCents + delivery.net) || !Number.isSafeInteger(finance.revenue + total) ||
        !Number.isSafeInteger(finance.freight + delivery.fee)) {
      return 'This transaction would exceed the accounting limit.'
    }
    state.cashCents += delivery.net
    finance.revenue += total
    finance.freight += delivery.fee
    recordFreight(state.management, resource, now, quantity, automatic)
    entry(state.management, now, 'freight', -delivery.fee, `Freight · ${resources[resource].name.toLowerCase()}`)
    const produced = takeInventory(state, resource, quantity, quote)
    recordOpeningOrder(state, resource, now, produced)
  }
  entry(state.management, now, 'trade', kind === 'buy' ? -total : total,
    `${automatic ? 'Auto ' : ''}${kind === 'buy' ? 'Bought' : 'Sold'} ${resources[resource].name.toLowerCase()}`)
}

export function runAutomation(state: Economy, now: number) {
  const { management } = state
  const day = Math.floor(now / dayMs)
  // Sell first to free space and raise cash for restocking.
  for (const resource of resourceIds) {
    const rule = management.rules[resource]
    if (!rule?.sellEnabled) continue
    const quantity = Math.min(state.inventory[resource] - rule.sellAbove, standardFreight(management, resource, now).automatic)
    if (quantity > 0) trade(state, now, 'sell', resource, quantity, undefined, true)
  }
  for (const resource of resourceIds) {
    const rule = management.rules[resource]
    if (!rule?.buyEnabled) continue
    if (rule.day !== day) { rule.day = day; rule.spent = 0 }
    const price = marketQuote(resource, now, management.marketSeed, management.marketEvents).buy
    const quantity = Math.min(
      rule.buyBelow - state.inventory[resource],
      capacity(management.extraPlots, management.hubLevel) - storedUnits(state.inventory),
      Math.floor((rule.dailyLimit - rule.spent) / price),
      Math.floor((state.cashCents - management.cashReserve) / price),
    )
    if (quantity > 0 && !trade(state, now, 'buy', resource, quantity, price, true)) rule.spent += price * quantity
  }
}
