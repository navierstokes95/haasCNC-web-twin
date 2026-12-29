import * as T from 'three'
import { batch, bolt, box, canvasMap, cylinder, decal, group, m, metal } from '../parts'
import { CHUCK, ST10, type Tool } from '../../cnc/machine'
import type { Controller } from '../../cnc/controller'
import { CHUCK_FACE_X } from './chuck'

const TURRET_RADIUS = 132
const TOOL_REACH = TURRET_RADIUS + 82
const STATION_COUNT = 12
const STATION_STEP = (Math.PI * 2) / STATION_COUNT

function turretNumberDial() {
  return canvasMap(512, 512, (c) => {
    c.clearRect(0, 0, 512, 512)
    const cx = 256,
      cy = 256
    // Outer machined bevel ring
    c.strokeStyle = 'rgba(210, 220, 232, 0.35)'
    c.lineWidth = 4
    c.beginPath()
    c.arc(cx, cy, 240, 0, Math.PI * 2)
    c.stroke()

    // 12 crisp stamped station numbers positioned to match each pocket (-idx * 30 deg from -Y bottom!)
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    for (let i = 0; i < STATION_COUNT; i++) {
      // Station 0 (T01) is at the bottom (-Y in Three.js = +Y in 2D canvas -> angle +PI/2)
      // In Three.js station i has rotation.z = -i * STATION_STEP, moving clockwise on XY plane
      const a = Math.PI / 2 + i * STATION_STEP
      const rx = cx + Math.cos(a) * 196
      const ry = cy + Math.sin(a) * 196
      c.fillStyle = '#e8edf3'
      c.beginPath()
      c.arc(rx, ry, 19, 0, Math.PI * 2)
      c.fill()
      c.fillStyle = '#141a22'
      c.font = '900 22px Arial, sans-serif'
      c.fillText(String(i + 1), rx, ry + 1)
    }
  })
}

