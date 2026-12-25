import * as T from 'three'
import type { Controller } from '../../cnc/controller'
import { ICUT4000 } from '../../cnc/machine'
import type { Stock } from '../../cnc/stock'
import { batch, bolt, box, cylinder, group, m, mesh, profile, tube } from '../parts'
import { clampVise, stockMesh } from '../table'

export function icutTable(parent: T.Group, stock: Stock) {
  const { width: w, depth: d, slots, pitch, slot } = ICUT4000.table
  const cross = group(parent, 0, ICUT4000.tableHeight, 0)
  const slide = group(cross)
  const body = group(slide)
  box(body, m.cast, w - 6, 60, d - 6, 0, -62, 0, 4)
  box(body, m.rubber, w - 2, 12, d - 2, 0, -27, 0)
  // Top strips between the T-slots, with the wider slot below them.
  const centers = Array.from({ length: slots }, (_, i) => (i - (slots - 1) / 2) * pitch)
  const edges = [-d / 2, ...centers.flatMap((z) => [z - slot / 2, z + slot / 2]), d / 2]
  for (let i = 0; i < edges.length; i += 2) {
    const size = edges[i + 1] - edges[i],
      z = (edges[i + 1] + edges[i]) / 2
    box(body, m.satin, w, 14, size, 0, -7, z, 1)
    box(body, m.steel, w, 10, size - 9, 0, -18.5, z)
  }
  for (const z of centers) box(body, m.rubber, w - 1, 3, slot + 8, 0, -22, z)
  for (const sign of [-1, 1]) {
    for (let i = 0; i < 6; i++) bolt(body, i * 116 - 290, -58, (sign * d) / 2 - (sign > 0 ? 3 : -3), 5)
    // Sheet covers over the X guides, one on each side of the table.
    const cover = group(body, sign * 398, -58, 0)
    box(cover, m.satin, 160, 7, 330, 0, 14, 0, 2)
    box(cover, m.steel, 156, 62, 326, 0, -20, 0, 3)
    for (const z of [-130, 0, 130]) bolt(cover, sign * 52, 18, z, 5, 'top')
  }
  const saddle = group(cross)
  profile(
    saddle,
    m.cast,
    [
      [-330, -95],
      [330, -95],
      [250, -205],
      [-250, -205],
    ],
    330,
    0,
    0,
    0,
    6,
  )
  box(saddle, m.dark, 660, 14, 344, 0, -98, 0, 4)
  tube(saddle, m.rubber, 12, [
    [300, -130, -140],
    [340, -170, -250],
    [260, -190, -360],
  ])
  // Stepped steel covers over the Y guides move with the saddle.
  for (const sign of [-1, 1])
    for (let i = 0; i < 3; i++) {
      box(saddle, i % 2 ? m.satin : m.steel, 470 - i * 26, 10, 96, 0, -196 - i * 12, sign * (210 + i * 74), 2)
      box(saddle, m.gunmetal, 470 - i * 26, 34, 5, 0, -210 - i * 12, sign * (256 + i * 74), 1)
    }
  batch(saddle)
  batch(body)
  const vise = clampVise(slide)
  let sync = stockMesh(slide, stock)
  return {
    slide,
    get surface() {
      return sync.surface
    },
    update(s: Controller) {
      const p = s.physical
      cross.position.z = p.y
      slide.position.x = -p.x
      vise(s)
      if (s.stock !== sync.stock) {
        sync.dispose()
        sync = stockMesh(slide, s.stock)
      }
      sync.update()
    },
  }
}

// Bed, column, splash guards and the chip screw in front of the table.
export function icutInterior(parent: T.Group) {
  const g = group(parent)
  box(g, m.cast, 1600, 30, 1130, 0, 530, 75, 6)
  box(g, m.cast, 560, 62, 860, 0, 562, 20, 8)
  for (const sign of [-1, 1]) {
    box(g, m.steel, 34, 26, 860, sign * 190, 602, 20, 2)
    const pan = box(g, m.satin, 480, 8, 1080, sign * 560, 600, 60, 1)
    pan.rotation.z = sign * 0.2
    // Light sheet panels on both sides of the column cover.
    box(g, m.wall, 470, 1610, 16, sign * 566, 1350, -470, 4)
    box(g, m.dark, 62, 1560, 40, sign * 306, 1330, -452, 3)
    for (let i = 0; i < 14; i++) bolt(g, sign * 306, 600 + i * 108, -431, 5)
    box(g, m.chrome, 28, 1380, 20, sign * 128, 1330, -470, 1)
    box(g, m.gunmetal, 250, 34, 40, sign * 560, 2050, -430, 5)
    box(g, new T.MeshBasicMaterial({ color: 0xfcffff }), 232, 26, 20, sign * 560, 2044, -408, 6)
  }
  // Column behind the splash guard, scaled from the side view of the drawing.
  box(g, m.dark, 580, 1400, 440, 0, 1220, -702, 14)
  box(g, m.dark, 720, 240, 470, 0, 630, -702, 14)
  box(g, m.carbon, 520, 1330, 14, 0, 1330, -482, 2)
  // Peaked steel cover at the foot of the column.
  profile(
    g,
    m.satin,
    [
      [-250, 0],
      [250, 0],
      [250, 250],
      [0, 330],
      [-250, 250],
    ],
    8,
    0,
    596,
    -440,
    1,
  )
  batch(g)
  const auger = group(parent, 0, 566, 560)
  cylinder(auger, m.gunmetal, 20, 1560).rotation.z = Math.PI / 2
  const helix = new T.CatmullRomCurve3(
    Array.from(
      { length: 380 },
      (_, i) => new T.Vector3(i * 4 - 760, Math.cos(i * 0.34) * 32, Math.sin(i * 0.34) * 32),
    ),
  )
  mesh(auger, m.steel, new T.TubeGeometry(helix, 480, 6, 7))
  return auger
}
