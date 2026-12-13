import { businessIds, getBusiness, resourceIds, resources } from '../domain/economy'
import { eventRules } from '../domain/economicEvents'
import type { EconomicEvent, MarketPublication } from '../domain/economicEvents'
import { eventModifiers } from '../simulation/eventCalendar'
import type { ContractOffer } from '../domain/procurement'
import { MarketTrend } from './MarketTrend'

const printDate = (at: number) => new Date(at).toLocaleString()
const signed = (value: number) => `${value > 0 ? '+' : ''}${value}%`

function Story({ event, now }: { event: EconomicEvent; now: number }) {
  const rule = eventRules[event.kind]
  const changes = resourceIds.flatMap(resource => {
    const change = eventModifiers(event, resource).resource
    return change ? [{ resource, change }] : []
  })
  const industries = businessIds.map(getBusiness).filter(site => changes.some(({ resource }) =>
    site.output.resource === resource || Boolean(site.inputs[resource]) || (resource === 'energy' && site.powerHundredths > 0)))
  const status = event.beginsAt > now ? 'ANNOUNCED' : event.endsAt > now ? 'IN EFFECT' : 'ENDED'
  return <article className="journal-story">
    <p className="eyebrow">{status}</p>
    <h3>{rule.headline}</h3>
    <p>{rule.article}</p>
    <dl className="journal-facts">
      <div><dt>From</dt><dd><time dateTime={new Date(event.beginsAt).toISOString()}>{printDate(event.beginsAt)}</time></dd></div>
      <div><dt>Through</dt><dd><time dateTime={new Date(event.endsAt).toISOString()}>{printDate(event.endsAt)}</time></dd></div>
      <div><dt>Expected duration</dt><dd>{(event.endsAt - event.beginsAt) / 3_600_000} hours</dd></div>
    </dl>
    <p className="journal-moves">
      {changes.map(({ resource, change }) => <span key={resource}>{resources[resource].name} up to {signed(change)}</span>)}
      {'freight' in rule && <span>Freight fees {signed(rule.freight)}</span>}
    </p>
    {changes.length > 0 && <p className="journal-industries">Resource prices ease back before the event ends. Announced changes build over the first hour.</p>}
    <p className="journal-industries">{industries.length ? `Affected industries · ${industries.map(site => site.name).join(', ')}` :
      'Affected industries · All sites shipping goods to the NPC marketplace'}</p>
  </article>
}

export function SyndicateJournal({ publication, seed, enable, offers, contracts }: {
  publication: MarketPublication; seed?: number; enable?: () => void; offers?: ContractOffer[]; contracts?: () => void
}) {
  const { asOf, events } = publication
  const active = events.filter(event => event.beginsAt <= asOf && asOf < event.endsAt)
  const announced = events.filter(event => asOf < event.beginsAt)
  const archive = events.filter(event => event.endsAt <= asOf).reverse()
  return <div className="journal-grid">
    <section className="panel section-content journal-edition">
      <div className="journal-masthead"><p className="eyebrow">INDUSTRY &amp; COMMERCE</p>
        <p>Edition <time dateTime={new Date(asOf).toISOString()}>{printDate(asOf)}</time></p></div>
      <section className="journal-stories" aria-labelledby="journal-current">
        <h2 id="journal-current">Current events</h2>
        {active.length ? active.map(event => <Story key={event.beginsAt} event={event} now={asOf} />) :
          <p>{publication.enabled ? 'No special modifiers are in effect. Regular NPC quotes still fluctuate and stock remains available.' :
            'This estate uses baseline prices. The chart still shows regular NPC market quotes.'}</p>}
        {!publication.enabled && enable && <button className="outline" type="button" onClick={enable}>Enable living economy</button>}
      </section>
      <section className="journal-stories" aria-labelledby="journal-announced">
        <h2 id="journal-announced">Upcoming announcements</h2>
        {announced.length ? announced.map(event => <Story key={event.beginsAt} event={event} now={asOf} />) :
          <p>No upcoming events have been announced.</p>}
      </section>
      {offers && offers.length > 0 && <section className="journal-stories">
        <h2>Procurement notices</h2>
        {offers.filter(offer => offer.closesAt > asOf).map(offer => <p key={offer.id}>
          <strong>{offer.name}</strong> · {offer.units} {resources[offer.resource].name.toLowerCase()} per delivery
          {offer.event && ` · Demand linked to ${offer.event}`}
        </p>)}
        <button className="outline" type="button" onClick={contracts}>Open procurement desk</button>
      </section>}
      <details className="journal-stories">
        <summary>Economic news archive · {archive.length} editions</summary>
        {archive.length ? archive.map(event => <Story key={event.beginsAt} event={event} now={asOf} />) :
          <p>No event stories have been published in the current archive window.</p>}
      </details>
    </section>
    <MarketTrend publication={publication} seed={seed} />
  </div>
}
