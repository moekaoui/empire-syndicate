import { Container, Graphics, Text } from 'pixi.js'
import { plots, starterPlots } from '../domain/empire'
import type { PlotId } from '../domain/empire'
import type { Buildings } from '../domain/economy'
import { drawBuilding } from './buildingArt'

const tileWidth = 112
const tileHeight = 58
const point = (column: number, row: number) =>
  [(column - row) * tileWidth / 2, (column + row) * tileHeight / 2] as const

function diamond(graphics: Graphics, x: number, y: number, inset = 0) {
  const width = tileWidth / 2 - inset
  const height = tileHeight / 2 - inset / 2
  return graphics.poly([x, y - height, x + width, y, x, y + height, x - width, y])
}

function tree(graphics: Graphics, x: number, y: number, size: number) {
  graphics.ellipse(x + 5, y + 2, size * .65, size * .3).fill(0x111d1a)
  graphics.rect(x - 1, y - size * .6, 2, size * .65).fill(0x514735)
  graphics.poly([x, y - size * 1.7, x + size * .55, y - 4, x, y, x - size * .55, y - 4]).fill(0x345b45)
  graphics.poly([x, y - size * 1.7, x, y, x - size * .55, y - 4]).fill(0x487253)
}

export function createTerrain() {
  const world = new Container()
  const land = new Graphics()
  const details = new Graphics()
  const markers = new Container()
  const structures = new Graphics()
  const labels = new Container()
  world.addChild(land, details, markers, structures, labels)

  for (let row = -3; row <= 5; row++) {
    for (let column = -3; column <= 5; column++) {
      const [x, y] = point(column, row)
      const hash = ((column + 3) * 41 + (row + 3) * 67) % 11
      const road = column === -1 || row === 3
      const water = row >= 5 || (row === 4 && column >= 1)
      const plot = plots.find(item => item.column === column && item.row === row)
      const grass = [0x273e34, 0x2c4538, 0x304a3b, 0x2a4136]
      const color = water ? 0x19343b : road ? 0x3d4540 : (grass[hash % grass.length] ?? 0x273e34)
      diamond(land, x, y).fill(color).stroke({ color: 0x101f23, width: 1, alpha: .4 })

      if (water) {
        details.moveTo(x - 12, y).lineTo(x + 12, y).stroke({ color: 0x3b5960, width: 1, alpha: .6 })
      } else if (road) {
        const slope = row === 3 ? 1 : -1
        details.moveTo(x - 8, y - slope * 4).lineTo(x + 8, y + slope * 4)
          .stroke({ color: 0x9a987c, width: 1.5, alpha: .55 })
      } else if (!plot) {
        tree(details, x - 14, y + 2, 10 + hash)
        tree(details, x + 14, y - 6, 9 + hash)
        if (hash % 2 === 0) tree(details, x + 3, y + 10, 11)
      }
    }
  }

  const outlines = plots.map((plot, index) => {
    const [x, y] = point(plot.column, plot.row)
    const outline = new Graphics()
    const marker = new Text({
      text: String(index + 1).padStart(2, '0'),
      style: { fontFamily: 'monospace', fontSize: 13, fontWeight: 'bold', fill: 0xe1ecdf },
      resolution: 2,
    })
    marker.anchor.set(.5)
    marker.position.set(x, y)
    markers.addChild(outline)
    labels.addChild(marker)
    return { plot, x, y, outline, marker, index }
  }).sort((a, b) => a.y - b.y)

  let unlocked = starterPlots.length as number
  let visibleBuildings: Buildings = {}

  function update(id: PlotId, buildings: Buildings, extraPlots: number) {
    unlocked = starterPlots.length + extraPlots
    visibleBuildings = buildings
    structures.clear()
    for (const { plot, x, y, outline, marker, index } of outlines) {
      outline.visible = index <= unlocked
      marker.visible = index <= unlocked
      if (index > unlocked) continue
      if (index === unlocked) {
        diamond(outline.clear(), x, y, 4).fill(0x2b3835).stroke({ color: 0x708277, width: 1 })
        marker.text = '+'
        marker.style.fill = 0xa6b4b9
        continue
      }
      marker.text = String(index + 1).padStart(2, '0')
      const selected = plot.id === id
      diamond(outline.clear(), x, y, 4)
        .fill(selected ? 0x526648 : 0x3b5848)
        .stroke({ color: selected ? 0xe6c47f : 0x7e9f81, width: selected ? 2.5 : 1 })
      const building = buildings[plot.id]
      marker.y = building ? y + 19 : y
      if (building) drawBuilding(structures, x, y, building)
      marker.style.fill = selected ? 0xffdda0 : 0xe1ecdf
    }
  }

  const frontFirst = [...outlines].reverse()

  function pick(x: number, y: number) {
    return frontFirst.find(({ plot, x: centerX, y: centerY, index }) => index < unlocked && (
      (visibleBuildings[plot.id] && Math.abs(x - centerX) < 22 && y >= centerY - 42 && y <= centerY + 9) ||
      Math.abs(x - centerX) / (tileWidth / 2) + Math.abs(y - centerY) / (tileHeight / 2) <= 1),
    )?.plot.id
  }

  return { world, update, pick }
}
