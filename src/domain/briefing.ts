export interface VisitReport {
  since: number
  at: number
  earnings: number | null
  expenses: number | null
  rank?: { latest: number; previous: number; latestAt: number; previousAt: number } | null
}
