import type { Economy } from '../domain/economy'
import type { PlotId } from '../domain/empire'
import { createSite, ownedPlots } from '../domain/management'
import { inspectSite } from '../simulation/site'

export const signalLabels = {
  active: 'Production ready', paused: 'Paused', maintenance: 'Equipment wear', shortage: 'Production blocked',
} as const
export type SiteSignal = keyof typeof signalLabels
export type SiteSignals = Partial<Record<PlotId, { mode: SiteSignal; completed: number }>>

export function siteSignals(empire: Economy, now: number) {
  const signals: SiteSignals = {}
  for (const plot of ownedPlots(empire.management.extraPlots)) {
    const building = empire.buildings[plot.id]
    if (!building) continue
    const site = empire.management.sites[plot.id] ?? createSite()
    const { status } = inspectSite(empire, building, site, now)
    const mode = status.kind === 'paused' ? 'paused' : status.kind === 'condition' ? 'maintenance' :
      status.kind !== 'ready' ? 'shortage' : site.condition < 450 ? 'maintenance' : 'active'
    signals[plot.id] = { mode, completed: site.stats.completed }
  }
  return signals
}
