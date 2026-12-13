import { useState } from 'react'
import { resourceIds, resources, storedUnits } from '../domain/economy'
import type { Economy, ResourceId } from '../domain/economy'
import type { Action } from '../simulation/actions'
import { marketEpochMs, marketQuote } from '../simulation/market'
import { money } from './economyText'
import { capacity } from '../domain/management'
import { OpeningOrders } from './OpeningOrders'
import { MarketPolicies } from './MarketPolicies'
import { freightQuote, standardFreight } from '../simulation/freight'

export function MarketPanel({ empire, now, dispatch }: {
  empire: Economy
  now: number
  dispatch: (action: Action, success?: string) => Promise<boolean>
}) {
  const [resource, setResource] = useState<ResourceId>('logs')
  const [units, setUnits] = useState('6')
  const storageCapacity = capacity(empire.management.extraPlots, empire.management.hubLevel)
  const quantity = Number(units)
  const validQuantity = Number.isSafeInteger(quantity) && quantity > 0 && quantity <= storageCapacity
  const used = storedUnits(empire.inventory)
  const quote = marketQuote(resource, now, empire.management.marketSeed, empire.management.marketEvents)
  const maxBuy = Math.min(storageCapacity - used, Math.floor(empire.cashCents / quote.buy))
  const maxSell = empire.inventory[resource]
  const delivery = freightQuote(empire.management, resource, now, validQuantity ? quantity : 0)
  const freight = standardFreight(empire.management, resource, now)
  const untilUpdate = Math.ceil((marketEpochMs - now % marketEpochMs) / 1000)

  function trade(kind: 'buy' | 'sell') {
    const order = kind === 'buy' ? { kind, resource, quantity, limit: quote.buy } as const
      : { kind, resource, quantity, limit: quote.sell, minimumProceeds: delivery.net } as const
    return dispatch(order, `${kind === 'buy' ? 'Bought' : 'Sold'} ${quantity} units of ${resources[resource].name.toLowerCase()}.`)
  }

  return (
    <>
    <div className="market-layout">
      <section className="panel section-content" aria-labelledby="warehouse-title">
        <h2 id="warehouse-title">Prices and inventory</h2>
        <p>Warehouse {used} / {storageCapacity} units · Prices refresh in {Math.floor(untilUpdate / 60)}m {untilUpdate % 60}s</p>
        <table className="market-table">
          <thead><tr><th scope="col">Resource</th><th scope="col">Owned</th><th scope="col">Buy</th><th scope="col">Sell</th></tr></thead>
          <tbody>{resourceIds.map(id => {
            const prices = marketQuote(id, now, empire.management.marketSeed, empire.management.marketEvents)
            return <tr key={id} className={resource === id ? 'market-selected' : undefined}>
              <th scope="row"><button type="button" aria-pressed={resource === id}
                onClick={() => setResource(id)}>{resources[id].name}</button></th>
              <td>{empire.inventory[id]}</td><td>{money(prices.buy)}</td><td>{money(prices.sell)}</td>
            </tr>
          })}</tbody>
        </table>
      </section>
      <section className="panel section-content order" aria-labelledby="order-title">
        <h2 id="order-title">Trade {resources[resource].name.toLowerCase()}</h2>
        <p>The NPC market has unlimited stock. Your cash and warehouse space limit purchases.</p>
        <label htmlFor="trade-quantity">Quantity</label>
        <div className="quantity-row">
          <input id="trade-quantity" type="number" inputMode="numeric" min={1} max={storageCapacity} step={1}
            value={units} onChange={event => setUnits(event.target.value)} />
          <button className="outline" type="button" disabled={maxBuy === 0}
            onClick={() => setUnits(String(maxBuy))}>Max buy</button>
          <button className="outline" type="button" disabled={maxSell === 0}
            onClick={() => setUnits(String(maxSell))}>Max sell</button>
        </div>
        <div className="trade-actions">
          <button className="primary" type="button" disabled={!validQuantity || quantity > maxBuy}
            onClick={() => void trade('buy')}>Buy{validQuantity ? ` · ${money(quantity * quote.buy)}` : ''}</button>
          <button className="outline" type="button" disabled={!validQuantity || quantity > maxSell}
            onClick={() => void trade('sell')}>Sell{validQuantity ? ` · ${money(delivery.net)}` : ''}</button>
        </div>
        <p>Can buy {maxBuy} units · Can sell {maxSell} units</p>
        <p>Standard freight remaining today · {freight.remaining} units, including {freight.automatic} for automatic sales.</p>
        {validQuantity && <p>Sale value {money(delivery.gross)} · Freight {money(delivery.fee)}
          {delivery.overflow > 0 && ` · ${delivery.overflow} units at overflow rates`}</p>}
      </section>
    </div>
    <div className="panel onboarding"><OpeningOrders orders={empire.management.openingOrders} /></div>
    <MarketPolicies empire={empire} now={now} resource={resource} dispatch={dispatch} />
    </>
  )
}
