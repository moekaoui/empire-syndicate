import { resourceIds, resources } from '../domain/economy'
import type { ResourceId } from '../domain/economy'

export const marketEpochMs = 5 * 60 * 1000

export function marketQuote(resource: ResourceId, now: number) {
  const epoch = Math.floor(now / marketEpochMs)
  const seed = resourceIds.indexOf(resource) + 1
  // A deterministic integer hash keeps prices stable within an epoch.
  const hash = Math.imul(epoch ^ (seed * 0x9e3779b9), 0x85ebca6b)
  const change = ((hash ^ (hash >>> 16)) >>> 0) % 13 - 6
  const adjusted = resources[resource].price * (100 + change)
  return { buy: Math.ceil(adjusted * 106 / 10_000), sell: Math.floor(adjusted * 94 / 10_000) }
}
