import { useEffect, useState } from 'react'

export const preferencesKey = 'empire-syndicate.presentation.v1'
export const defaultPreferences = { sound: false, haptics: false, animations: true, reduceMotion: false, hideGuide: false }

export function parsePreferences(raw: string | null) {
  try {
    const value = JSON.parse(raw ?? 'null') as Partial<typeof defaultPreferences> | null
    return {
      sound: value?.sound === true,
      haptics: value?.haptics === true,
      animations: value?.animations !== false,
      reduceMotion: value?.reduceMotion === true,
      hideGuide: value?.hideGuide === true,
    }
  } catch {
    return { ...defaultPreferences }
  }
}

export function usePlayerPreferences() {
  const [preferences, setPreferences] = useState(() => {
    try {
      return parsePreferences(localStorage.getItem(preferencesKey))
    } catch {
      return { ...defaultPreferences }
    }
  })
  const [systemMotion, setSystemMotion] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches)
  useEffect(() => {
    const media = matchMedia('(prefers-reduced-motion: reduce)')
    const change = (event: MediaQueryListEvent) => setSystemMotion(event.matches)
    media.addEventListener('change', change)
    return () => media.removeEventListener('change', change)
  }, [])
  useEffect(() => {
    try {
      localStorage.setItem(preferencesKey, JSON.stringify(preferences))
    } catch {
      // This device can still use these preferences for the open session.
    }
  }, [preferences])
  return { preferences, setPreferences, systemMotion }
}
