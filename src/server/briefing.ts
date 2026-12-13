import type { Pool } from 'pg'
import type { VisitReport } from '../domain/briefing'
import { RequestError } from './economy'

export async function visitBriefing(pool: Pool, actor: string, world: string) {
  try {
    const result = await pool.query<{ report: VisitReport }>(
      'select competitive_private.visit_briefing($1,$2) as report', [actor, world],
    )
    return result.rows[0]!.report
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code === '42501') {
      throw new RequestError(403, 'World membership is required.')
    }
    throw error
  }
}
