import { expect, it } from 'vitest'
import { createEconomy } from '../domain/economy'
import { transact } from '../simulation/actions'
import { siteSignals } from './siteSignals'

it('reflects the authoritative production, shortage, wear and pause states', () => {
  const now = 1_800_000_000_000
  let estate = createEconomy(now)
  estate = transact(estate, now, { kind: 'construct', plot: 'north-yard', business: 'logging' }).state
  estate = transact(estate, now, { kind: 'construct', plot: 'central-works', business: 'sawmill' }).state
  expect(siteSignals(estate, now)).toMatchObject({
    'north-yard': { mode: 'active', completed: 0 },
    'central-works': { mode: 'shortage', completed: 0 },
  })
  estate.management.sites['north-yard']!.condition = 220
  expect(siteSignals(estate, now)['north-yard']?.mode).toBe('maintenance')
  estate = transact(estate, now, { kind: 'pause', plot: 'north-yard', paused: true }).state
  expect(siteSignals(estate, now)['north-yard']?.mode).toBe('paused')
})
