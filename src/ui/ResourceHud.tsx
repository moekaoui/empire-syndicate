import { memo } from 'react'
import { getBusiness, resourceIds, warehouseUsed } from '../domain/economy'
import type { Economy, ResourceId } from '../domain/economy'
import type { PlotId } from '../domain/empire'
import { capacity, createSite } from '../domain/management'
import { reservedUnits } from '../domain/procurement'
import { inspectSite } from '../simulation/site'
import { money } from './economyText'

export const resourceNames: Record<ResourceId, string> = {
  logs: 'Logs', lumber: 'Lumber', ironOre: 'Iron ore', coal: 'Coal',
  steel: 'Steel', grain: 'Crops', food: 'Food', energy: 'Power',
}

const units: Record<ResourceId, string> = {
  logs: 'log', lumber: 'lumber unit', ironOre: 'iron ore unit', coal: 'coal unit',
  steel: 'steel unit', grain: 'grain unit', food: 'packaged food unit', energy: 'electricity unit',
}
const exactNumber = new Intl.NumberFormat('en-US')
const compactNumber = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 })
const compactCash = new Intl.NumberFormat('en-US', {
  notation: 'compact', maximumFractionDigits: 1, style: 'currency', currency: 'USD',
})

export function compactQuantity(quantity: number) {
  return compactNumber.format(quantity)
}

export function resourceInventory(empire: Economy, resource: ResourceId) {
  const active = empire.management.procurement?.active
  return {
    available: empire.inventory[resource],
    reserved: active?.offer.resource === resource ? reservedUnits(empire.management.procurement) : 0,
    used: warehouseUsed(empire),
    capacity: capacity(empire.management.extraPlots, empire.management.hubLevel),
  }
}

function unitQuantity(quantity: number, resource: ResourceId) {
  return `${exactNumber.format(quantity)} ${units[resource]}${quantity === 1 ? '' : 's'}`
}

export function ResourceIcon({ resource }: { resource: ResourceId }) {
  return <img className="resource-icon" src={`/hud/${resource}.png`} alt="" width="32" height="32" draggable={false} />
}

export const ResourceHud = memo(function ResourceHud({ inventory, onResource }: {
  inventory: Economy['inventory']
  onResource: (resource: ResourceId) => void
}) {
  return <ul className="resource-hud" aria-label="Resource inventory">
    {resourceIds.map(resource => <li key={resource}>
      <button className={resource === 'energy' ? 'resource-meter power-meter' : 'resource-meter'} type="button"
        aria-label={`${resourceNames[resource]}, ${unitQuantity(inventory[resource], resource)} ${resource === 'energy' ? 'stored' : 'available'}`}
        aria-haspopup="dialog" onClick={() => onResource(resource)}>
        <ResourceIcon resource={resource} />
        <span aria-hidden="true">{compactQuantity(inventory[resource])}</span>
      </button>
    </li>)}
  </ul>
})

function MoneyReading({ label, cents }: { label: string; cents: number }) {
  return <div><dt>{label}</dt><dd title={money(cents)}>
    <span className="sr-only">{money(cents)}</span>
    <span className="hud-cash-full" aria-hidden="true">{money(cents)}</span>
    <span className="hud-cash-compact" aria-hidden="true">{compactCash.format(cents / 100)}</span>
  </dd></div>
}

export function EstateHeader({ empire, netWorth, onResource }: {
  empire: Economy; netWorth: number; onResource: (resource: ResourceId) => void
}) {
  const used = warehouseUsed(empire)
  const limit = capacity(empire.management.extraPlots, empire.management.hubLevel)
  return <header className="estate-header">
    <div className="estate-header-line">
      <div className="estate-title"><img src="/icons/empire-192.png" alt="" width="32" height="32" /><span>{empire.name}</span></div>
      <dl className="hud-finances">
        <MoneyReading label="Cash" cents={empire.cashCents} />
        <MoneyReading label="Net worth" cents={netWorth} />
        <div className="hud-warehouse"><dt>Warehouse</dt><dd aria-label={`${used} of ${limit} units used`} title={`${used} of ${limit} units used`}>{compactQuantity(used)}<span> / </span>{compactQuantity(limit)}</dd></div>
      </dl>
    </div>
    <ResourceHud inventory={empire.inventory} onResource={onResource} />
  </header>
}

export function InventoryDetails({ empire, resource, now, onMarket }: {
  empire: Economy; resource: ResourceId; now: number; onMarket: () => void
}) {
  const stock = resourceInventory(empire, resource)
  const readyPower = resource === 'energy' ? Object.entries(empire.buildings).reduce((sum, [plot, building]) => {
    if (getBusiness(building.business).output.resource !== 'energy') return sum
    const { plan, status } = inspectSite(empire, building, empire.management.sites[plot as PlotId] ?? createSite(), now)
    return sum + (status.kind === 'ready' ? plan.output : 0)
  }, 0) : 0
  return <div className="inventory-detail">
    <div className="inventory-hero"><ResourceIcon resource={resource} />
      <div><strong>{unitQuantity(stock.available, resource)}</strong><p>{resource === 'energy' ? 'Stored and available for use' : 'Available in inventory'}</p></div>
    </div>
    <dl className="cost-lines">
      <div><dt>Reserved for contracts</dt><dd>{unitQuantity(stock.reserved, resource)}</dd></div>
      <div><dt>Warehouse</dt><dd>{exactNumber.format(stock.used)} / {exactNumber.format(stock.capacity)} units</dd></div>
      {resource === 'energy' && <>
        <div><dt>Ready generation per cycle</dt><dd>{unitQuantity(readyPower, resource)}</dd></div>
        <div><dt>NPC grid backup</dt><dd>{empire.management.allowGrid ? 'Enabled' : 'Disabled'}</dd></div>
      </>}
    </dl>
    {resource === 'energy' && <p>Power inventory is stored electricity. Ready generation estimates upcoming output from operational power plants. Grid backup buys power when stored stock runs short.</p>}
    {stock.reserved > 0 && <p>Reserved stock occupies warehouse space and cannot be traded or used in production.</p>}
    <button className="outline" type="button" onClick={onMarket}>Open Market</button>
  </div>
}
