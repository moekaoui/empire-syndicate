import type { Building, Economy } from '../domain/economy'
import { salvageValue, totalOperatingCost } from '../domain/economy'
import type { PlotId } from '../domain/empire'
import { createSite, staffingOptions, wageOptions } from '../domain/management'
import type { Staffing, WageRate } from '../domain/management'
import type { Action } from '../simulation/actions'
import { inspectSite, repairCost } from '../simulation/site'
import { tuning } from '../domain/tuning'
import { money, recipeText } from './economyText'

export type Dispatch = (action: Action, success?: string) => Promise<boolean>

export function SiteManagement({ empire, building, plot, now, dispatch }: {
  empire: Economy; building: Building; plot: PlotId; now: number; dispatch: Dispatch
}) {
  const site = empire.management.sites[plot] ?? createSite()
  const { stats } = site
  const { plan, margin, outputValue } = inspectSite(empire, building, site, now)
  const cost = repairCost(building, site)
  const operations = totalOperatingCost(stats)
  const modeledProfit = stats.outputValue - stats.inputValue - operations
  const cycles = margin > 0 ? Math.ceil(salvageValue(building) * 2 / margin) : undefined
  const perUnit = Math.ceil((outputValue - margin) / plan.output)
  return (
    <>
      <details className="management-details">
        <summary>Workforce and equipment</summary>
        <form className="management-form" onSubmit={event => {
          event.preventDefault()
          const form = new FormData(event.currentTarget)
          void dispatch({ kind: 'staff', plot, staffing: Number(form.get('staffing')) as Staffing,
            wageRate: Number(form.get('wages')) as WageRate, autoRepair: form.has('repair') }, 'Site policies saved.')
        }}>
          <label>Staffing<select name="staffing" defaultValue={site.staffing}>
            {staffingOptions.map(value => <option key={value} value={value}>{value}% of standard crew</option>)}
          </select></label>
          <label>Wage rate<select name="wages" defaultValue={site.wageRate}>
            {wageOptions.map(value => <option key={value} value={value}>{value}% of standard pay</option>)}
          </select></label>
          <p>Staffing changes input use and output. Higher pay improves output per unit of input. A {tuning.labor.overtimeCrew}% crew costs {tuning.labor.overtimeWages}% of standard crew wages and wears equipment faster.</p>
          <label className="check-label"><input name="repair" type="checkbox" defaultChecked={site.autoRepair} /> Auto-repair at 55% condition</label>
          <button className="outline" type="submit">Save workforce policy</button>
        </form>
        <p>Equipment condition {Math.floor(site.condition / 10)}%. Output declines below 50%. Work stops below 20%.</p>
        <button className="outline" type="button" disabled={!cost || empire.cashCents < cost}
          onClick={() => void dispatch({ kind: 'repair', plot }, 'Equipment restored to full condition.')}>
          {cost ? `Repair equipment · ${money(cost)}` : 'Equipment fully serviced'}
        </button>
      </details>
      <details className="management-details">
        <summary>Business analytics</summary>
        <dl className="cost-lines">
          <div><dt>Throughput vs level 1</dt><dd>{tuning.upgrades.throughputPercent[building.level - 1]}%</dd></div>
          <div><dt>Rated productivity</dt><dd>{plan.efficiency}%</dd></div>
          <div><dt>Cycles completed</dt><dd>{stats.completed} / {stats.attempted}</dd></div>
          <div><dt>Units produced</dt><dd>{stats.produced}</dd></div>
          <div><dt>Revenue from sold output</dt><dd>{money(stats.sales)}</dd></div>
          <div><dt>Operating and repair costs</dt><dd>{money(operations)}</dd></div>
          <div><dt>Estimated production profit</dt><dd>{money(modeledProfit)}</dd></div>
          <div><dt>Estimated profit margin</dt><dd>{stats.outputValue ? Math.round(modeledProfit / stats.outputValue * 100) + '%' : '—'}</dd></div>
          <div><dt>Break-even sell price per unit</dt><dd>{money(perUnit)}</dd></div>
          <div><dt>Estimated capital payback</dt><dd>{cycles === undefined ? 'Negative margin' : `${cycles} cycles`}</dd></div>
        </dl>
        <p>Production profit uses sale proceeds after estimated freight and deducts inputs and operating costs.
          Sales include identifiable output sold from the shared warehouse.</p>
        <p>Level-one recipe {recipeText(building.business)}.</p>
      </details>
    </>
  )
}
