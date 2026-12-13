import type { Building } from '../domain/economy'

type Color = number
export type ArtworkFill = Color | { color: Color; alpha?: number }
export interface ArtworkStroke {
  color: Color
  width: number
  alpha?: number
  cap?: CanvasLineCap
  join?: CanvasLineJoin
}

export interface ArtworkSurface {
  poly(points: number[]): ArtworkSurface
  rect(x: number, y: number, width: number, height: number): ArtworkSurface
  ellipse(x: number, y: number, width: number, height: number): ArtworkSurface
  circle(x: number, y: number, radius: number): ArtworkSurface
  moveTo(x: number, y: number): ArtworkSurface
  lineTo(x: number, y: number): ArtworkSurface
  fill(paint: ArtworkFill): ArtworkSurface
  stroke(paint: ArtworkStroke): ArtworkSurface
}
const shadow = 0x101b20
const steel = 0x667e84
const zinc = 0xadbdbc
const brass = 0xe7b458
const windowLight = 0xf5d387

function shade(color: Color, factor: number) {
  return (Math.round((color >> 16) * factor) << 16) |
    (Math.round((color >> 8 & 255) * factor) << 8) | Math.round((color & 255) * factor)
}

export function prism(g: ArtworkSurface, x: number, y: number, w: number, d: number, h: number, roof: Color, wall = roof) {
  const top = y - h
  g.poly([x - w, top, x, top + d, x, y + d, x - w, y]).fill(shade(wall, .76))
  g.poly([x, top + d, x + w, top, x + w, y, x, y + d]).fill(shade(wall, .53))
  g.poly([x, top - d, x + w, top, x, top + d, x - w, top]).fill(roof)
  g.moveTo(x - w, top).lineTo(x, top + d).lineTo(x + w, top)
    .stroke({ color: 0xf0f2d7, width: .9, alpha: .42 })
}

function roofLines(g: ArtworkSurface, x: number, y: number, w: number, d: number, color: Color) {
  for (const fraction of [0.25, 0.5, 0.75]) {
    g.moveTo(x - w * fraction, y - d * (1 - fraction)).lineTo(x + w * (1 - fraction), y + d * fraction)
      .stroke({ color, width: 1, alpha: .55 })
  }
}

function shed(g: ArtworkSurface, x: number, y: number, w: number, d: number, h: number, roof: Color, wall: Color) {
  prism(g, x, y, w, d, h, roof, wall)
  roofLines(g, x, y - h, w, d, shade(roof, .6))
  for (const fraction of [.35, .65]) {
    const left = x - w * fraction
    const base = y - d * fraction + d * .55
    g.poly([left - 3, base - 6, left + 3, base - 3, left + 3, base + 1, left - 3, base - 2]).fill(shadow)
    g.moveTo(left - 2, base - 5).lineTo(left + 2, base - 3).stroke({ color: windowLight, width: 1.5 })
  }
}

function stack(g: ArtworkSurface, x: number, y: number, w: number, h: number, color: Color) {
  g.rect(x - w, y - h, w * 2, h).fill(shade(color, .66))
  g.rect(x - w + 1, y - h + 1, w * .65, h - 1).fill(color)
  g.ellipse(x, y, w, w * .42).fill(shade(color, .66))
  g.rect(x - w, y - h + 4, w * 2, 3).fill(shade(color, .82))
  g.ellipse(x, y - h, w + .4, w * .49).fill(zinc)
  g.ellipse(x, y - h, w * .68, w * .29).fill(shadow)
}

function heap(g: ArtworkSurface, x: number, y: number, color: Color, size: number) {
  g.poly([x - size, y, x - size * .42, y - size * .63, x + size * .25, y - size * .95, x + size, y, x, y + size / 3])
    .fill(color)
  g.poly([x + size * .25, y - size * .95, x + size, y, x, y + size / 3]).fill(shade(color, .66))
  g.circle(x - size * .22, y - size * .26, 1.3).fill(shade(color, .86))
  g.circle(x + size * .12, y - size * .55, 1).fill(0xf1c184)
}

function timber(g: ArtworkSurface, x: number, y: number) {
  for (let i = 0; i < 4; i++) {
    const dx = i * 3.2
    const dy = i * 1.6
    g.moveTo(x + dx, y + dy).lineTo(x + 16 + dx, y - 8 + dy).stroke({ color: 0xa76d40, width: 3, cap: 'round' })
    g.circle(x + dx, y + dy, 1.65).fill(0xf1bf75)
  }
}

function tower(g: ArtworkSurface, x: number, y: number, w: number, h: number) {
  g.poly([x - w, y, x - w * .57, y - h * .48, x - w * .8, y - h, x + w * .8, y - h,
    x + w * .57, y - h * .48, x + w, y, x, y + 5]).fill(0x9daea9)
  g.poly([x, y + 5, x + w, y, x + w * .57, y - h * .48, x + w * .8, y - h, x, y - h]).fill(0x59777a)
  g.ellipse(x, y - h, w * .82, w * .31).fill(0xced0b5)
  g.ellipse(x, y - h, w * .61, w * .2).fill(0x253e43)
  g.moveTo(x - w * .66, y - h * .71).lineTo(x, y - h * .6).lineTo(x + w * .64, y - h * .71)
    .stroke({ width: 1.5, color: 0xc1865c })
}

