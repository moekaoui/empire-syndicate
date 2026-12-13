import { Container, Graphics, Text } from 'pixi.js'
import { plots, starterPlots } from '../domain/empire'
import type { PlotId } from '../domain/empire'
import type { Buildings } from '../domain/economy'
import { drawBuilding, prism } from './buildingArt'
import type { SiteSignal, SiteSignals } from './siteSignals'

const tileWidth = 112
const tileHeight = 58
const point = (column: number, row: number) =>
  [(column - row) * tileWidth / 2, (column + row) * tileHeight / 2] as const

const signalColors: Record<SiteSignal, number> = {
  active: 0x9de8bd, paused: 0xc2cbd4, maintenance: 0xefd095, shortage: 0xf4aa83,
}

function diamond(g: Graphics, x: number, y: number, inset = 0) {
  const w = tileWidth / 2 - inset
  const h = tileHeight / 2 - inset / 2
  return g.poly([x, y - h, x + w, y, x, y + h, x - w, y])
}

function tree(g: Graphics, x: number, y: number, size: number, warm: boolean) {
  g.ellipse(x + 4, y + 3, size * .68, size * .27).fill({ color: 0x111f20, alpha: .65 })
  g.rect(x - 1, y - size * .7, 2, size * .75).fill(0x7c6750)
  const canopy = warm ? [0x65794b, 0x8e9258] : [0x315849, 0x4f785d]
  for (let layer = 0; layer < 3; layer++) {
    const base = y - size * (.1 + layer * .37)
    const width = size * (.65 - layer * .11)
    g.poly([x, base - size, x + width, base - 3, x, base + 1, x - width, base - 2]).fill(canopy[0]!)
    g.poly([x, base - size, x, base + 1, x - width, base - 2]).fill(canopy[1]!)
  }
}

function route(g: Graphics, column: number, row: number, x: number, y: number) {
  for (const slope of (row === 3 && column === -1 ? [-1, 1] : [row === 3 ? 1 : -1])) {
    const extent = 28
    g.moveTo(x - extent, y - slope * extent / 2).lineTo(x + extent, y + slope * extent / 2)
      .stroke({ color: 0x79806b, width: 19 })
    g.moveTo(x - extent, y - slope * extent / 2).lineTo(x + extent, y + slope * extent / 2)
      .stroke({ color: 0x424e4d, width: 15 })
    for (const start of [-14, 10]) g.moveTo(x + start, y + slope * start / 2)
      .lineTo(x + start + 8, y + slope * (start + 8) / 2).stroke({ color: 0xcfb776, width: 1.2, alpha: .85 })
  }
}

function industrySignal(g: Graphics, x: number, y: number, mode: SiteSignal) {
  const color = signalColors[mode]
  g.circle(x, y, 7).fill(0x17262b).stroke({ color, width: 1.2 })
  if (mode === 'active') g.poly([x - 2, y - 3, x + 3, y, x - 2, y + 3]).fill(color)
  if (mode === 'paused') {
    g.rect(x - 2.4, y - 2.8, 1.5, 5.6).fill(color)
    g.rect(x + .8, y - 2.8, 1.5, 5.6).fill(color)
  }
  if (mode === 'maintenance') g.poly([x, y - 3.5, x + 3.5, y, x, y + 3.5, x - 3.5, y]).fill(color)
  if (mode === 'shortage') {
    g.rect(x - .7, y - 3.5, 1.4, 4.1).fill(color)
    g.circle(x, y + 2.6, .9).fill(color)
  }
}

export type MapCelebration = { plot: PlotId; kind: 'construct' | 'upgrade'; sequence: number }

