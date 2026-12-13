import type { VisitReport } from '../domain/briefing'
import type { Economy } from '../domain/economy'
import { completedOpeningOrders } from '../domain/management'
import { tuning } from '../domain/tuning'
import type { StoragePort } from '../persistence/localSave'
import { financialSummary } from '../simulation/actions'

const visitKey = 'empire-syndicate.last-visit.v1'
const visitGap = 30 * 60_000

interface LocalVisit {
  at: number
  earnings: number
  expenses: number
  recoveries: number
  report: VisitReport
}

export function localVisit(storage: StoragePort, state: Economy, now: number): VisitReport {
  let previous: LocalVisit | null = null
  try {
    const stored = JSON.parse(storage.getItem(visitKey) ?? 'null') as LocalVisit | null
    if (stored && Number.isSafeInteger(stored.at) && stored.at <= now &&
        Number.isSafeInteger(stored.earnings) && Number.isSafeInteger(stored.expenses) &&
        Number.isSafeInteger(stored.recoveries) && stored.report?.at === stored.at) previous = stored
  } catch {
    // Visiting works without stored presentation history.
  }
  const { finance, management } = state
  const earnings = finance.revenue + finance.salvage + completedOpeningOrders(management.openingOrders) * tuning.openingOrders.award
  const expenses = financialSummary(state, now).expenses + finance.construction + management.interestPaid
  const comparable = previous && previous.recoveries === management.recoveries && earnings >= previous.earnings &&
    expenses >= previous.expenses ? previous : null
  if (comparable && now - comparable.at < visitGap) return comparable.report
  const report = {
    at: now, since: previous?.at ?? now,
    earnings: comparable ? earnings - comparable.earnings : null,
    expenses: comparable ? expenses - comparable.expenses : null,
  }
  try {
    storage.setItem(visitKey, JSON.stringify({ at: now, earnings, expenses, recoveries: management.recoveries, report }))
  } catch {
    // The current briefing is still useful with storage blocked.
  }
  return report
}
