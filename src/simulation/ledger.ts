import { ledgerLimit, ownedPlots } from '../domain/management'
import type { Entry, EntryKind, Management } from '../domain/management'
import type { Economy, ResourceId } from '../domain/economy'
import type { PlotId } from '../domain/empire'

// Attach an optional full journal to the transient clone, outside the save shape.
const journals = new WeakMap<Management, Entry[]>()

export function journalEntries(management: Management, entries?: Entry[]) {
  if (entries) journals.set(management, entries)
}

export function inheritJournal(source: Management, target: Management) {
  journalEntries(target, journals.get(source))
}

export function entry(management: Management, at: number, kind: EntryKind, amount: number, description: string) {
  journals.get(management)?.push({ at, kind, amount, description })
  const history = management.ledger
  if (kind === 'operations' || kind === 'trade' || kind === 'freight') {
    const hour = Math.floor(at / 3_600_000)
    for (let i = history.length - 1; i >= 0; i--) {
      const old = history[i]
      if (!old || Math.floor(old.at / 3_600_000) < hour) break
      if (old.kind === kind && old.description === description) {
        amount += old.amount
        history.splice(i, 1)
        break
      }
    }
  }
  history.push({ at, kind, amount, description })
  if (history.length > ledgerLimit) history.shift()
}

export function takeInventory(state: Economy, resource: ResourceId, quantity: number, saleCents = 0) {
  if (!quantity) return 0
  let produced = 0
  const origins = state.management.origin[resource]
  if (origins) {
    const tracked = Object.values(origins).reduce((sum, value) => sum + value, 0)
    let remaining = quantity - (state.inventory[resource] - tracked)
    for (const { id } of ownedPlots(state.management.extraPlots)) {
      const sourced = origins[id] ?? 0
      if (remaining <= 0 || sourced === 0) continue
      const used = Math.min(sourced, remaining)
      produced += used
      const site = state.management.sites[id]
      if (saleCents && site) site.stats.sales += used * saleCents
      remaining -= used
      if (used === sourced) delete origins[id]
      else origins[id] = sourced - used
    }
  }
  state.inventory[resource] -= quantity
  return produced
}

export function addOutput(state: Economy, plot: PlotId, resource: ResourceId, quantity: number) {
  if (!quantity) return
  const origins = state.management.origin[resource] ??= {}
  origins[plot] = (origins[plot] ?? 0) + quantity
  state.inventory[resource] += quantity
}