// Build an authentic Haas BOT tool holder + carbide insert whose active cutting edge sits at (0, 0, 0) in `tipFrame`!
// Remember: in `tipFrame`, the turret perimeter mount face is at y = +82 (above the tip).
function buildBotToolStation(tipFrame: T.Group, tool: Tool) {
  const holderOxide = metal(0x1f252d, 0.62, 0.38)
  const clampSteel = metal(0x363f4a, 0.68, 0.34)
  const insertTiN = metal(0xd8a624, 0.88, 0.22)
  const drillHss = metal(0xb5bfc9, 0.86, 0.22)
  const g = group(tipFrame)

  if (tool.kind === 'Drill' || tool.kind === 'Center Drill') {
    // Cylindrical BOT boring-bar / drill sleeve block bolted to turret perimeter
    box(g, holderOxide, 58, 52, 54, 28, 56, 0, 3)
    box(g, clampSteel, 56, 14, 52, 28, 24, 0, 2)
    for (const dx of [12, 44]) bolt(g, dx, 48, 28, 3.5)
    // Collet chuck nose
    cylinder(g, m.satin, 16, 24, -10, 0, 0).rotation.z = Math.PI / 2
    // Axial drill body extending from collet to cutting tip at (0, 0, 0) — wait: tip must be at (0,0,0)!
    // So collet & block sit to the right (+X) of (0,0,0) and drill extends left to tip at x = 0!
    const r = Math.max(2.6, tool.diameter * 0.5)
    const len = tool.kind === 'Center Drill' ? 38 : 66
    const coneH = Math.max(3, r * 0.7)
    // Shift block right so drill apex lands at exact (0, 0, 0)
    g.position.x = len + 14 + coneH
    cylinder(g, drillHss, r, len, -len / 2 - 14, 0, 0).rotation.z = Math.PI / 2
    const cone = cylinder(g, insertTiN, 0.4, coneH, -len - 14 - coneH / 2, 0, 0, r, 24)
    cone.rotation.z = Math.PI / 2
  } else if (tool.kind === 'Bore' || (tool.tipDir === 2 && (tool.kind === 'Groove' || tool.kind === 'Thread'))) {
    // Internal cylindrical boring bar in split-clamp BOT block, bar pointing left (-X) with insert tip at (0, 0, 0)
    const barLen = 68
    g.position.x = barLen + 20
    box(g, holderOxide, 58, 56, 54, 18, 54, 0, 3)
    for (const dx of [4, 32]) bolt(g, dx, 44, 28, 3.5)
    cylinder(g, m.gunmetal, 14, 22, -16, 0, 0).rotation.z = Math.PI / 2
    // Carbide boring bar shank
    cylinder(g, clampSteel, 6.5, barLen, -barLen / 2 - 18, -4, 0).rotation.z = Math.PI / 2
    // CCMT / ID insert pointing UP (+Y) at the bar end so top cutting corner sits at (0, 0, 0)
    const ins = box(g, insertTiN, 8, 8, 3.5, -barLen - 17, -2.5, 0)
    ins.rotation.z = Math.PI / 4
  } else if (tool.kind === 'Groove' || tool.kind === 'Part') {
    // BOT parting / grooving blade clamp block + deep steel blade + gold TiN insert at (0, 0, 0)
    const w = tool.width ?? 3
    box(g, holderOxide, 44, 38, 46, 10, 64, -4, 3)
    for (const dx of [-2, 22]) bolt(g, dx, 66, 20, 3.5)
    // Deep tool-steel blade extending down to y = +3
    box(g, m.steel, w, 54, 26, 0, 31, 0)
    // Gold TiN grooving insert at bottom cutting edge (0, 0, 0)
    box(g, insertTiN, w + 0.5, 7, 9, 0, 3.2, 1)
  } else if (tool.kind === 'Thread') {
    // OD Laydown Threading BOT holder + 60-deg gold TiN triangular insert with apex at (0, 0, 0)
    box(g, holderOxide, 48, 38, 46, 8, 64, -4, 3)
    for (const dx of [-4, 20]) bolt(g, dx, 66, 20, 3.5)
    box(g, clampSteel, 20, 48, 20, 4, 28, 0, 1.5)
    // 60-degree V-insert pointing down (-Y) to (0, 0, 0)
    const tri = cylinder(g, insertTiN, 0.5, 9, 0, 4.5, 2, 5.5, 3)
    tri.rotation.z = Math.PI
  } else {
    // OD Turning / Finishing BOT wedge block + 20x20 mm shank + diamond CNMG/VNMG TiN insert at (0, 0, 0)
    box(g, holderOxide, 52, 40, 48, 10, 63, -4, 3)
    box(g, clampSteel, 48, 12, 10, 10, 56, 22, 2)
    for (const dx of [-4, 24]) bolt(g, dx, 56, 28, 3.5)
    // 20x20 turning toolholder shank
    box(g, holderOxide, 20, 48, 20, 5, 27, 0, 1.5)
    // Diamond carbide insert + top clamp right at lower-left cutting corner (0, 0, 0)
    const diamond = box(g, insertTiN, 10.5, 10.5, 4.2, 3.5, 5.5, 1.5)
    diamond.rotation.z = tool.kind === 'OD Finish' ? Math.PI / 5 : Math.PI / 4
    box(g, m.gunmetal, 8, 5, 7, 6, 10, 2)
  }

  batch(g)
}

