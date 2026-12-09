import { lazy, Suspense, useState } from 'react'
import { useEmpire } from '../application/useEmpire'
import { maxEmpireNameLength, plots } from '../domain/empire'
import type { SaveStatus } from '../persistence/localSave'

const EmpireMap = lazy(async () => {
  const { EmpireMap } = await import('../map/EmpireMap')
  return { default: EmpireMap }
})

const sections = [
  { name: 'Empire', icon: '▦' },
  { name: 'Market', icon: '⇄' },
  { name: 'Build', icon: '◇' },
  { name: 'Finance', icon: '≋' },
  { name: 'Ranks', icon: '♜' },
] as const

type Section = (typeof sections)[number]['name']

const money = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 2 })

const saveLabels: Record<SaveStatus, string> = {
  new: 'New local empire',
  saved: 'Saved on this device',
  corrupt: 'Unreadable save preserved. Changes are temporary.',
  unsupported: 'Unsupported save version preserved. Changes are temporary.',
  unavailable: 'Storage unavailable. Changes may be lost on reload.',
}

export function App() {
  const { empire, status, rename, selectPlot } = useEmpire()
  const [section, setSection] = useState<Section>('Empire')
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState('')
  const [nameError, setNameError] = useState(false)
  const selected = plots.find(plot => plot.id === empire.selectedPlotId)
  const balance = money.format(empire.cashCents / 100)

  return (
    <>
      <header className="topbar">
        <div className="brand"><span className="brand-icon" aria-hidden="true">▥</span> Empire <strong>Syndicate</strong></div>
        <span className="local"><span aria-hidden="true" /> Local game</span>
      </header>

      <nav className="navigation" aria-label="Game sections">
        {sections.map(item => (
          <button key={item.name} type="button" aria-current={section === item.name ? 'page' : undefined}
            onClick={() => setSection(item.name)}>
            <span aria-hidden="true">{item.icon}</span>{item.name}
          </button>
        ))}
      </nav>

      <main>
        <div className="page-heading">
          <div>
            <p className="eyebrow">OPERATIONS / {section.toUpperCase()}</p>
            <h1>{section === 'Empire' ? empire.name : section}</h1>
          </div>
          {section === 'Empire' && !editing && <button className="outline" type="button" onClick={() => {
            setDraft(empire.name)
            setNameError(false)
            setEditing(true)
          }}>Rename empire</button>}
        </div>
        {section === 'Empire' && editing && (
          <form className="rename" onSubmit={event => {
            event.preventDefault()
            const valid = rename(draft)
            setNameError(!valid)
            if (valid) setEditing(false)
          }}>
            <label htmlFor="empire-name">Empire name</label>
            <div className="rename-row">
              <input id="empire-name" value={draft} onChange={event => setDraft(event.target.value)}
                maxLength={maxEmpireNameLength} required aria-invalid={nameError} />
              <button className="primary" type="submit">Save</button>
              <button className="outline" type="button" onClick={() => setEditing(false)}>Cancel</button>
            </div>
            {nameError && <p role="alert">Enter a name with at least one non-space character.</p>}
          </form>
        )}

        {section === 'Empire' && <>
          <dl className="stats">
            <div><dt>Cash balance</dt><dd>{balance}</dd></div>
            <div><dt>Territory</dt><dd>{plots.length} <small>plots</small></dd></div>
          </dl>

          <div className="dashboard">
            <section className="panel map-panel" aria-labelledby="territory-title">
              <div className="panel-head">
                <h2 id="territory-title">Territory map</h2>
                <span>Drag to pan</span>
              </div>
              <Suspense fallback={<div className="map"><p className="map-message" role="status">Loading territory map…</p></div>}>
                <EmpireMap selected={empire.selectedPlotId} onSelect={selectPlot} />
              </Suspense>
              <div className="map-footer"><span className="legend-key" /> Selected plot</div>
            </section>
            <section className="panel plots-panel" aria-labelledby="plots-title">
              <div className="panel-head"><h2 id="plots-title">Your plots</h2><span>{plots.length} total</span></div>
              <ul className="plot-list">
                {plots.map((plot, index) => (
                  <li key={plot.id}>
                    <button type="button" aria-pressed={plot.id === empire.selectedPlotId}
                      onClick={() => selectPlot(plot.id)}>
                      <span className="plot-number">{String(index + 1).padStart(2, '0')}</span>
                      {plot.name}
                      <span className="plot-arrow" aria-hidden="true">›</span>
                    </button>
                  </li>
                ))}
              </ul>
              <div className="plot-detail" aria-live="polite">
                <span className="eyebrow">SELECTED PLOT</span>
                <strong>{selected?.name}</strong>
                <span>Vacant land</span>
              </div>
            </section>
          </div>
        </>}
        {section === 'Finance' && (
          <section className="panel section-content">
            <h2>Local balance</h2>
            <p className="balance">{balance}</p>
            <p>Loans and the transaction ledger are planned for the management milestone.</p>
          </section>
        )}
        {section === 'Market' && (
          <section className="panel section-content">
            <h2>NPC market</h2>
            <p>Resource trading opens in the playable economy milestone.</p>
          </section>
        )}
        {section === 'Build' && (
          <section className="panel section-content">
            <h2>Construction</h2>
            <p>Selected site <strong>{selected?.name}</strong></p>
            <p>Construction opens in the playable economy milestone.</p>
            <button className="outline" type="button" onClick={() => setSection('Empire')}>Choose a plot</button>
          </section>
        )}
        {section === 'Ranks' && (
          <section className="panel section-content">
            <h2>World rankings</h2>
            <p>Rankings will be available in private multiplayer worlds.</p>
          </section>
        )}
        <footer role="status" className={status === 'saved' ? 'save-status saved' : 'save-status'}>
          <span aria-hidden="true">●</span> {saveLabels[status]}
        </footer>
      </main>
    </>
  )
}
