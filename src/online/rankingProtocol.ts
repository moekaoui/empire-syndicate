export const rankingMetrics = {
  netWorth: 'Net worth', profit: 'Operating profit', revenue: 'Revenue', size: 'Empire size',
} as const

export type RankingMetric = keyof typeof rankingMetrics
export const rankingKeys = Object.keys(rankingMetrics) as RankingMetric[]

export interface RankedPlayer extends Record<RankingMetric, number> {
  playerId: string
  displayName: string
  empireName: string
  host: boolean
  plots: number
  ranks: Record<RankingMetric, number>
}

export interface RankSample {
  at: number
  netWorth: number
  profit: number
  revenue: number
}

export interface WorldRanking {
  worldName: string
  capacity: number
  calculatedAt: number
  players: RankedPlayer[]
  history: RankSample[]
}
