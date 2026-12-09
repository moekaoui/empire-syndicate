import { useEffect, useRef, useState } from 'react'
import { Application } from 'pixi.js'
import type { Buildings } from '../domain/economy'
import type { PlotId } from '../domain/empire'
import { createTerrain } from './terrain'

interface Props {
  selected: PlotId
  buildings: Buildings
  extraPlots: number
  onSelect: (id: PlotId) => void
}

export function EmpireMap({ selected, buildings, extraPlots, onSelect }: Props) {
  const host = useRef<HTMLDivElement>(null)
  const scene = useRef<ReturnType<typeof createTerrain> | null>(null)
  const renderer = useRef<Application | null>(null)
  const latest = useRef({ selected, buildings, extraPlots, onSelect })
  const [status, setStatus] = useState<'loading' | 'ready' | 'failed'>('loading')
  const [view, setView] = useState({ x: 0, y: 0, zoom: 1 })
  const gesture = useRef<{ id: number; x: number; y: number; viewX: number; viewY: number; moved: boolean } | null>(null)
  const viewport = useRef({ width: 0, height: 0 })

  useEffect(() => {
    latest.current = { selected, buildings, extraPlots, onSelect }
    scene.current?.update(selected, buildings, extraPlots)
    renderer.current?.render()
  }, [selected, buildings, extraPlots, onSelect])

  useEffect(() => {
    const element = host.current
    if (!element) return
    const app = new Application()
    let initialized = false
    let closed = false
    let observer: ResizeObserver | undefined

    async function mount(element: HTMLDivElement) {
      try {
        await app.init({ preference: 'webgl', background: 0x18282b, antialias: true,
          autoDensity: true, resolution: Math.min(window.devicePixelRatio, 2), autoStart: false })
        initialized = true
        if (closed) {
          app.destroy(true, { children: true })
          return
        }
        const terrain = createTerrain()
        scene.current = terrain
        terrain.update(latest.current.selected, latest.current.buildings, latest.current.extraPlots)
        app.stage.addChild(terrain.world)
        app.canvas.setAttribute('aria-hidden', 'true')
        element.appendChild(app.canvas)
        renderer.current = app
        const resize = () => {
          const { clientWidth: width, clientHeight: height } = element
          if (width === 0 || height === 0) return
          viewport.current = { width, height }
          app.renderer.resize(width, height)
          // Give camera changes and resizes the same layout calculation.
          setView(current => ({ ...current }))
        }
        observer = new ResizeObserver(resize)
        observer.observe(element)
        resize()
        setStatus('ready')
      } catch {
        if (!closed) setStatus('failed')
      }
    }

    void mount(element)
    return () => {
      closed = true
      observer?.disconnect()
      scene.current = null
      renderer.current = null
      if (initialized) app.destroy(true, { children: true })
    }
  }, [])

  useEffect(() => {
    const world = scene.current?.world
    if (!world) return
    const { width, height } = viewport.current
    const scale = Math.max(.66, width / 880) * view.zoom
    world.scale.set(scale)
    world.position.set(width / 2 + view.x, height / 2 - 58 * scale + view.y)
    renderer.current?.render()
  }, [status, view])

  function zoom(delta: number) {
    setView(current => ({ ...current, zoom: Math.max(.75, Math.min(2, current.zoom + delta)) }))
  }

  return (
    <div className="map">
      <div className="map-surface" ref={host}
        onPointerDown={event => {
          if (status !== 'ready' || gesture.current || event.button !== 0) return
          gesture.current = { id: event.pointerId, x: event.clientX, y: event.clientY,
            viewX: view.x, viewY: view.y, moved: false }
          event.currentTarget.setPointerCapture(event.pointerId)
        }}
        onPointerMove={event => {
          const start = gesture.current
          if (!start || event.pointerId !== start.id) return
          const dx = event.clientX - start.x
          const dy = event.clientY - start.y
          if (Math.hypot(dx, dy) > 5) start.moved = true
          if (start.moved) setView(current => ({
            ...current,
            x: Math.max(-400, Math.min(400, start.viewX + dx)),
            y: Math.max(-300, Math.min(300, start.viewY + dy)),
          }))
        }}
        onPointerUp={event => {
          const start = gesture.current
          if (!start || start.id !== event.pointerId) return
          gesture.current = null
          const terrain = scene.current
          if (start.moved || !terrain) return
          const bounds = event.currentTarget.getBoundingClientRect()
          const point = terrain.world.toLocal({ x: event.clientX - bounds.left, y: event.clientY - bounds.top })
          const plotId = terrain.pick(point.x, point.y)
          if (plotId) latest.current.onSelect(plotId)
        }}
        onLostPointerCapture={event => {
          if (gesture.current?.id === event.pointerId) gesture.current = null
        }}
      />
      {status === 'loading' && <p className="map-message" role="status">Loading territory map…</p>}
      {status === 'failed' && <p className="map-message" role="status">Map unavailable. You can still select a plot below.</p>}
      {status === 'ready' && <>
        <span className="map-region">NORTH INDUSTRIAL DISTRICT</span>
        <div className="map-controls" aria-label="Map controls">
          <button type="button" aria-label="Zoom in" disabled={view.zoom >= 2} onClick={() => zoom(.25)}>+</button>
          <button type="button" aria-label="Zoom out" disabled={view.zoom <= .75} onClick={() => zoom(-.25)}>−</button>
          <button type="button" aria-label="Reset map view" onClick={() => setView({ x: 0, y: 0, zoom: 1 })}>⌖</button>
        </div>
      </>}
    </div>
  )
}