export function drawBuilding(g: ArtworkSurface, x: number, y: number, building: Pick<Building, 'business' | 'level'>) {
  const { business, level } = building
  g.ellipse(x + 4, y + 4, 36, 14).fill({ color: shadow, alpha: .56 })
  if (level >= 3) prism(g, x, y + 3, 36, 17, 3, 0x677972, 0x526662)
  if (level >= 6) {
    prism(g, x + 23, y - 10, 11, 5, 11, zinc, steel)
    stack(g, x + 24, y - 10, 3, 18, steel)
  }

  switch (business) {
    case 'logging':
      shed(g, x + 6, y - 6, 21, 10, 14, 0xaeb671, 0x946149)
      timber(g, x - 30, y + 4)
      g.moveTo(x - 12, y - 5).lineTo(x - 12, y - 27).lineTo(x - 31, y - 18).lineTo(x - 31, y - 9)
        .stroke({ color: brass, width: 2.3, join: 'round' })
      break
    case 'sawmill':
      shed(g, x + 10, y - 9, 18, 9, 21, 0xbc774e, 0x8f8c6c)
      shed(g, x - 8, y + 1, 21, 10, 19, 0xda9762, 0xa78e67)
      prism(g, x + 17, y + 9, 11, 5, 5, 0xdcab6f)
      prism(g, x + 17, y + 9, 8, 4, 9, 0xe8be87)
      break
    case 'ironMine':
      heap(g, x - 21, y + 5, 0xb7745e, 11)
      shed(g, x + 11, y + 2, 16, 8, 12, 0x9dbbca, steel)
      g.moveTo(x - 15, y + 2).lineTo(x - 5, y - 41).lineTo(x + 5, y - 37).lineTo(x + 16, y - 3)
        .stroke({ color: 0x86adbf, width: 3, join: 'round' })
      g.moveTo(x - 10, y - 17).lineTo(x + 8, y - 25).lineTo(x - 7, y - 30).lineTo(x + 12, y - 12)
        .stroke({ color: 0x597b90, width: 2 })
      g.circle(x, y - 35, 4).stroke({ color: brass, width: 1.8 })
      break
    case 'coalMine':
      heap(g, x - 21, y + 5, 0x5d6568, 13)
      heap(g, x - 9, y + 10, 0x575b5a, 9)
      prism(g, x + 12, y - 5, 16, 8, 22, 0x838b7c, 0x607570)
      for (const offset of [0, 10]) {
        g.moveTo(x + 1 + offset, y - 24).lineTo(x - 20 + offset, y - 2)
          .stroke({ color: brass, width: 4, cap: 'square' })
        g.moveTo(x + 1 + offset, y - 24).lineTo(x - 20 + offset, y - 2)
          .stroke({ color: 0x353c3c, width: 2, cap: 'square' })
      }
      break
    case 'steelMill':
      shed(g, x - 8, y + 1, 23, 11, 24, 0xb76b55, 0x8d754e)
      stack(g, x + 4, y - 9, 4.4, 40, 0xb57a66)
      stack(g, x + 17, y - 3, 4.2, 35, 0xc38465)
      prism(g, x + 15, y + 8, 12, 6, 10, 0xa76a48, 0x845740)
      g.poly([x + 5, y + 2, x + 12, y + 5, x + 12, y + 11, x + 5, y + 8]).fill(0xf2aa59)
      break
    case 'farm':
      for (let i = 0; i < 6; i++) {
        const dx = i * 4.6
        g.moveTo(x - 31 + dx, y + dx * .5).lineTo(x - 7 + dx, y - 12 + dx * .5)
          .stroke({ color: i % 2 ? 0xcba556 : 0x9aab63, width: 3.1, cap: 'round' })
      }
      shed(g, x + 16, y - 9, 13, 6, 14, 0xc78762, 0xa77656)
      stack(g, x + 26, y - 4, 4, 18, zinc)
      break
    case 'foodPlant':
      shed(g, x + 1, y, 26, 13, 24, 0xd4dfcb, 0x8cb3a9)
      prism(g, x + 18, y + 7, 13, 6, 9, 0x60b6a6)
      stack(g, x - 23, y - 2, 5, 20, 0xa3baae)
      stack(g, x - 30, y + 3, 4, 15, 0x90b0a6)
      break
    case 'powerPlant':
      prism(g, x - 5, y + 4, 28, 13, 12, 0x659b96, 0x769291)
      tower(g, x - 12, y - 3, 11, 36)
      tower(g, x + 12, y + 3, 10, 30)
      prism(g, x + 23, y + 11, 8, 4, 7, brass, steel)
      break
  }
  if (level >= 2) {
    g.moveTo(x - 24, y + 11).lineTo(x - 12, y + 17).stroke({ color: brass, width: 1.5, alpha: .8 })
  }
  if (level >= 8) {
    g.moveTo(x + 25, y - 23).lineTo(x + 25, y - 38).stroke({ color: zinc, width: 1.3 })
    g.circle(x + 25, y - 38, 2).fill(brass)
  }
}
