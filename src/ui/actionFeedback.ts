let audio: AudioContext | undefined

export function primeAudio() {
  if (!window.AudioContext) return
  try {
    audio ??= new AudioContext()
    if (audio.state === 'suspended') void audio.resume().catch(() => undefined)
  } catch {
    // Audio output is optional.
  }
}

export function playFeedback(significant: boolean, sound: boolean, haptics: boolean) {
  if (haptics) {
    try {
      navigator.vibrate?.(significant ? [22, 38, 28] : 16)
    } catch {
      // Some environments restrict vibration to supported hardware and active pages.
    }
  }
  if (!sound || audio?.state !== 'running') return
  const context = audio
  const start = context.currentTime
  const notes = significant ? [330, 440, 660] : [420, 560]
  for (const [i, frequency] of notes.entries()) {
    const when = start + i * .067
    const oscillator = context.createOscillator()
    const gain = context.createGain()
    oscillator.type = 'sine'
    oscillator.frequency.value = frequency
    gain.gain.setValueAtTime(.001, when)
    gain.gain.linearRampToValueAtTime(.065, when + .012)
    gain.gain.exponentialRampToValueAtTime(.001, when + .12)
    oscillator.connect(gain).connect(context.destination)
    oscillator.start(when)
    oscillator.stop(when + .13)
  }
}
