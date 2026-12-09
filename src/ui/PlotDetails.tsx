import { useState } from 'react'
import {
  getBusiness, maxLevel, operatingCosts, resources, salvageValue, totalOperatingCost, upgradeCost,
} from '../domain/economy'
import type { Economy } from '../domain/economy'
import { plots } from '../domain/empire'
import type { Action } from '../simulation/actions'
import { marketQuote } from '../simulation/market'
import { productionStatus, projectedMargin } from '../simulation/production'
import { money, recipeText } from './economyText'

export function PlotDetails({ empire, now, dispatch, showBuild, showMarket }: {
  empire: Economy
  now: number
  dispatch: (action: Action, success?: string) => Promise<boolean>
  showBuild: () => void
  showMarket: () => void
}) {
  const [confirming, setConfirming] = useState(false)
  const plot = empire.selectedPlotId
  const selected = plots.find(item => item.id === plot)
  const building = empire.buildings[plot]
  if (!building) return (
    <div className="plot-detail">
      <span className="eyebrow">SELECTED PLOT</span>
      <strong>{selected?.name}</strong>
      <p>Vacant land</p>
      <button className="primary" type="button" onClick={showBuild}>Build on this plot</button>
    </div>
  )

  const business = getBusiness(building.business)
  const costs = operatingCosts(building.business, building.level)
  const upgrade = upgradeCost(building.business, building.level)
  const salvage = salvageValue(building)
  const status = productionStatus(empire, building)
  const margin = projectedMargin(building, now)
  let statusText = `Next cycle in ${Math.max(0, Math.ceil((building.nextCycleAt - now) / 1000))}s`
  switch (status.kind) {
    case 'paused':
      statusText = 'Paused. Resume to restart the production timer.'
      break
    case 'inputs':
      statusText = `Missing ${status.missing.map(({ resource, quantity }) =>
        `${quantity} ${resources[resource].name.toLowerCase()}`).join(' and ')}.`
      break
    case 'storage':
      statusText = `Warehouse full. Free ${status.spaceNeeded} more units to produce.`
      break
    case 'cash':
      statusText = `Short ${money(status.centsNeeded)} for operating costs.`
      break
  }

  return (
    <div className="plot-detail">
      <span className="eyebrow">SELECTED PLOT · {selected?.name}</span>
      <strong>{business.name} · Level {building.level}</strong>
      <p>{recipeText(building.business, building.level)} per cycle</p>
      <p className={status.kind === 'ready' ? 'ready-status' : 'cost-note'}>{statusText}</p>
      <p>{money(totalOperatingCost(costs))} per completed cycle</p>
      <dl className="cost-lines">
        <div><dt>Wages</dt><dd>{money(costs.wages)}</dd></div>
        <div><dt>Electricity</dt><dd>{money(costs.electricity)}</dd></div>
        <div><dt>Maintenance</dt><dd>{money(costs.maintenance)}</dd></div>
        <div><dt>Estimated sale value</dt><dd>{money(marketQuote(business.output.resource, now).sell * business.output.quantity * building.level)}</dd></div>
      </dl>
      <p className={margin < 0 ? 'cost-note' : undefined}>
        {margin < 0 ? 'Projected loss' : 'Projected margin'} of {money(Math.abs(margin))} per cycle at current market prices.
        Cash falls when production runs and rises when you sell the output.
      </p>
      {status.kind !== 'ready' && status.kind !== 'paused' &&
        <button className="outline" type="button" onClick={showMarket}>Open marketplace</button>}
      <div className="plot-actions">
        <button className="outline" type="button" onClick={() => void dispatch(
          { kind: 'pause', plot, paused: !building.paused }, building.paused ? 'Production resumed.' : 'Production paused.',
        )}>{building.paused ? 'Resume' : 'Pause'}</button>
        <button className="outline" type="button" disabled={building.level >= maxLevel || empire.cashCents < upgrade}
          onClick={() => void dispatch({ kind: 'upgrade', plot }, `Upgraded to level ${building.level + 1}.`)}>
          {building.level >= maxLevel ? 'Max level' : `Upgrade · ${money(upgrade)}`}
        </button>
      </div>
      {building.level < maxLevel && empire.cashCents < upgrade &&
        <p className="cost-note">Short {money(upgrade - empire.cashCents)} for the upgrade.</p>}
      {confirming ? (
        <div className="demolish">
          <p>Clear this plot and recover {money(salvage)} in salvage?</p>
          <div className="plot-actions">
            <button className="danger" type="button" onClick={() => void dispatch(
              { kind: 'demolish', plot }, `Plot cleared. Recovered ${money(salvage)}.`,
            ).then(ok => { if (ok) setConfirming(false) })}>Confirm demolition</button>
            <button className="outline" type="button" onClick={() => setConfirming(false)}>Cancel</button>
          </div>
        </div>
      ) : <button className="danger" type="button" onClick={() => setConfirming(true)}>Demolish</button>}
    </div>
  )
}
