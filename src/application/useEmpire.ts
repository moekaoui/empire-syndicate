import { useCallback, useEffect, useState } from 'react'
import { saveKey } from '../persistence/localSave'
import type { Action } from '../simulation/actions'
import { createLocalSession } from './localSession'

// Resolve localStorage per operation so blocked storage fails inside the adapter.
const browserStorage = {
  getItem: (key: string) => window.localStorage.getItem(key),
  setItem: (key: string, value: string) => window.localStorage.setItem(key, value),
}

function withSaveLock<T>(run: () => T): Promise<T> {
  if (navigator.locks) return navigator.locks.request(saveKey, () => run())
  return Promise.resolve().then(run)
}

export function useEmpire() {
  const [session] = useState(() => createLocalSession(browserStorage, Date.now()))
  const [snapshot, setSnapshot] = useState(session.initial)
  const [feedback, setFeedback] = useState<{ text: string; error: boolean }>()
  const [offline, setOffline] = useState<ReturnType<typeof session.run>['offline']>()

  const run = useCallback((action?: Action) => withSaveLock(() => {
    const result = session.run(Date.now(), action)
    setSnapshot(result)
    if (result.offline) setOffline(result.offline)
    return result.error
  }).catch(() => 'The local save lock is unavailable. Try again.'), [session])

  useEffect(() => {
    function refresh() {
      if (document.visibilityState === 'visible') void run()
    }
    function sync(event: StorageEvent) {
      if (event.key === saveKey) refresh()
    }
    refresh()
    const interval = window.setInterval(refresh, 1000)
    document.addEventListener('visibilitychange', refresh)
    window.addEventListener('storage', sync)
    return () => {
      window.clearInterval(interval)
      document.removeEventListener('visibilitychange', refresh)
      window.removeEventListener('storage', sync)
    }
  }, [run])

  const dispatch = useCallback(async (action: Action, success?: string) => {
    const error = await run(action)
    setFeedback(error ? { text: error, error: true } : success ? { text: success, error: false } : undefined)
    return !error
  }, [run])

  return { ...snapshot, dispatch, feedback, offline, dismissOffline: () => setOffline(undefined) }
}
