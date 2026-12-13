import { useEffect, useRef, useState } from 'react'
import { money } from '../ui/economyText'
import { rankingMetrics } from './rankingProtocol'
import type { RankSample } from './rankingProtocol'

const metrics = ['netWorth', 'profit', 'revenue'] as const
type ChartMetric = typeof metrics[number]
const compactMoney = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', notation: 'compact', maximumFractionDigits: 1 })
const date = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeZone: 'UTC' })

export function RankingHistory({ samples }: { samples: RankSample[] }) {
  const [metric, setMetric] = useState<ChartMetric>('netWorth')
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const chart = canvas.current
    const context = chart?.getContext('2d')
    const first = samples[0]
    const last = samples.at(-1)
    if (!chart || !context || !first || !last) return
    const values = samples.map(sample => sample[metric])
    const minimum = Math.min(...values)
    const maximum = Math.max(...values)
    const plot = { left: 124, right: chart.width - 26, top: 28, bottom: chart.height - 36 }
    const valueY = (value: number) => minimum === maximum ? (plot.top + plot.bottom) / 2 :
      plot.bottom - (plot.bottom - plot.top) * (value - minimum) / (maximum - minimum)
    const timeX = (at: number) => first.at === last.at ? (plot.left + plot.right) / 2 :
      plot.left + (plot.right - plot.left) * (at - first.at) / (last.at - first.at)

    context.clearRect(0, 0, chart.width, chart.height)
    context.font = '22px system-ui'
    context.lineWidth = 1.5
    context.strokeStyle = '#345046'
    context.fillStyle = '#b8c8c7'
    for (const value of new Set([maximum, minimum])) {
      const y = valueY(value)
      context.beginPath()
      context.moveTo(plot.left, y)
      context.lineTo(plot.right, y)
      context.stroke()
      context.fillText(compactMoney.format(value / 100), 9, y + 5, plot.left - 16)
    }
    context.fillText(date.format(first.at), plot.left, chart.height - 9)
    if (first.at !== last.at) {
      const label = date.format(last.at)
      context.fillText(label, plot.right - context.measureText(label).width, chart.height - 9)
    }
    context.strokeStyle = '#62dfab'
    context.fillStyle = '#62dfab'
    context.lineWidth = 3
    context.beginPath()
    for (const [i, point] of samples.entries()) {
      const x = timeX(point.at)
      const y = valueY(point[metric])
      if (i === 0) context.moveTo(x, y)
      else context.lineTo(x, y)
    }
    context.stroke()
    context.beginPath()
    context.arc(timeX(last.at), valueY(last[metric]), 5, 0, Math.PI * 2)
    context.fill()
  }, [metric, samples])

  return (
    <section className="panel section-content standings-stack">
      <h2>Your financial history</h2>
      <p>Latest calculated value for each UTC day with a ranking snapshot, up to 90 samples.</p>
      <label>Chart metric <select value={metric} onChange={event => setMetric(event.target.value as ChartMetric)}>
        {metrics.map(id => <option key={id} value={id}>{rankingMetrics[id]}</option>)}
      </select></label>
      {samples.length ? <>
        <p className="chart-latest">{rankingMetrics[metric]} <strong>{money(samples.at(-1)![metric])}</strong></p>
        <canvas className="ranking-chart" width={720} height={220} ref={canvas}
          aria-label={`${rankingMetrics[metric]} history. See the data table below.`} role="img" />
        <details>
          <summary>Chart data</summary>
          <table className="market-table">
            <thead><tr><th scope="col">Date (UTC)</th><th scope="col">{rankingMetrics[metric]}</th></tr></thead>
            <tbody>{[...samples].reverse().map(sample => <tr key={sample.at}>
              <th scope="row"><time dateTime={new Date(sample.at).toISOString()}>{date.format(sample.at)}</time></th>
              <td>{money(sample[metric])}</td>
            </tr>)}</tbody>
          </table>
        </details>
      </> : <p role="status">Your first ranking will start the chart.</p>}
    </section>
  )
}
