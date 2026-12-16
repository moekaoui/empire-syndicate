import { useEffect, useRef, useState } from 'react'
import { Application } from 'pixi.js'
import type { Buildings } from '../domain/economy'
import type { PlotId } from '../domain/empire'
import { createTerrain } from './terrain'
import type { MapCelebration } from './terrain'
import type { SiteSignals } from './siteSignals'

interface Props {
  selected: PlotId
  buildings: Buildings
  extraPlots: number
  signals: SiteSignals
  active: boolean
  animate: boolean
  celebration?: MapCelebration
  onSelect: (id: PlotId) => void
}

export function EmpireMap({ selected, buildings, extraPlots, signals, active, animate, celebration, onSelect }: Props) {
  const host = useRef<HTMLDivElement>(null)
  const scene = useRef<ReturnType<typeof createTerrain> | null>(null)
  const renderer = useRef<Application | null>(null)
  const latest = useRef({ selected, buildings, extraPlots, signals, onSelect })
  const [status, setStatus] = useState<'loading' | 'ready' | 'failed'>('loading')
  const [view, setView] = useState({ x: 0, y: 0, zoom: 1 })
  const gesture = useRef<{ id: number; x: number; y: number; lastX: number; lastY: number; viewX: number; viewY: number; moved: boolean } | null>(null)
  const second = useRef<{ id: number; x: number; y: number; distance: number; zoom: number } | null>(null)
  const scheduled = useRef(0)
  const viewport = useRef({ width: 0, height: 0 })

  useEffect(() => {
    latest.current = { selected, buildings, extraPlots, signals, onSelect }
    if (active && scene.current?.update(selected, buildings, extraPlots, signals)) renderer.current?.render()
  }, [selected, buildings, extraPlots, signals, onSelect, active])

  useEffect(() => {
    const element = host.current
    if (!element) return
    const app = new Application()
    let initialized = false
    let closed = false
    let observer: ResizeObserver | undefined

    async function mount(element: HTMLDivElement) {
      try {
        await app.init({ preference: 'webgl', background: 0x293e43, antialias: true,
          autoDensity: true, resolution: Math.min(window.devicePixelRatio, 1.5), autoStart: false })
        initialized = true
        if (closed) {
          app.destroy(true, { children: true })
          return
        }
        const terrain = createTerrain()
        scene.current = terrain
        terrain.update(latest.current.selected, latest.current.buildings, latest.current.extraPlots, latest.current.signals)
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
      if (scheduled.current) window.cancelAnimationFrame(scheduled.current)
      if (initialized) app.destroy(true, { children: true })
    }
  }, [])

  useEffect(() => {
    const world = scene.current?.world
    if (!world) return
    const { width, height } = viewport.current
    const scale = Math.max(.62, Math.min(width / 760, height / 475, 1.65)) * view.zoom
    world.scale.set(scale)
    world.position.set(width / 2 + view.x, height / 2 - 58 * scale + view.y)
    renderer.current?.render()
  }, [status, view])

  useEffect(() => {
    if (!active || status !== 'ready' || !celebration || !animate) return
    scene.current?.showCelebration(celebration)
  }, [status, celebration, animate, active])

  const productionVisible = Object.values(signals).some(signal => signal.mode === 'active')
  useEffect(() => {
    const terrain = scene.current
    const app = renderer.current
    const element = host.current
    if (!terrain || !app || !element) return
    if (!active) return
    if (status !== 'ready' || !animate || (!productionVisible && !celebration)) {
      terrain.animate(0, false)
      app.render()
      return
    }
    let inView = false
    const stopWatch = new IntersectionObserver(([record]) => { inView = Boolean(record?.isIntersecting) })
    stopWatch.observe(element)
    const interval = window.setInterval(() => {
      if (!inView || document.visibilityState !== 'visible') return
      terrain.animate(performance.now(), true)
      app.render()
    }, 83)
    return () => {
      window.clearInterval(interval)
      stopWatch.disconnect()
    }
  }, [active, productionVisible, animate, celebration, status])

  function pan(x: number, y: number, zoom?: number) {
    if (scheduled.current) window.cancelAnimationFrame(scheduled.current)
    scheduled.current = window.requestAnimationFrame(() => {
      scheduled.current = 0
      setView(current => ({
        ...current, x: Math.max(-400, Math.min(400, x)), y: Math.max(-300, Math.min(300, y)),
        zoom: zoom === undefined ? current.zoom : Math.max(.75, Math.min(2, zoom)),
      }))
    })
  }

  function zoom(delta: number) {
    setView(current => ({ ...current, zoom: Math.max(.75, Math.min(2, current.zoom + delta)) }))
  }

  return (
    <div className="map" data-camera-x={view.x} data-camera-y={view.y} data-camera-zoom={view.zoom}>
      <div className="map-surface" ref={host}
        onPointerDown={event => {
          if (status !== 'ready' || event.button !== 0) return
          const first = gesture.current
          if (first) {
            if (event.pointerType === 'touch' && !second.current) {
              first.moved = true
              first.x = first.lastX
              first.y = first.lastY
              second.current = {
                id: event.pointerId, x: event.clientX, y: event.clientY, zoom: view.zoom,
                distance: Math.max(5, Math.hypot(event.clientX - first.x, event.clientY - first.y)),
              }
              event.currentTarget.setPointerCapture(event.pointerId)
            }
            return
          }
          gesture.current = { id: event.pointerId, x: event.clientX, y: event.clientY, lastX: event.clientX, lastY: event.clientY,
            viewX: view.x, viewY: view.y, moved: false }
          event.currentTarget.setPointerCapture(event.pointerId)
        }}
        onPointerMove={event => {
          const start = gesture.current
          const pinch = second.current
          if (!start) return
          if (pinch) {
            if (event.pointerId === start.id) {
              start.x = event.clientX
              start.y = event.clientY
            } else if (event.pointerId === pinch.id) {
              pinch.x = event.clientX
              pinch.y = event.clientY
            } else return
            pan(view.x, view.y, pinch.zoom * Math.hypot(start.x - pinch.x, start.y - pinch.y) / pinch.distance)
            return
          }
          if (event.pointerId !== start.id) return
          start.lastX = event.clientX
          start.lastY = event.clientY
          const dx = event.clientX - start.x
          const dy = event.clientY - start.y
          if (Math.hypot(dx, dy) > 5) start.moved = true
          if (start.moved) pan(start.viewX + dx, start.viewY + dy)
        }}
        onPointerUp={event => {
          const start = gesture.current
          if (second.current && (start?.id === event.pointerId || second.current.id === event.pointerId)) {
            second.current = null
            gesture.current = null
            return
          }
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
          if (gesture.current?.id === event.pointerId || second.current?.id === event.pointerId) {
            gesture.current = null
            second.current = null
          }
        }}
      />
      {status === 'loading' && <p className="map-message" role="status">Loading territory map…</p>}
      {status === 'failed' && <p className="map-message" role="status">Map unavailable. Use Plots to select and manage your sites.</p>}
      {status === 'ready' && <>
        <div className="map-controls" aria-label="Map controls">
          <button type="button" aria-label="Zoom in" disabled={view.zoom >= 2} onClick={() => zoom(.25)}>+</button>
          <button type="button" aria-label="Zoom out" disabled={view.zoom <= .75} onClick={() => zoom(-.25)}>−</button>
          <button type="button" aria-label="Reset map view" onClick={() => setView({ x: 0, y: 0, zoom: 1 })}>⌖</button>
        </div>
      </>}
    </div>
  )
}
