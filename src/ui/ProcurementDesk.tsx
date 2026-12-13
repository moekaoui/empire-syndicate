import { useState } from 'react'
import { resources } from '../domain/economy'
import type { Economy } from '../domain/economy'
import { contractBond, procurementRules, reservedUnits } from '../domain/procurement'
import type { ContractDelivery, ContractOffer, ProcurementAction, ProcurementBoard } from '../domain/procurement'
import { money } from './economyText'
import { GameDialog } from './GameDialog'

export type Procure = (action: ProcurementAction, success?: string) => Promise<boolean>
const when = (at: number) => new Date(at).toLocaleString()
const category = { supply: 'STANDARD SUPPLY', tender: 'SEALED TENDER', recurring: 'RECURRING AGREEMENT' } as const

function OpenDelivery({ delivery, reserved, produced, now, run }: {
  delivery: ContractDelivery; reserved: number; produced: number; now: number; run: Procure
}) {
  const { offer } = delivery
  const [quantity, setQuantity] = useState('1')
  const units = Number(quantity)
  const valid = Number.isSafeInteger(units) && units > 0
  const canReserve = Math.min(produced, offer.units - delivery.delivered - reserved)

  return <section className="panel section-content procurement-active">
    <p className="eyebrow">{category[offer.kind]} · TRANCHE {delivery.installment} OF {offer.installments}</p>
    <h2>{offer.name}</h2>
    <p>{delivery.delivered} / {offer.units} {resources[offer.resource].name.toLowerCase()} shipped · {reserved} reserved · {produced} qualifying units available</p>
    <progress aria-label="Units shipped" value={delivery.delivered} max={offer.units} />
    <p>Due {when(delivery.dueAt)}. The NPC buyer ships enough reserved goods automatically at the deadline. An incomplete tranche is unpaid. Automated trading can still sell unreserved stock.</p>
    {now < delivery.opensAt && <p>Manual shipment opens {when(delivery.opensAt)}. You can reserve stock now.</p>}
    <label>Units <input type="number" min={1} max={offer.units} value={quantity} onChange={event => setQuantity(event.target.value)} /></label>
    <div className="procurement-actions">
      <button className="outline" type="button" disabled={!valid || units > canReserve}
        onClick={() => void run({ kind: 'contract-reserve', offerId: offer.id, quantity: units }, 'Contract stock reserved.')}>Reserve stock</button>
      <button className="outline" type="button" disabled={!valid || units > reserved}
        onClick={() => void run({ kind: 'contract-release', offerId: offer.id, quantity: units }, 'Reserved units released.')}>Release stock</button>
      <button className="primary" type="button" disabled={!valid || units > reserved || now < delivery.opensAt}
        onClick={() => void run({ kind: 'contract-deliver', offerId: offer.id, quantity: units }, 'Shipment recorded. Check the delivery status.')}>Ship reserved stock</button>
    </div>
  </section>
}

