import { useEffect, useMemo, useRef, useState } from 'react'
import { resourceIds, resources } from '../domain/economy'
import type { ResourceId } from '../domain/economy'
import type { MarketPublication } from '../domain/economicEvents'
import { marketEpochMs, marketQuote } from '../simulation/market'
import { money } from './economyText'

const sampleMs = 6 * 3_600_000
const date = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', timeZone: 'UTC' })

export function MarketTrend({ publication, seed }: { publication: MarketPublication; seed?: number }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const [resource, setResource] = useState<ResourceId>('steel')
  const end = Math.floor(publication.asOf / marketEpochMs) * marketEpochMs
  const samples = useMemo(() => Array.from({ length: 29 }, (_, index) => {
    const at = end - (28 - index) * sampleMs
    return { at, ...marketQuote(resource, at, seed, publication.events) }
  }), [end, publication.events, resource, seed])
  const min = Math.min(...samples.map(point => point.sell))
  const max = Math.max(...samples.map(point => point.buy))
  const latest = samples.at(-1)!

  useEffect(() => {
    const chart = canvas.current
    const context = chart?.getContext('2d')
    if (!chart || !context) return
    const { width, height } = chart
    const left = 85
    const top = 16
    const bottom = height - 40
    const right = width - 22
    const y = (value: number) => bottom - (bottom - top) * (value - min) / Math.max(max - min, 1)
    context.clearRect(0, 0, width, height)
    context.font = '20px system-ui'
    context.fillStyle = '#cfddd6'
    context.strokeStyle = '#466169'
    context.lineWidth = 1
    for (const value of [min, max]) {
      const height = y(value)
      context.fillText(money(value), 8, height + 5)
      context.beginPath()
      context.moveTo(left, height)
      context.lineTo(right, height)
      context.stroke()
    }
    for (const [metric, color] of [['buy', '#f1ca86'], ['sell', '#96e0b9']] as const) {
      context.beginPath()
      context.strokeStyle = color
      context.lineWidth = 3
      for (const [index, sample] of samples.entries()) {
        const x = left + (right - left) * index / (samples.length - 1)
        if (!index) context.moveTo(x, y(sample[metric]))
        else context.lineTo(x, y(sample[metric]))
      }
      context.stroke()
    }
    const endLabel = date.format(latest.at)
    context.fillText(date.format(samples[0]!.at), left, height - 10)
    context.fillText(endLabel, right - context.measureText(endLabel).width, height - 10)
  }, [latest, max, min, samples])

  return <section className="panel section-content journal-chart">
    <h2>Seven-day price history</h2>
    <div className="journal-chart-filter">
      <label htmlFor="journal-resource">Resource</label>
      <select id="journal-resource" value={resource} onChange={event => setResource(event.target.value as ResourceId)}>
        {resourceIds.map(id => <option value={id} key={id}>{resources[id].name}</option>)}
      </select>
    </div>
    <p><strong className="chart-buy">Latest buy {money(latest.buy)}</strong> ·
      {' '}<strong className="chart-sell">Latest sell {money(latest.sell)}</strong></p>
    <canvas width={640} height={212} ref={canvas} className="ranking-chart" role="img"
      aria-label={`${resources[resource].name} buy and sell price trends. Use the data table for exact quotes.`} />
    <details>
      <summary>Price data</summary>
      <table className="market-table">
        <thead><tr><th scope="col">Time</th><th scope="col">Buy</th><th scope="col">Sell</th></tr></thead>
        <tbody>{[...samples].reverse().map(sample => <tr key={sample.at}>
          <th scope="row"><time dateTime={new Date(sample.at).toISOString()}>{new Date(sample.at).toLocaleString()}</time></th>
          <td>{money(sample.buy)}</td><td>{money(sample.sell)}</td>
        </tr>)}</tbody>
      </table>
    </details>
  </section>
}
