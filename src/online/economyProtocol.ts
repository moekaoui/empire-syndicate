import type { ProcurementAction, ProcurementBoard } from '../domain/procurement'
import type { MarketPublication } from '../domain/economicEvents'
import type { Economy } from '../domain/economy'
import type { Action } from '../simulation/actions'

export interface CompetitiveIntent {
  requestId: string
  action: Action | ProcurementAction | null
}

export interface CompetitiveResponse {
  empire: Economy
  now: number
  revision: string
  netWorth: number
  market?: MarketPublication
  procurement?: ProcurementBoard
  error?: string
  offline?: { produced: number; skipped: number; capped: boolean }
}
