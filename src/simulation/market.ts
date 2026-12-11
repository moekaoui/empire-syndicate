import { resourceIds, resources } from '../domain/economy'
import type { ResourceId } from '../domain/economy'
import { tuning } from '../domain/tuning'

export const marketEpochMs = tuning.market.epochMs

export function marketQuote(resource: ResourceId, now: number, worldSeed = 0) {
  const epoch = Math.floor(now / marketEpochMs)
  const seed = resourceIds.indexOf(resource) + 1
  // A deterministic integer hash keeps prices stable within an epoch.
  const hash = Math.imul(epoch ^ Math.imul(worldSeed, 0x27d4eb2d) ^ (seed * 0x9e3779b9), 0x85ebca6b)
  const variation = tuning.market.midpointVariation
  const change = ((hash ^ (hash >>> 16)) >>> 0) % (variation * 2 + 1) - variation
  const adjusted = resources[resource].price * (100 + change)
  return { buy: Math.ceil(adjusted * (100 + tuning.market.spread) / 10_000), sell: Math.floor(adjusted * (100 - tuning.market.spread) / 10_000) }
}
