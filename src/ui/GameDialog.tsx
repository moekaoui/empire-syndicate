import { useEffect, useId, useRef } from 'react'
import type { ReactNode, RefObject } from 'react'

export function GameDialog({ title, closing, children, dialogRef, dismissible = true, sheet = false }: {
  title: string
  closing: () => void
  children: ReactNode
  dialogRef?: RefObject<HTMLDialogElement | null>
  dismissible?: boolean
  sheet?: boolean
}) {
  const internalRef = useRef<HTMLDialogElement>(null)
  const dialog = dialogRef ?? internalRef
  const titleId = useId()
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

  return <dialog ref={dialog} className={sheet ? 'game-dialog estate-sheet' : 'game-dialog'} aria-labelledby={titleId} onClick={event => {
    if (!sheet || event.target !== event.currentTarget) return
    const bounds = event.currentTarget.getBoundingClientRect()
    if (event.clientX < bounds.left || event.clientX > bounds.right ||
        event.clientY < bounds.top || event.clientY > bounds.bottom) dismiss()
  }} onCancel={event => {
    event.preventDefault()
    dismiss()
  }}>
    <div className="dialog-heading">
      <h2 id={titleId}>{title}</h2>
      <button type="button" className="outline" aria-label="Close dialog" disabled={!dismissible} onClick={dismiss}>×</button>
    </div>
    {sheet ? <div className="estate-sheet-body">{children}</div> : children}
  </dialog>
}
