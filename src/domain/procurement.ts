import type { ResourceId } from './economy'
import type { PlotId } from './empire'

export type ContractKind = 'supply' | 'tender' | 'recurring'

export interface ContractOffer {
  id: string
  round: number
  kind: ContractKind
  name: string
  resource: ResourceId
  units: number
  installments: number
  minimumRep: number
  reward: number
  unitCents: number
  minimumBid: number
  closesAt: number
  deliveryHours: number
  event?: string
}

export interface ContractDelivery {
  offer: ContractOffer
  unitCents: number
  bond: number
  opensAt: number
  dueAt: number
  installment: number
  delivered: number
  reserved: Partial<Record<PlotId, number>>
}

export interface PendingTender {
  offer: ContractOffer
  unitCents: number
  bond: number
}

export interface ProcurementState {
  reputation: number
  usedRound: number
  completed: number
  defaults: number
  forfeited: number
  active?: ContractDelivery
  pending?: PendingTender
  latest?: { at: number; text: string }
}

export interface ProcurementBoard {
  acceptsNew: boolean
  offers: ContractOffer[]
  assessment: { estimatedUnitCosts: Partial<Record<ResourceId, number>>; productionUnitCosts: Partial<Record<ResourceId, number>>; producedStock: Partial<Record<ResourceId, number>> }
}

export type ProcurementAction =
  | { kind: 'contract-accept'; offerId: string }
  | { kind: 'contract-bid'; offerId: string; unitCents: number }
  | { kind: 'contract-reserve'; offerId: string; quantity: number }
  | { kind: 'contract-release'; offerId: string; quantity: number }
  | { kind: 'contract-deliver'; offerId: string; quantity: number }

export const procurementRules = {
  roundMs: 4 * 86_400_000,
  biddingHours: 36,
  bondPercent: 20,
  handlingPercent: 4,
  defaultReputation: 2,
  maximumReputation: 100,
} as const

export function reservedUnits(procurement?: ProcurementState) {
  return Object.values(procurement?.active?.reserved ?? {}).reduce((sum, units) => sum + units, 0)
}

export function contractBond(unitCents: number, offer: ContractOffer) {
  return Math.ceil(unitCents * offer.units * procurementRules.bondPercent / 100) * offer.installments
}
