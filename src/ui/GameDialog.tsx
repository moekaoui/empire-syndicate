import { useEffect, useRef } from 'react'
import type { ReactNode, RefObject } from 'react'

export function GameDialog({ title, closing, children, dialogRef, dismissible = true }: {
  title: string
  closing: () => void
  children: ReactNode
  dialogRef?: RefObject<HTMLDialogElement | null>
  dismissible?: boolean
}) {
  const internalRef = useRef<HTMLDialogElement>(null)
  const dialog = dialogRef ?? internalRef
  useEffect(() => {
    const element = dialog.current
    element?.showModal()
    return () => element?.close()
  }, [dialog])

  function dismiss() {
    if (!dismissible) return
    dialog.current?.close()
    closing()
  }

  return <dialog ref={dialog} className="game-dialog" aria-labelledby="game-dialog-title" onCancel={event => {
    event.preventDefault()
    dismiss()
  }}>
    <div className="dialog-heading">
      <h2 id="game-dialog-title">{title}</h2>
      <button type="button" className="outline" aria-label="Close dialog" disabled={!dismissible} onClick={dismiss}>×</button>
    </div>
    {children}
  </dialog>
}