export function st10Turret(overhead: T.Group) {
  const root = group(overhead)

  // Telescoping stainless Z-axis way cover panels along the 45-degree slant bed
  const wayCoverMat = metal(0xc2cad3, 0.74, 0.28)
  const wayPanels: T.Mesh[] = []
  const slantCoverGroup = group(root, 0, CHUCK.spindleHeight + 55, -245)
  slantCoverGroup.rotation.x = Math.PI / 4
  for (let i = 0; i < 4; i++) {
    const panel = box(slantCoverGroup, wayCoverMat, 260, 10, 340 - i * 6, 0, 24 + i * 3.5, -10, 2)
    wayPanels.push(panel)
  }

  // Z-axis carriage & X-axis cross-slide assembly
  const carriage = group(root)
  const saddleMesh = group(carriage)
  const cast = metal(0x2b323c, 0.48, 0.52)
  const turretOxide = metal(0x242a33, 0.58, 0.42)

  // Angled cross-slide & servo turret housing behind the BOT disk
  const slideBody = group(saddleMesh, 32, TOOL_REACH + 20, -145)
  slideBody.rotation.x = 0.48
  box(slideBody, cast, 220, 210, 185, 0, 20, -25, 8)
  box(slideBody, m.dark, 184, 48, 210, 0, 130, -30, 5)
  // Stainless X-axis way wiper shield
  box(slideBody, wayCoverMat, 196, 150, 10, 0, -25, 70, 2)
  batch(saddleMesh)

  // Turret spindle housing centered at (0, TOOL_REACH, 0) so active bottom station tip lands at (0, 0, 0)!
  const housing = group(carriage, 0, TOOL_REACH, 0)
  cylinder(housing, cast, TURRET_RADIUS - 10, 74, 0, 0, -96).rotation.x = Math.PI / 2
  batch(housing)

  // Indexing 12-station BOT Turret Disk (rotates around Z and pops out +7 mm along +Z during unclamp/index)
  const discPivot = group(carriage, 0, TOOL_REACH, 0)
  const discStatic = group(discPivot)

  // 12-sided blackened steel BOT turret plate (cylinder signature: r, h, x, y, z, bottom, n)
  const mainDisc = cylinder(discStatic, turretOxide, TURRET_RADIUS, 78, 0, 0, -18, TURRET_RADIUS, 12)
  mainDisc.rotation.x = Math.PI / 2
  // Front machined chamfer bevel
  cylinder(discStatic, m.gunmetal, TURRET_RADIUS - 12, 8, 0, 0, 24, TURRET_RADIUS - 4, 12).rotation.x =
    Math.PI / 2
  // Center Haas turret clamping cap + red trim ring + 6 socket cap bolts
  cylinder(discStatic, m.red, 58, 6, 0, 0, 28).rotation.x = Math.PI / 2
  cylinder(discStatic, m.satin, 54, 18, 0, 0, 36).rotation.x = Math.PI / 2
  for (let b = 0; b < 6; b++) {
    const ba = (b * Math.PI) / 3
    bolt(discStatic, Math.cos(ba) * 36, Math.sin(ba) * 36, 46, 4)
  }
  batch(discStatic)

  // Numbered 1..12 turret station dial decal on front face
  decal(discPivot, turretNumberDial(), TURRET_RADIUS * 1.92, TURRET_RADIUS * 1.92, 0, 0, 28.6)

  // Populate all 12 tool stations around the BOT disk
  ST10.tools.forEach((tool, idx) => {
    const station = group(discPivot)
    station.rotation.z = -idx * STATION_STEP
    const tipFrame = group(station, 0, -TOOL_REACH, 0)
    buildBotToolStation(tipFrame, tool)
  })

  // Brass Haas P-Coolant programmable nozzle & high-pressure coolant stream aimed at (0, 0, 0)
  const nozzle = group(carriage, -16, 68, 42)
  cylinder(nozzle, m.brass, 9, 18, 0, 0, 0).rotation.x = Math.PI / 2
  cylinder(nozzle, m.chrome, 4, 24, 6, -12, -8).rotation.z = 0.45
  const jetMat = new T.MeshBasicMaterial({ color: 0xd4eeff, transparent: true, opacity: 0.48 })
  // Stream from nozzle (-10, 56, 34) down to active insert tip (0, 0, 0)
  const jet = cylinder(carriage, jetMat, 1.8, 68, -5, 28, 17, 3.6, 12)
  jet.rotation.z = 0.16
  jet.rotation.x = -0.52
  jet.visible = false

  let displayedAngle = 0

  return {
    update(s: Controller, dt: number) {
      const p = s.physical
      const worldX = CHUCK_FACE_X + s.stock.blank.depth + p.z
      const worldY = CHUCK.spindleHeight + p.x
      carriage.position.set(worldX, worldY, 0)

      // Telescope Z-axis stainless way covers smoothly between headstock (-360) and carriage
      for (let i = 0; i < wayPanels.length; i++) {
        const f = (i + 0.5) / wayPanels.length
        wayPanels[i].position.x = -340 + (worldX + 420) * f
      }

      // Hirth coupling pop-out + bidirectional shortest-path turret rotation
      const targetIdx = (s.toolChange > 0 && s.segment?.tool ? s.segment.tool : s.modal.tool) - 1
      const targetAngle = targetIdx * STATION_STEP
      const delta = ((targetAngle - displayedAngle + Math.PI * 3) % (Math.PI * 2)) - Math.PI
      const step = Math.min(Math.abs(delta), Math.max(0.06, dt * 7.2))
      displayedAngle += Math.sign(delta) * step
      discPivot.rotation.z = displayedAngle
      // Pop out +7 mm along +Z while indexing, pull back to 0 when clamped on Hirth teeth
      const pop = s.toolChange > 0 ? Math.sin(Math.min(1, s.toolChange) * Math.PI) * 7 : Math.abs(delta) > 0.02 ? 5 : 0
      discPivot.position.z = pop

      jet.visible = s.modal.coolant && !s.toolChange
    },
  }
}
