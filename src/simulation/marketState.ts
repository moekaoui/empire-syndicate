import type { EconomicEvent } from '../domain/economicEvents'
import type { Economy } from '../domain/economy'

export function withMarketEvents(estate: Economy, events: readonly EconomicEvent[]) {
  if (!events.length) return estate
  return { ...estate, management: { ...estate.management, marketEvents: events } }
}

export function withoutMarketEvents(estate: Economy) {
  if (!estate.management.marketEvents) return estate
  const management = { ...estate.management }
  delete management.marketEvents
  return { ...estate, management }
}
