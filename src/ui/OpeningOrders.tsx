import { resourceIds, resources } from '../domain/economy'
import { completedOpeningOrders } from '../domain/management'
import type { Management } from '../domain/management'
import { tuning } from '../domain/tuning'
import { money } from './economyText'

export function OpeningOrders({ orders }: { orders: Management['openingOrders'] }) {
  const { units, slots, award } = tuning.openingOrders
  const completed = completedOpeningOrders(orders)
  return (
    <section aria-label="Opening orders" className="opening-orders">
      <h2>Opening orders · {completed} / {slots} filled</h2>
      <p>Earn {money(award)} for each of the first {slots} different products you produce and ship to the NPC market.
        Each order needs {units} units of that product. Put the award toward a new site or an upgrade.</p>
      {Object.keys(orders).length > 0 && <ul>
        {resourceIds.filter(id => orders[id] !== undefined).map(id =>
          <li key={id}>{resources[id].name} · {orders[id]} / {units}</li>)}
      </ul>}
    </section>
  )
}
