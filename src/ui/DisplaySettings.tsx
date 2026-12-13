import type { ReactNode } from 'react'
import { primeAudio, playFeedback } from './actionFeedback'
import { GameDialog } from './GameDialog'
import type { defaultPreferences } from './playerPreferences'

type Preferences = typeof defaultPreferences
const choices = [
  { key: 'sound', name: 'Sound effects', note: 'Play a short tone after confirmed actions.' },
  { key: 'haptics', name: 'Haptic feedback', note: 'Vibrate on supported devices.' },
  { key: 'animations', name: 'Map animations', note: 'Show production activity and construction effects.' },
  { key: 'reduceMotion', name: 'Reduce motion', note: 'Limit motion in the map and interface.' },
] as const

export function DisplaySettings({ state, set, systemMotion, close, feedback }: {
  state: Preferences; set: (value: Preferences) => void; systemMotion: boolean; close: () => void; feedback?: ReactNode
}) {
  return <GameDialog title="Game settings" closing={close}>
    <div className="display-settings">
      {choices.map(({ key, name, note }) => (
        <label className="setting-row" key={key}>
          <span><strong>{name}</strong><small>{note}
            {key === 'reduceMotion' && systemMotion && ' Your device already requests reduced motion.'}</small></span>
          <input type="checkbox" checked={state[key]} onChange={event => {
            const checked = event.target.checked
            set({ ...state, [key]: checked })
            if (key === 'sound' && checked) primeAudio()
            if (key === 'haptics' && checked) playFeedback(false, false, true)
          }} />
        </label>
      ))}
      {state.hideGuide && <button className="outline" type="button" onClick={() => set({ ...state, hideGuide: false })}>
        Show field guide
      </button>}
      <details><summary>Install Empire Syndicate</summary>
        <p>Use Install app in your browser menu. On iPhone or iPad, open the Safari Share menu and choose Add to Home Screen.</p>
      </details>
      {feedback}
    </div>
  </GameDialog>
}
