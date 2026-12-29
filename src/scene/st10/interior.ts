import * as T from 'three'
import { batch, bolt, box, cylinder, group, m, metal } from '../parts'
import { CHUCK } from '../../cnc/machine'

export function st10Interior(parent: T.Group) {
  const root = group(parent)
  const staticMesh = group(root)
  const sy = CHUCK.spindleHeight

  const sheetStainless = metal(0xcfd6de, 0.66, 0.32)
  const sheetEnamel = metal(0xdde2e7, 0.2, 0.46)
  const bedCast = metal(0x2d333b, 0.48, 0.54)

  // Rear & top stainless steel interior enclosure splash walls
  box(staticMesh, sheetEnamel, 1460, 1080, 28, 60, 1270, -490)
  box(staticMesh, sheetEnamel, 1460, 28, 960, 60, 1795, -30)
  // Overhead LED worklight bar fixture inside ceiling
  box(staticMesh, m.dark, 680, 26, 56, 40, 1772, 260, 4)
  box(
    staticMesh,
    new T.MeshStandardMaterial({ color: 0xf8fbff, emissive: 0xdff0ff, emissiveIntensity: 0.75 }),
    620,
    8,
    34,
    40,
    1757,
    260,
  )

  // Slanted stainless chip-wash pan funnelling swarf down into the front auger trough
  const rearSlope = box(staticMesh, sheetStainless, 1440, 18, 520, 60, 765, -245)
  rearSlope.rotation.x = 0.42
  const frontSlope = box(staticMesh, sheetStainless, 1440, 18, 300, 60, 710, 310)
  frontSlope.rotation.x = -0.34
  box(staticMesh, m.carbon, 1450, 70, 220, 60, 625, 110)

  // Left Spindle Headstock Bulkhead & Labyrinth Chuck Guard Ring
  box(staticMesh, sheetEnamel, 280, 1040, 960, -520, 1250, -20, 6)
  // Heavy cast spindle nose boss protruding through stainless bulkhead (cylinder: r, h, x, y, z)
  cylinder(staticMesh, bedCast, 142, 130, -335, sy, 0).rotation.z = Math.PI / 2
  cylinder(staticMesh, m.satin, 122, 34, -262, sy, 0).rotation.z = Math.PI / 2
  // Circular stainless chuck splash guard shroud (upper & rear arc around chuck)
  for (let i = -2; i <= 5; i++) {
    const a = (i / 5) * Math.PI * 0.65 + Math.PI * 0.2
    const seg = box(staticMesh, sheetStainless, 110, 8, 52, -235, sy + Math.sin(a) * 148, Math.cos(a) * 148)
    seg.rotation.x = -a
  }
  for (const y of [860, 1060, 1260, 1480]) {
    for (const z of [-280, 260]) bolt(staticMesh, -378, y, z, 5, 'right')
  }

  // True 45-degree Slant-Bed Cast-Iron Monoblock & Tailstock Lower Guideways
  const slant = group(staticMesh, 115, sy + 55, -245)
  slant.rotation.x = Math.PI / 4
  box(slant, bedCast, 1040, 150, 360, 0, -70, 0, 8)
  // Upper & lower precision-ground linear rail pairs for turret Z-saddle
  for (const zRail of [-135, 115]) {
    box(slant, m.chrome, 1010, 18, 22, 0, 12, zRail)
    for (let bx = -460; bx <= 460; bx += 92) {
      cylinder(slant, m.dark, 3.5, 4, bx, 22, zRail)
    }
  }

  // Dedicated lower horizontal/angled tailstock guideway bed along spindle axis
  box(staticMesh, bedCast, 760, 95, 185, 220, sy - 185, -35, 6)
  for (const zWay of [-95, 25]) {
    box(staticMesh, m.satin, 740, 16, 20, 220, sy - 132, zWay)
  }

  batch(staticMesh)

  // Rotating spiral chip auger screw in the bottom trough (world.ts rotates auger.rotation.x)
  const auger = group(root, 50, 650, 110)
  cylinder(auger, m.gunmetal, 20, 1360, 0, 0, 0).rotation.z = Math.PI / 2
  const flightMat = metal(0x9aa3ad, 0.78, 0.3)
  for (let i = -620; i <= 620; i += 56) {
    const vane = cylinder(auger, flightMat, 54, 7, i, 0, 0)
    vane.rotation.z = Math.PI / 2 + 0.32
    vane.rotation.y = i * 0.04
  }
  batch(auger)

  return auger
}
