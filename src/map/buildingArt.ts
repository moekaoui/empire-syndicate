import type { Graphics } from 'pixi.js'
import { getBusiness } from '../domain/economy'
import type { Building } from '../domain/economy'

function prism(graphics: Graphics, x: number, y: number, width: number, depth: number, height: number, roof: number) {
  const top = y - height
  graphics.poly([x - width, top, x, top + depth, x, y + depth, x - width, y]).fill(0x4c5556)
  graphics.poly([x, top + depth, x + width, top, x + width, y, x, y + depth]).fill(0x303b40)
  graphics.poly([x, top - depth, x + width, top, x, top + depth, x - width, top]).fill(roof)
  graphics.moveTo(x - width, top).lineTo(x, top + depth).lineTo(x + width, top)
    .stroke({ color: 0xe5dac0, width: 1, alpha: .45 })
}

export function drawBuilding(graphics: Graphics, x: number, y: number, building: Building) {
  const { color } = getBusiness(building.business)
  graphics.ellipse(x + 3, y + 1, 29, 13).fill({ color: 0x111e1b, alpha: .65 })
  switch (building.business) {
    case 'farm':
      for (let row = 0; row < 5; row++) {
        const offset = row * 4
        graphics.moveTo(x - 24 + offset, y - 1 + offset).lineTo(x + 1 + offset, y - 14 + offset)
          .stroke({ color, width: 2.8 })
      }
      prism(graphics, x + 12, y - 5, 10, 5, 12, 0x9b7056)
      break
    case 'logging':
    case 'sawmill':
      prism(graphics, x + 2, y - 3, 20, 10, building.business === 'sawmill' ? 20 : 13, color)
      for (let i = 0; i < 3; i++) {
        graphics.moveTo(x - 21 + i * 3, y + 1 + i * 3).lineTo(x - 9 + i * 3, y - 5 + i * 3)
          .stroke({ color: 0xbc8956, width: 2.5 })
      }
      break
    case 'ironMine':
    case 'coalMine':
      prism(graphics, x + 6, y - 1, 20, 10, 16, color)
      graphics.poly([x - 23, y + 1, x - 13, y - 11, x - 3, y + 4, x - 14, y + 8]).fill(color)
      graphics.rect(x + 12, y - 35, 5, 20).fill(0x394753)
      break
    default:
      prism(graphics, x, y, 24, 12, 21, color)
      prism(graphics, x + 11, y - 8, 6, 3, building.business === 'powerPlant' ? 36 : 28, 0xb9beb5)
      if (building.business === 'steelMill') prism(graphics, x + 1, y - 11, 5, 3, 31, 0xc09782)
      graphics.rect(x - 15, y - 8, 7, 4).fill(building.paused ? 0xd39271 : 0xb8d598)
  }
  graphics.circle(x + 27, y + 4, 3).fill(building.paused ? 0xe0a47a : 0xa3d7b3)
}