export function ProcurementDesk({ empire, board, now, run }: {
  empire: Economy; board?: ProcurementBoard; now: number; run?: Procure
}) {
  const [selection, setSelection] = useState<ContractOffer>()
  const [bid, setBid] = useState('')
  const [busy, setBusy] = useState(false)
  const procurement = empire.management.procurement
  if (!board || !run) return <section className="panel section-content">
    <h2>NPC procurement</h2>
    <p>Supply orders, tenders and standing agreements settle on the competitive server. A private world with one member can use all three.</p>
    <a className="mode-link" href="/?mode=online">Open world lobby</a>
  </section>

  const reputation = procurement?.reputation ?? 0
  const offers = board.offers
  const active = procurement?.active
  const pending = procurement?.pending
  const taken = active || pending || (offers.length > 0 && procurement?.usedRound === offers[0]!.round)
  const production = (offer: ContractOffer) => board.assessment.productionUnitCosts[offer.resource]
  const stock = (offer: ContractOffer) => board.assessment.producedStock[offer.resource] ?? 0
  const priceInput = selection?.kind === 'tender' ? Math.round(Number(bid) * 100) : selection?.unitCents ?? 0
  const price = Number.isSafeInteger(priceInput) ? priceInput : 0
  const bond = selection && contractBond(price, selection)
  const valid = selection && Number.isSafeInteger(price) && price >= selection.minimumBid &&
    price <= selection.unitCents && bond !== undefined && bond <= empire.cashCents

  return <div className="procurement-desk">
    <section className="panel section-content procurement-summary">
      <div><p className="eyebrow">NPC PROCUREMENT</p><h2>Corporate reputation</h2></div>
      <dl><div><dt>Reputation</dt><dd>{reputation}</dd></div><div><dt>Completed</dt><dd>{procurement?.completed ?? 0}</dd></div>
        <div><dt>Defaults</dt><dd>{procurement?.defaults ?? 0}</dd></div></dl>
      <p>One commitment per four-day world round. Standard orders remain available at reputation zero. Industrial orders open at reputation 6. Larger strategic orders open at reputation 20.</p>
      {procurement?.latest && <p role="status">{procurement.latest.text} · {when(procurement.latest.at)}</p>}
    </section>
    {active && <OpenDelivery key={`${active.offer.id}:${active.installment}`} delivery={active} reserved={reservedUnits(procurement)}
      produced={stock(active.offer)} now={now} run={run} />}
    {pending && <section className="panel section-content">
      <h2>Sealed bid submitted</h2>
      <p>{pending.offer.name} · Your bid {money(pending.unitCents)} per unit · {money(pending.bond)} held</p>
      <p>Closes {when(pending.offer.closesAt)}. The result appears after server settlement. An unsuccessful bid releases the entire bond.</p>
    </section>}
    {!board.acceptsNew && <p className="panel section-content">New commitments are disabled. Existing deliveries keep their terms.</p>}
    <div className="procurement-list">
      {offers.map(offer => {
        const unit = production(offer)
        const gross = offer.unitCents * offer.units
        const fee = Math.ceil(gross * procurementRules.handlingPercent / 100)
        const deadline = now >= offer.closesAt
        return <article className="panel section-content procurement-offer" key={offer.id}>
          <p className="eyebrow">{category[offer.kind]}</p><h2>{offer.name}</h2>
          <p>{offer.units} {resources[offer.resource].name.toLowerCase()} per delivery · {offer.installments} {offer.installments === 1 ? 'delivery' : 'deliveries'}</p>
          {offer.event && <p>Round demand · {offer.event}</p>}
          <dl className="purchase-cost">
            <div><dt>{offer.kind === 'tender' ? 'Maximum net payment per tranche' : 'Net payment per tranche'}</dt><dd>{money(gross - fee)}</dd></div>
            <div><dt>Handling per tranche at posted price</dt><dd>{money(fee)}</dd></div>
            <div><dt>Estimated production cost per tranche</dt><dd>{unit === undefined ? 'Producer required' : money(offer.units * unit)}</dd></div>
            <div><dt>Current NPC sale value per unit</dt><dd>{money(board.assessment.estimatedUnitCosts[offer.resource] ?? 0)}</dd></div>
            <div><dt>Reputation required / earned</dt><dd>{offer.minimumRep} / +{offer.reward}</dd></div>
          </dl>
          <p>{deadline ? 'Closed' : `Closes ${when(offer.closesAt)}`} · First delivery due {offer.deliveryHours}h after {offer.kind === 'tender' ? 'bidding closes' : 'acceptance'}.</p>
          {offer.kind === 'tender' && <p>One award. Lowest eligible price wins below the NPC ceiling. Higher reputation breaks price ties, followed by a deterministic private draw.</p>}
          <button type="button" className="outline" disabled={deadline || Boolean(taken) || reputation < offer.minimumRep || unit === undefined}
            onClick={() => { setSelection(offer); setBid((offer.unitCents / 100).toFixed(2)) }}>
            {offer.kind === 'tender' ? 'Review sealed bid' : 'Review commitment'}
          </button>
          {!deadline && unit === undefined && <p>Build a qualifying producer to submit.</p>}
        </article>
      })}
    </div>
    {selection && <GameDialog title={selection.name} dismissible={!busy} closing={() => setSelection(undefined)}>
      {selection.kind === 'tender' && <label>Sealed price per unit
        <input type="number" step=".01" min={selection.minimumBid / 100} max={selection.unitCents / 100}
          value={bid} onChange={event => setBid(event.target.value)} />
      </label>}
      {selection.kind === 'tender' && <p>Allowed bid range {money(selection.minimumBid)} to {money(selection.unitCents)} per unit.</p>}
      <p>Bond held {money(bond ?? 0)}. Net payment {money(price * selection.units - Math.ceil(price * selection.units * procurementRules.handlingPercent / 100))} per completed tranche.
        Failure forfeits the remaining bond and reduces reputation by {procurementRules.defaultReputation}. Partial shipments are unpaid until their tranche completes.</p>
      <div className="dialog-actions"><button type="button" className="primary" disabled={!valid || busy} onClick={async () => {
        setBusy(true)
        await run(selection.kind === 'tender'
          ? { kind: 'contract-bid', offerId: selection.id, unitCents: price }
          : { kind: 'contract-accept', offerId: selection.id }, selection.kind === 'tender' ? 'Your bid is sealed.' : 'Contract accepted.')
        setBusy(false)
        setSelection(undefined)
      }}>Confirm {selection.kind === 'tender' ? 'sealed bid' : 'commitment'}</button></div>
    </GameDialog>}
  </div>
}
