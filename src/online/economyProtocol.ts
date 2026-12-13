import type { MarketPublication } from '../domain/economicEvents'
import type { Economy } from '../domain/economy'
import type { Action } from '../simulation/actions'

export interface CompetitiveIntent {
  requestId: string
  action: Action | null
}

export interface CompetitiveResponse {
  empire: Economy
  now: number
  revision: string
  netWorth: number
  market?: MarketPublication
  error?: string
  offline?: { produced: number; skipped: number; capped: boolean }
}
