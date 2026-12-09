import type { Economy, ResourceId } from '../domain/economy'
import { resourceIds, resources, storedUnits } from '../domain/economy'
import { capacity, dayMs } from '../domain/management'
import { entry, takeInventory } from './ledger'
import { marketQuote } from './market'

export function trade(
  state: Economy, now: number, kind: 'buy' | 'sell', resource: ResourceId, quantity: number,
  limit?: number, automatic = false,
): string | undefined {
  if (!Number.isSafeInteger(quantity) || quantity <= 0) return 'Enter a positive whole number of units.'
  if (!resourceIds.includes(resource)) return 'Unknown resource.'
  const quote = marketQuote(resource, now)[kind]
  if (limit !== undefined && (kind === 'buy' ? quote > limit : quote < limit)) {
    return 'The market price changed. Review the updated quote and try again.'
  }
  const total = quote * quantity
  const finance = state.finance
  if (kind === 'buy') {
    if (quantity > capacity(state.management.extraPlots) - storedUnits(state.inventory)) return 'There is insufficient warehouse space.'
    if (total > state.cashCents) return 'Insufficient cash for this transaction.'
    if (!Number.isSafeInteger(finance.purchases + total)) return 'This transaction would exceed the accounting limit.'
    state.cashCents -= total
    finance.purchases += total
    state.inventory[resource] += quantity
  } else {
    if (quantity > state.inventory[resource]) return 'You do not have enough units to sell.'
    if (!Number.isSafeInteger(state.cashCents + total) || !Number.isSafeInteger(finance.revenue + total)) {
      return 'This transaction would exceed the accounting limit.'
    }
    state.cashCents += total
    finance.revenue += total
    takeInventory(state, resource, quantity, quote)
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
    const quantity = state.inventory[resource] - rule.sellAbove
    if (quantity > 0) trade(state, now, 'sell', resource, quantity, undefined, true)
  }
  for (const resource of resourceIds) {
    const rule = management.rules[resource]
    if (!rule?.buyEnabled) continue
    if (rule.day !== day) { rule.day = day; rule.spent = 0 }
    const price = marketQuote(resource, now).buy
    const quantity = Math.min(
      rule.buyBelow - state.inventory[resource],
      capacity(management.extraPlots) - storedUnits(state.inventory),
      Math.floor((rule.dailyLimit - rule.spent) / price),
      Math.floor((state.cashCents - management.cashReserve) / price),
    )
    if (quantity > 0 && !trade(state, now, 'buy', resource, quantity, price, true)) rule.spent += price * quantity
  }
}
