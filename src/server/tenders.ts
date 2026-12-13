import type { PoolClient } from 'pg'

export async function resolveTender(connection: PoolClient, actor: string, world: string, round: number) {
  const { rows } = await connection.query<{ winner: string | null }>(
    'select competitive_private.resolve_sealed_tender($1,$2,$3) as winner', [actor, world, round],
  )
  return rows[0]?.winner
}
