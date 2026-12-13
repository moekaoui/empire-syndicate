import { z } from 'zod'
import { businessIds, resourceIds } from '../domain/economy'
import { isPlotId, maxEmpireNameLength } from '../domain/empire'
import { loanTerms, staffingOptions, wageOptions } from '../domain/management'
import type { Action } from '../simulation/actions'

const plot = z.custom<Extract<Action, { kind: 'select' }>['plot']>(isPlotId)
const resource = z.enum(resourceIds)
const quantity = z.number().int().positive()
const cents = z.number().int().nonnegative()
const flag = z.boolean()
const offerId = z.string().regex(/^\d{1,9}-[a-z]+$/)
const action = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('rename'), name: z.string().max(maxEmpireNameLength) }),
  z.strictObject({ kind: z.literal('select'), plot }),
  z.strictObject({ kind: z.literal('construct'), plot, business: z.enum(businessIds) }),
  z.strictObject({ kind: z.literal('upgrade'), plot }),
  z.strictObject({ kind: z.literal('pause'), plot, paused: flag }),
  z.strictObject({ kind: z.literal('demolish'), plot }),
  z.strictObject({ kind: z.literal('buy'), resource, quantity, limit: cents.optional() }),
  z.strictObject({ kind: z.literal('sell'), resource, quantity, limit: cents.optional(), minimumProceeds: cents.optional() }),
  z.strictObject({ kind: z.literal('staff'), plot, staffing: z.literal(staffingOptions),
    wageRate: z.literal(wageOptions), autoRepair: flag }),
  z.strictObject({ kind: z.literal('repair'), plot }),
  z.strictObject({ kind: z.literal('land'), plot }),
  z.strictObject({ kind: z.literal('release-land'), plot }),
  z.strictObject({ kind: z.literal('hub'), level: quantity }),
  z.strictObject({ kind: z.literal('policies'), allowGrid: flag, cashReserve: cents }),
  z.strictObject({ kind: z.literal('rule'), resource, rule: z.strictObject({
    buyBelow: cents, sellAbove: cents, dailyLimit: cents, buyEnabled: flag, sellEnabled: flag,
  }) }),
  z.strictObject({ kind: z.literal('borrow'), amount: cents, term: z.literal(loanTerms) }),
  z.strictObject({ kind: z.literal('repay'), full: flag }),
  z.strictObject({ kind: z.literal('recover') }),
  z.strictObject({ kind: z.literal('contract-accept'), offerId }),
  z.strictObject({ kind: z.literal('contract-bid'), offerId, unitCents: quantity }),
  z.strictObject({ kind: z.literal('contract-reserve'), offerId, quantity }),
  z.strictObject({ kind: z.literal('contract-release'), offerId, quantity }),
  z.strictObject({ kind: z.literal('contract-deliver'), offerId, quantity }),
])

export const commandSchema = z.strictObject({
  worldId: z.uuid().transform(value => value.toLowerCase()),
  requestId: z.uuid().transform(value => value.toLowerCase()),
  action: action.nullable(),
})

export type Command = z.infer<typeof commandSchema>
