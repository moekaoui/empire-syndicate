import { useEffect, useState } from 'react'

interface Message { text: string; error: boolean }

export function GameToast({ message }: { message?: Message }) {
  const [dismissed, setDismissed] = useState<Message>()
  useEffect(() => {
    if (!message || message.error) return
    const clock = window.setTimeout(() => setDismissed(message), 4600)
    return () => window.clearTimeout(clock)
  }, [message])
  if (!message || dismissed === message) return null
  return <div className={`game-toast${message.error ? ' toast-error' : ''}`}>
    <span className="toast-icon" aria-hidden="true">{message.error ? '!' : '✓'}</span>
    <p role={message.error ? 'alert' : 'status'}>{message.text}</p>
    <button type="button" aria-label="Dismiss notification" onClick={() => setDismissed(message)}>×</button>
  </div>
}
