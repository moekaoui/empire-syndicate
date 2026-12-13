import { useEffect, useRef } from 'react'
import type { Building } from '../domain/economy'
import { drawBuilding } from './buildingArt'
import type { ArtworkFill, ArtworkStroke, ArtworkSurface } from './buildingArt'

function cssColor(value: number) {
  return `#${value.toString(16).padStart(6, '0')}`
}

// The small static blueprint uses the map's shapes on Canvas 2D.
class BlueprintSurface implements ArtworkSurface {
  private fresh = true

  constructor(private readonly context: CanvasRenderingContext2D) {}

  poly(points: number[]) {
    this.context.beginPath()
    for (let i = 0; i < points.length; i += 2) this.context.lineTo(points[i]!, points[i + 1]!)
    this.context.closePath()
    return this
  }

  rect(x: number, y: number, width: number, height: number) {
    this.context.beginPath()
    this.context.rect(x, y, width, height)
    return this
  }

  ellipse(x: number, y: number, width: number, height: number) {
    this.context.beginPath()
    this.context.ellipse(x, y, width, height, 0, 0, Math.PI * 2)
    return this
  }

  circle(x: number, y: number, radius: number) {
    return this.ellipse(x, y, radius, radius)
  }

  moveTo(x: number, y: number) {
    if (this.fresh) this.context.beginPath()
    this.fresh = false
    this.context.moveTo(x, y)
    return this
  }

  lineTo(x: number, y: number) {
    this.context.lineTo(x, y)
    return this
  }

  fill(paint: ArtworkFill) {
    this.context.fillStyle = cssColor(typeof paint === 'number' ? paint : paint.color)
    this.context.globalAlpha = typeof paint === 'number' ? 1 : paint.alpha ?? 1
    this.context.fill()
    this.fresh = true
    return this
  }

  stroke(paint: ArtworkStroke) {
    this.context.strokeStyle = cssColor(paint.color)
    this.context.globalAlpha = paint.alpha ?? 1
    this.context.lineWidth = paint.width
    this.context.lineCap = paint.cap ?? 'butt'
    this.context.lineJoin = paint.join ?? 'miter'
    this.context.stroke()
    this.fresh = true
    return this
  }
}

export default function BuildingPreview({ business, level }: Pick<Building, 'business' | 'level'>) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const canvas = ref.current
    const context = canvas?.getContext('2d')
    if (!canvas || !context) return
    context.clearRect(0, 0, canvas.width, canvas.height)
    context.save()
    context.translate(158, 105)
    context.scale(1.8, 1.8)
    drawBuilding(new BlueprintSurface(context), 0, 0, { business, level })
    context.restore()
  }, [business, level])

  return <div className="blueprint-model" aria-hidden="true">
    <canvas ref={ref} width={315} height={158} />
  </div>
}
