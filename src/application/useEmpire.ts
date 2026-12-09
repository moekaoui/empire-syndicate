import { useState } from 'react'
import { normalizeEmpireName } from '../domain/empire'
import type { Empire, PlotId } from '../domain/empire'
import { loadSave, writeSave } from '../persistence/localSave'

// Access localStorage inside each operation so disabled storage is handled too.
const browserStorage = {
  getItem: (key: string) => window.localStorage.getItem(key),
  setItem: (key: string, value: string) => window.localStorage.setItem(key, value),
}

export function useEmpire() {
  const [{ empire, status }, setSession] = useState(() => loadSave(browserStorage))

  function update(nextEmpire: Empire) {
    const preserved = status === 'corrupt' || status === 'unsupported'
    const nextStatus = preserved ? status : writeSave(browserStorage, nextEmpire) ? 'saved' : 'unavailable'
    setSession({ empire: nextEmpire, status: nextStatus })
  }

  function rename(value: string) {
    const name = normalizeEmpireName(value)
    if (name === null) return false
    update({ ...empire, name })
    return true
  }

  function selectPlot(selectedPlotId: PlotId) {
    if (empire.selectedPlotId !== selectedPlotId) update({ ...empire, selectedPlotId })
  }

  return { empire, status, rename, selectPlot }
}