export function createTerrain() {
  const world = new Container()
  const landscape = new Container()
  const land = new Graphics()
  const roads = new Graphics()
  const details = new Graphics()
  const markers = new Container()
  const structures = new Container()
  const activity = new Graphics()
  const labels = new Container()
  landscape.addChild(land, roads, details)
  world.addChild(landscape, markers, structures, activity, labels)

  for (let row = -4; row <= 6; row++) {
    for (let column = -4; column <= 6; column++) {
      const [x, y] = point(column, row)
      const hash = ((column + 5) * 41 + (row + 5) * 67) % 23
      const road = column === -1 || row === 3
      const water = row >= 5 || (row === 4 && column >= 1)
      const plot = plots.some(item => item.column === column && item.row === row)
      const grass = [0x334a41, 0x3c5446, 0x3c5348, 0x405647]
      diamond(land, x, y).fill(water ? (hash % 3 === 0 ? 0x294d59 : 0x264653) : grass[hash % grass.length]!)
        .stroke({ color: 0x202d34, width: 1, alpha: water ? .12 : .27 })

      if (water) {
        for (const offset of [-6, 4, 13]) {
          const start = x + (hash + offset * 3) % 23
          details.moveTo(start - 14, y + offset).lineTo(start + 5, y + offset)
            .stroke({ color: 0x59919c, width: 1, alpha: .45 })
        }
        if (row === 4 && column === 1) {
          prism(details, x + 18, y - 8, 16, 8, 4, 0x9a8670, 0x716956)
          for (const dx of [4, 15, 25]) details.rect(x + dx, y - 7 + (dx - 4) * .44, 2, 8).fill(0x36403b)
        }
      } else if (road) {
        route(roads, column, row, x, y)
        if (hash % 3 === 0) {
          details.rect(x + 16, y - 21, 1.6, 13).fill(0x25383b)
          details.rect(x + 16, y - 22, 6, 2).fill(0xeacc87)
        }
      } else if (!plot) {
        if (hash % 4 !== 0) {
          tree(details, x + 13, y - 7, 8 + hash % 7, hash % 5 === 0)
          tree(details, x - 13, y + 5, 9 + hash % 8, hash % 5 === 1)
        }
        for (const dx of [-19, -7, 12]) details.ellipse(x + dx, y + 11 + hash % 6, 2.8, 1.3).fill(0x6c8061)
      }
    }
  }

  landscape.cacheAsTexture({ resolution: 1 })

  const outlines = plots.map((plot, index) => {
    const [x, y] = point(plot.column, plot.row)
    const ground = new Graphics()
    const art = new Graphics()
    const badge = new Graphics()
    const marker = new Text({
      text: '', style: { fontFamily: 'system-ui', fontSize: 11, fontWeight: 'bold', fill: 0xf5ecd3 }, resolution: 1.5,
    })
    marker.anchor.set(.5)
    marker.position.set(x, y)
    markers.addChild(ground)
    labels.addChild(badge, marker)
    return { plot, x, y, ground, art, badge, marker, index, key: '', artKey: '', completed: -1, pulse: 0 }
  }).sort((a, b) => a.y - b.y)
  for (const site of outlines) structures.addChild(site.art)

  let unlocked = starterPlots.length as number
  let visibleBuildings: Buildings = {}
  let signals: SiteSignals = {}
  let celebration: { id: PlotId; until: number; kind: MapCelebration['kind'] } | undefined

  function update(id: PlotId, buildings: Buildings, extraPlots: number, nextSignals: SiteSignals) {
    unlocked = starterPlots.length + extraPlots
    visibleBuildings = buildings
    signals = nextSignals
    let changed = false
    for (const item of outlines) {
      const { plot, x, y, ground, art, badge, marker, index } = item
      art.visible = badge.visible = index < unlocked
      ground.visible = marker.visible = index <= unlocked
      if (index > unlocked) {
        changed ||= Boolean(item.key)
        item.key = ''
        continue
      }
      const building = buildings[plot.id]
      const signal = signals[plot.id]
      const selected = plot.id === id
      const key = `${unlocked > index}:${selected}:${building?.business}:${building?.level}:${signal?.mode}`
      if (signal && item.completed >= 0 && signal.completed > item.completed) item.pulse = performance.now() + 1400
      item.completed = signal?.completed ?? -1
      if (item.key === key) continue
      changed = true
      item.key = key
      ground.clear()
      badge.clear()
      if (index === unlocked) {
        diamond(ground, x, y, 3).fill(0x364640).stroke({ color: 0x95a189, width: 1.3, alpha: .75 })
        marker.text = '+'
        marker.y = y
        continue
      }

      diamond(ground, x, y + 3, 2).fill(0x24352f)
      diamond(ground, x, y, 2).fill(selected ? 0x697159 : building ? 0x52605a : 0x4c6255)
        .stroke({ color: selected ? 0xf4ce7e : 0x8eaa90, width: selected ? 2 : 1, alpha: .9 })
      if (!building) {
        diamond(ground, x, y, 12).stroke({ color: selected ? 0xe9cf95 : 0x7d9a84, width: 1, alpha: .7 })
        for (const dx of [-18, 18]) ground.moveTo(x + dx - 3, y).lineTo(x + dx + 3, y)
          .stroke({ color: 0xb3c2aa, width: 1.2, alpha: .55 })
      }

      const artKey = building ? `${building.business}:${building.level}` : ''
      if (artKey !== item.artKey) {
        item.artKey = artKey
        art.clear()
        if (building) drawBuilding(art, x, y, building)
      }
      marker.text = building ? `L${building.level}` : String(index + 1).padStart(2, '0')
      marker.y = building ? y + 20 : y
      if (building) {
        badge.roundRect(x - 12, y + 13, 24, 14, 3).fill(0x233334).stroke({ color: selected ? 0xe8c27d : 0x739088, width: 1 })
        if (signal) industrySignal(badge, x + 34, y + 3, signal.mode)
      }
    }
    return changed
  }

  function showCelebration(event: MapCelebration) {
    celebration = { id: event.plot, kind: event.kind, until: performance.now() + 1200 }
  }

  function animate(now: number, enabled: boolean) {
    activity.clear()
    if (!enabled) return
    const active = outlines.filter(site => signals[site.plot.id]?.mode === 'active').slice(0, 4)
    for (const [i, site] of active.entries()) {
      const { x, y, plot } = site
      const kind = visibleBuildings[plot.id]?.business
      const phase = (now / 1400 + i * .39) % 1
      if (kind === 'powerPlant' || kind === 'steelMill') {
        const light = kind === 'powerPlant' ? 0xe4e9cc : 0xd99f7d
        const dx = kind === 'powerPlant' ? -12 : 4
        for (const offset of [0, .42]) {
          const drift = (phase + offset) % 1
          activity.circle(x + dx + drift * 14, y - (kind === 'powerPlant' ? 39 : 48) - drift * 21, 2 + drift * 4)
            .fill({ color: light, alpha: (1 - drift) * .47 })
        }
      } else if (kind !== 'farm') {
        activity.circle(x + 21, y - 9, 1.6).fill({ color: 0xf7d47c, alpha: .4 + phase * .55 })
      }
    }
    if (active.length) {
      const phase = (now / 7600) % 1
      const x = -198 + phase * 253
      const y = 72 + phase * 132
      prism(activity, x, y, 5, 2.5, 3, 0xe0ab64, 0x8e9483)
      activity.circle(x + 5, y, 1.4).fill(0xffdfa1)
    }
    for (const { x, y, pulse, plot } of outlines) {
      if (pulse > now) activity.circle(x + 34, y + 3, 8 + (1 - (pulse - now) / 1400) * 8)
        .stroke({ color: signalColors.active, width: 1.2, alpha: (pulse - now) / 1400 })
      if (celebration?.id !== plot.id || celebration.until <= now) continue
      const remaining = (celebration.until - now) / 1200
      diamond(activity, x, y, 14 * remaining).stroke({ color: 0xfddb92, width: 2, alpha: remaining })
      if (celebration.kind === 'construct' && remaining > .4) {
        const rig = 0xf8c871
        activity.moveTo(x - 27, y + 6).lineTo(x - 27, y - 26).lineTo(x + 27, y - 26).lineTo(x + 27, y + 6)
          .moveTo(x - 27, y - 15).lineTo(x + 27, y - 15).moveTo(x - 27, y - 5).lineTo(x + 27, y - 5)
          .stroke({ color: rig, width: 1.4, alpha: remaining * .8 })
      }
      for (const offset of [-25, -9, 11, 24]) {
        const rise = (1 - remaining) * 38
        activity.moveTo(x + offset, y - rise + 2).lineTo(x + offset, y - rise - (celebration.kind === 'upgrade' ? 4 : 1))
          .stroke({ color: 0xffd682, width: 2, alpha: remaining })
      }
    }
  }

  const frontFirst = [...outlines].reverse()
  function pick(x: number, y: number) {
    return frontFirst.find(({ plot, x: centerX, y: centerY, index }) => index < unlocked && (
      (visibleBuildings[plot.id] && Math.abs(x - centerX) < 22 && y >= centerY - 42 && y <= centerY + 9) ||
      Math.abs(x - centerX) / (tileWidth / 2) + Math.abs(y - centerY) / (tileHeight / 2) <= 1),
    )?.plot.id
  }

  return { world, update, pick, animate, showCelebration }
}
