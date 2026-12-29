import { LATHE } from '../../cnc/machine'

// The layout drawing measures along the front from the left edge of the door
// opening. The scene is centered on that opening: its X is 300 mm less.
// Z is 0 at the spindle and points to the operator; the front is at 307 mm.
export const OPENING_X = -300
export const OPENING = { width: 592, sill: 680, height: 915 }
export const FRONT_Z = 307
// The bulkhead is 16 mm to the left of the opening, measured on page 3.
export const BULKHEAD_X = OPENING_X - 16
export const JAW_X = BULKHEAD_X + LATHE.jawFace
// Tilt of the X axis. The local Y axis of a tilted group points up and back.
export const TILT = -LATHE.slant
