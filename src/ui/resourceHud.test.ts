import { describe, expect, it } from 'vitest'
import { createEconomy, resourceIds } from '../domain/economy'
import { compactQuantity, resourceInventory, resourceNames } from './ResourceHud'

describe('estate resource HUD', () => {
  it('displays all resources in domain order with player-facing names', () => {
    expect(resourceIds.map(id => resourceNames[id])).toEqual([
      'Logs', 'Lumber', 'Iron ore', 'Coal', 'Steel', 'Crops', 'Food', 'Power',
    ])
  })

  it('abbreviates quantities without changing the underlying count', () => {
    expect([0, 999, 1_200, 25_000, 2_500_000].map(compactQuantity)).toEqual(['0', '999', '1.2K', '25K', '2.5M'])
  })

  it('reports available and reserved stock separately while counting both in the warehouse', () => {
    const empire = createEconomy(0)
    empire.inventory.logs = 31
    empire.inventory.energy = 7
    empire.management.procurement = {
      reputation: 0, usedRound: 0, completed: 0, defaults: 0, forfeited: 0,
      active: {
        offer: { id: 'timber', round: 0, kind: 'supply', name: 'Timber order', resource: 'logs', units: 36,
          installments: 1, minimumRep: 0, reward: 2, unitCents: 500, minimumBid: 0, closesAt: 10_000, deliveryHours: 36 },
        unitCents: 500, bond: 200, opensAt: 0, dueAt: 10_000, installment: 0, delivered: 0,
        reserved: { 'central-works': 9 },
      },
    }
    expect(resourceInventory(empire, 'logs')).toMatchObject({ available: 31, reserved: 9, used: 47 })
    expect(resourceInventory(empire, 'energy')).toMatchObject({ available: 7, reserved: 0, used: 47 })
  })
})
