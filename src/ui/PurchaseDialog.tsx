import { lazy, Suspense, useRef, useState } from 'react'
import { getBusiness, maxLevel, resourceIds, resources, upgradeCost } from '../domain/economy'
import type { Building, Economy } from '../domain/economy'
import { plots } from '../domain/empire'
import { createSite, hub } from '../domain/management'
import type { Action } from '../simulation/actions'
import { money } from './economyText'
import { productionPlan } from '../simulation/site'
import { GameDialog } from './GameDialog'

const Preview = lazy(() => import('../map/BuildingPreview'))
export type CapitalAction = Extract<Action, { kind: 'construct' | 'upgrade' | 'land' | 'hub' }>

export function isCapitalAction(action: Action): action is CapitalAction {
  return action.kind === 'construct' || action.kind === 'upgrade' || action.kind === 'land' || action.kind === 'hub'
}

function quote(empire: Economy, now: number, action: CapitalAction) {
  if (action.kind === 'hub') return { title: `Logistics hub · Tier ${action.level}`, plot: 'Estate-wide', cost: hub(action.level).cost,
    detail: `Adds ${hub(action.level).storage - hub(action.level - 1).storage} warehouse units and increases standard freight capacity.` }
  const plot = plots.find(candidate => candidate.id === action.plot)
  if (action.kind === 'land') return plot && 'price' in plot ? {
    title: `Buy ${plot.name}`, plot: 'Territory expansion', cost: plot.price, detail: 'Adds one buildable plot and 100 warehouse units.',
  } : undefined
  const current = empire.buildings[action.plot]
  const building: Pick<Building, 'business' | 'level'> | undefined = action.kind === 'construct'
    ? { business: action.business, level: 1 } : current && { business: current.business, level: current.level + 1 }
  if (!building || building.level > maxLevel) return
  const business = getBusiness(building.business)
  const cost = action.kind === 'construct' ? business.cost : upgradeCost(building.business, building.level - 1)
  const site = action.kind === 'upgrade' ? empire.management.sites[action.plot] ?? createSite() : createSite()
  const plan = productionPlan(empire, { ...building, paused: false, nextCycleAt: now }, site, now)
  const inputs = resourceIds.filter(resource => plan.inputs[resource]).map(resource =>
    `${plan.inputs[resource]} ${resources[resource].name.toLowerCase()}`)
  const detail = `${plan.output} ${resources[business.output.resource].name.toLowerCase()} per cycle${inputs.length ? ` using ${inputs.join(' and ')}` : ''}.`
  return { title: `${business.name} · Level ${building.level}`, plot: plot?.name, cost, detail, building }
}

export function PurchaseDialog({ empire, now, action, confirm, close }: {
  empire: Economy; now: number; action: CapitalAction; confirm: () => Promise<boolean>; close: (ok: boolean) => void
}) {
  const [busy, setBusy] = useState(false)
  const dialog = useRef<HTMLDialogElement>(null)
  const offer = quote(empire, now, action)
  function finish(accepted: boolean) {
    dialog.current?.close()
    close(accepted)
  }
  return <GameDialog title={offer?.title ?? 'Investment unavailable'} closing={() => close(false)}
    dialogRef={dialog} dismissible={!busy}>
    {offer && <>
      {offer.building && <Suspense fallback={<div className="blueprint-model" aria-hidden="true" />}>
        <Preview {...offer.building} />
      </Suspense>}
      <p className="purchase-detail">{offer.plot} · {offer.detail}</p>
      <dl className="cost-lines purchase-cost">
        <div><dt>Investment</dt><dd>{money(offer.cost)}</dd></div>
        <div><dt>Cash after purchase</dt><dd>{money(empire.cashCents - offer.cost)}</dd></div>
      </dl>
    </>}
    <div className="dialog-actions">
      <button type="button" className="outline" disabled={busy} onClick={() => finish(false)}>Cancel</button>
      <button type="button" className="primary" disabled={!offer || busy || offer.cost > empire.cashCents} onClick={async () => {
        if (busy) return
        setBusy(true)
        finish(await confirm())
      }}>{busy ? 'Confirming…' : 'Confirm purchase'}</button>
    </div>
  </GameDialog>
}
