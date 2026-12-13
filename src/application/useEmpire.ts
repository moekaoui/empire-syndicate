import { useCallback, useEffect, useState } from 'react'
import { marketEventsConfig } from '../domain/economicEvents'
import { saveKey } from '../persistence/localSave'
import type { Action } from '../simulation/actions'
import { createLocalSession } from './localSession'
import { createBrowserSave } from './browserSave'

export function useEmpire() {
  const [{ session, commit }] = useState(() => {
    const now = Date.now()
    const seed = crypto.getRandomValues(new Uint32Array(1))[0]!
    const browser = createBrowserSave()
    return { session: createLocalSession(browser.storage, now, { seed, startsAt: now + marketEventsConfig.openingGraceMs }), commit: browser.commit }
  })
  const [snapshot, setSnapshot] = useState(session.initial)
  const [feedback, setFeedback] = useState<{ text: string; error: boolean }>()
  const [offline, setOffline] = useState<ReturnType<typeof session.run>['offline']>()

  const run = useCallback(async (action?: Action, visit = false, enableMarket = false) => {
    try {
      const result = await commit(() => session.run(Date.now(), action, visit, enableMarket))
      setSnapshot(result)
      if (result.offline) setOffline(result.offline)
      return result.error
    } catch {
      return 'The local save transaction is unavailable. Try again.'
    }
  }, [commit, session])

  useEffect(() => {
    function refresh() {
      if (document.visibilityState === 'visible') void run()
    }
    function visit() {
      if (document.visibilityState === 'visible') void run(undefined, true)
    }
    function sync(event: StorageEvent) {
      if (event.key === saveKey) refresh()
    }
    visit()
    const interval = window.setInterval(refresh, 1000)
    document.addEventListener('visibilitychange', visit)
    window.addEventListener('storage', sync)
    return () => {
      window.clearInterval(interval)
      document.removeEventListener('visibilitychange', visit)
      window.removeEventListener('storage', sync)
    }
  }, [run])

  const dispatch = useCallback(async (action: Action, success?: string) => {
    const error = await run(action)
    setFeedback(error ? { text: error, error: true } : success ? { text: success, error: false } : undefined)
    return !error
  }, [run])

  return { ...snapshot, dispatch, feedback, offline, enableMarket: () => void run(undefined, false, true), dismissOffline: () => setOffline(undefined) }
}
