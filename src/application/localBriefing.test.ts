import { expect, it } from 'vitest'
import { localVisit } from './localBriefing'
import { createEconomy } from '../domain/economy'
import { transact } from '../simulation/actions'
import { briefingDetails } from '../simulation/briefing'

it('reports actual settled cash flows and refuses lifetime counter comparisons after recovery', () => {
  const cache = new Map<string, string>()
  const storage = { getItem: (key: string) => cache.get(key) ?? null, setItem: (key: string, value: string) => { cache.set(key, value) } }
  const start = 1_800_000_000_000
  const estate = createEconomy(start)
  expect(localVisit(storage, estate, start)).toMatchObject({ earnings: null, expenses: null })
  const next = transact(estate, start, { kind: 'buy', resource: 'logs', quantity: 4 }).state
  const later = start + 31 * 60_000
  expect(localVisit(storage, next, later)).toMatchObject({ since: start, earnings: 0, expenses: next.finance.purchases })
  const recovered = createEconomy(later)
  recovered.management.recoveries = 1
  expect(localVisit(storage, recovered, later + 31 * 60_000)).toMatchObject({ earnings: null, expenses: null })
})

it('derives shortages, equipment and loan payments from the current estate', () => {
  const now = 1_800_000_000_000
  const built = transact(createEconomy(now), now, { kind: 'construct', plot: 'north-yard', business: 'sawmill' }).state
  const borrowed = transact(built, now, { kind: 'borrow', amount: 300_000, term: 3 }).state
  borrowed.management.sites['north-yard']!.condition = 450
  const report = briefingDetails(borrowed, now)
  expect(report.shortages).toEqual([{ plot: 'North Yard', shortage: '6 logs' }])
  expect(report.conditions[0]).toMatchObject({ condition: 45 })
  expect(report.nextPayment).toMatchObject({ cents: 103_000, overdue: 0 })
  expect(report.opportunities).toEqual([])
})
