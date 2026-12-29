export type Guide = [name: string, steps: [title: string, text: string][]][]
export const haasGuide: Guide = [
  [
    'Run a sample',
    [
      [
        'Start',
        'Press the play button at the bottom left or the green CYCLE START on the panel. The machine starts powered on and homed.',
      ],
      [
        'Pause',
        'FEED HOLD stops the feed while the spindle keeps turning. CYCLE START resumes and RESET cancels the program.',
      ],
      [
        'Emergency stop',
        'The red button also stops the spindle. Press it again to release it, then press RESET.',
      ],
      ['View', 'Drag to rotate, right-drag to pan and scroll to zoom. The view buttons restore the framing.'],
      [
        'Setup',
        'Open Setup in the 3D view, choose the size and material, then press Open vise and Replace and clamp. To keep the current part, press Close vise instead. Work zeros and tool offsets do not change.',
      ],
      [
        'Measuring',
        'While stopped, choose Top, press the ruler and select two points on the part. Positions are read from the top center of the original stock on a grid of 0.25 mm or finer.',
      ],
      ['Power cycle', 'After POWER OFF and POWER ON, close the door and home all axes with POWER UP.'],
      [
        'Start again',
        'RESET keeps the axis positions and the cut part. To start from scratch, choose Restore machine and workpiece in Settings.',
      ],
    ],
  ],
  [
    'Jog and offsets',
    [
      [
        'Manual feed',
        'Press HANDLE JOG, choose an axis with ±X, ±Y or ±Z and drag the handle. You can also hold an axis key.',
      ],
      [
        'Step size',
        'The four keys to the right of HANDLE JOG are 0.001, 0.01, 0.1 and 1 mm. JOG LOCK keeps an axis moving after you release its key. Press it again or FEED HOLD to stop.',
      ],
      [
        'Positions and offsets',
        'POSITION shows coordinates and OFFSET shows tool and work offsets. Select a cell, type a number and press ENTER. The initial G54 is the top center of the stock.',
      ],
      [
        'Cutter compensation',
        'The path uses Dia and the rightmost Wear of the D number given with G41 / G42. Sample O01004 uses the T03 values.',
      ],
      [
        'Measure',
        'Store the current position with PART ZERO SET on a work offset cell or TOOL OFFSET MEASURE on a tool offset. The real tool sizes are fixed.',
      ],
    ],
  ],
  [
    'Edit and MDI',
    [
      [
        'Program',
        'Click the file name at the bottom left to select, create or import a program and the pencil to edit it. Loading a program does not start it.',
      ],
      [
        'MDI',
        'Press MDI and type, for example, G90 G00 X20 Y10. ENTER adds the line, CYCLE START runs it and ERASE PROGRAM clears it.',
      ],
      [
        'EDIT',
        'Select a line with the cursor and type. INSERT adds a line after it, ALTER replaces it, DELETE removes it and UNDO restores it. MEMORY returns to operation.',
      ],
      [
        'Path check',
        'GRAPHICS then CYCLE START draws the path on the LCD. PROGRAM returns. SINGLE BLOCK steps one line at a time.',
      ],
      [
        'Storage',
        'Programs saved in the editor stay in browser local storage. Panel edits to samples and MDI are temporary.',
      ],
    ],
  ],
  [
    'Shortcuts',
    [
      ['Ctrl / ⌘ + Enter', 'CYCLE START'],
      ['Space', 'FEED HOLD (while running)'],
      ['Esc', 'RESET / close dialog'],
      ['Shift + Esc', 'Emergency stop'],
      ['↑ ↓ ← →', 'Move the cursor. In jog mode, move X / Y'],
      ['PageUp / PageDown', 'Change page. In jog mode, move Z'],
      ['F1 / F2', 'Program list / editor'],
      ['F3 / F4', 'Toolpath / enlarge screen'],
    ],
  ],
]
export const fanucGuide: Guide = [
  [
    'Run a sample',
    [
      [
        'Start',
        'Press the play button at the bottom left, or MEMORY and the green start button on the panel. The machine starts powered on and at the reference point.',
      ],
      [
        'Pause',
        'FEED HOLD stops the feed while the spindle keeps turning. CYCLE START resumes and RESET cancels the program. During rigid tapping the hold waits until the tap is out of the hole.',
      ],
      ['Emergency stop', 'Press the red button, press it again to release it, then press RESET.'],
      ['View', 'Drag to rotate, right-drag to pan and scroll to zoom. The view buttons restore the framing.'],
      [
        'Setup',
        'Open Setup in the 3D view, choose the size and material, then press Open vise and Replace and clamp. Work zeros and tool offsets do not change.',
      ],
      ['Reference return', 'Not needed after power on. To send an axis home, press REF, then +Z, +X or +Y.'],
      [
        'Start again',
        'RESET keeps the axis positions and the cut part. To start from scratch, choose Restore machine and workpiece in Settings.',
      ],
    ],
  ],
  [
    'Screens',
    [
      [
        'Soft keys',
        'POS, PROG, OFS/SET, SYSTEM, MESSAGE and GRAPH choose a screen. The five soft keys on the left choose the position display, the five on the right the pages of the screen. (OPRT) opens the operations and ◀ or ESC goes back.',
      ],
      [
        'Offsets',
        'OFS/SET then OFFSET. H geometry and wear are lengths. D geometry and wear are radii, not diameters. Type a value and press INPUT to set it or +INPUT to add to it.',
      ],
      [
        'Tool length',
        'In (OPRT), type Z and press INP.C. to copy the relative Z position into the selected cell.',
      ],
      [
        'Work zero',
        'OFS/SET then WORK. Select G54, type X0 and press MEASUR in (OPRT) to make the current position X0. EXT shifts every work zero. G54.1 P1 to P48 follow G59.',
      ],
      ['Relative position', 'POS then RELATIVE. In (OPRT), type X and press ORIGIN to make it zero.'],
      [
        'Alarms',
        'An alarm opens the MESSAGE screen. The number and the block show what stopped the program. Press RESET to clear it.',
      ],
    ],
  ],
  [
    'Program and MDI',
    [
      [
        'Edit by word',
        'Press EDIT. The yellow cursor marks one word. Type a word and press INSERT to add it after the cursor or ALTER to replace the word. DELETE removes it. End each block with EOB.',
      ],
      ['SHIFT', 'Each address key holds two characters. SHIFT selects the small one for the next key press.'],
      [
        'Programs',
        'In EDIT, type O and a number, then press INSERT to create a program or the down arrow to open it. DELETE erases it. FOLDER lists all programs.',
      ],
      ['MDI', 'Press MDI, type G91 G00 X10. then EOB, INSERT and CYCLE START.'],
      [
        'Decimal point',
        'X10. is 10 mm, but X10 is 0.010 mm. Set parameter 3401 bit 0 to 1 on the SYSTEM screen to read both as 10 mm.',
      ],
      [
        'Check',
        'GRAPH draws the path. START in (OPRT) runs it without moving the axes. S BLOCK stops after each block. DRY RUN, MC LOCK and Z LOCK also work.',
      ],
    ],
  ],
  [
    'Manual operation',
    [
      [
        'Handle',
        'Press JOG/H until the status line shows HND, choose the axis and ×1, ×10 or ×100, then drag or scroll the handwheel. One division is 0.001, 0.01 or 0.1 mm.',
      ],
      [
        'JOG and RAPID',
        'Hold an axis key. The right dial sets the feed from 0 to 2000 mm/min. The RAPID key switches to rapid traverse, and 1, 25, 50 and 100 % set its speed.',
      ],
      [
        'Overrides',
        'The left dial is for the spindle and the right one for the feed. Click the left or right half, or scroll, for 10 % steps.',
      ],
      ['Program protect', 'Turn the key switch to the left to block editing.'],
      [
        'Tool change',
        'In MDI, run T5 M06, or press the magazine keys − and + in a manual mode. The 21-pocket turret always returns a tool to its own pocket.',
      ],
    ],
  ],
  [
    'Shortcuts',
    [
      ['Ctrl / ⌘ + Enter', 'CYCLE START'],
      ['Space', 'FEED HOLD (while running)'],
      ['Esc', 'RESET / close dialog'],
      ['Shift + Esc', 'Emergency stop'],
      ['Enter / ;', 'INPUT or INSERT / EOB'],
      ['↑ ↓ ← →', 'Move the cursor. In JOG and RAPID, move X / Y'],
      ['PageUp / PageDown', 'Change page. In JOG and RAPID, move Z'],
      ['F1 / F2', 'Program list / editor'],
      ['F3 / F4', 'Toolpath / enlarge screen'],
    ],
  ],
]
export const st10Guide: Guide = [
  [
    'Run a sample',
    [
      [
        'Start',
        'Press the play button at the bottom left or CYCLE START on the panel. The lathe starts powered on and at machine zero, with a Ø60 mm aluminum bar 100 mm out of the jaws.',
      ],
      [
        'Diameters',
        'X is programmed and shown as a diameter. X0 is the spindle centerline and Z0 the front face of the bar. Z− goes to the chuck.',
      ],
      [
        'Pause',
        'FEED HOLD stops the feed while the spindle keeps turning. CYCLE START resumes and RESET cancels the program.',
      ],
      [
        'Emergency stop',
        'The red button also stops the spindle. Press it again to release it, then press RESET.',
      ],
      [
        'Measuring',
        'While stopped, choose Profile, press the ruler and select two points on the part to read diameters and Z positions.',
      ],
      [
        'Start again',
        'RESET keeps the axis positions and the cut part. To start from scratch, choose Restore machine and workpiece in Settings.',
      ],
    ],
  ],
  [
    'Chuck and tailstock',
    [
      [
        'Change the bar',
        'Open Setup, choose diameter, stick-out and material, then press Open chuck and Replace and clamp. For another stick-out, enter the Z shown there in the work offset.',
      ],
      [
        'Tailstock body',
        'It is moved and clamped by hand. Enter the distance from the jaw face to the live center in Setup and press Move and clamp.',
      ],
      [
        'Quill',
        'M21 advances the quill until it holds the part and M22 retracts it. The right half of the foot switch does the same. Hold a TS key to move it by hand. The travel is 95 mm.',
      ],
      ['Foot switch', 'In Overview, click the left treadle for the chuck and the right one for the quill.'],
    ],
  ],
  [
    'Turret and offsets',
    [
      [
        'Stations',
        'T01 turning, T02 finishing, T03 groove 3 mm, T04 thread, T05 center drill, T06 drill 12 mm, T07 drill 20 mm, T08 boring bar, T09 inside groove, T10 inside thread, T11 tap M14×2, T12 parting blade.',
      ],
      [
        'T words',
        'T0101 selects station 1 with offset 1 and T0100 cancels the offset. Move clear of the part, chuck and tailstock before the turret turns.',
      ],
      [
        'Manual feed',
        'Press HANDLE JOG, choose ±X or ±Z and drag the handle. The lathe has no Y axis. RAPID switches held axis keys to rapid speed and X/Z switches the handle between X and Z. TURRET FWD and REV index the turret.',
      ],
      [
        'Tool geometry',
        'OFFSET steps through tool geometry, tool wear and work offsets. For X, take a cut, type the measured diameter and press X DIAMETER MEASURE. For Z, touch the face and press Z FACE MEASURE.',
      ],
      [
        'Nose radius',
        'G41 and G42 use the radius and tip direction of the offset. Without them, tapers and arcs come out slightly wrong, as on a real lathe.',
      ],
    ],
  ],
  [
    'Programs',
    [
      [
        'Cycles',
        'G70 to G76 finish, rough, groove and thread. G81 to G85 drill, tap and bore on the centerline. G90, G92 and G94 are single turning, threading and facing cycles, so U and W are the incremental addresses.',
      ],
      [
        'Speed and feed',
        'G96 S is a surface speed in m/min, limited by G50 S. G97 S is in rpm. F is in mm per revolution with G99 and in mm/min with G98.',
      ],
      [
        'Subprograms',
        'M98 P1007 calls program O01007 from the list and M97 a line of the same program. M99 returns.',
      ],
      ...haasGuide[2][1],
    ],
  ],
  [
    'Shortcuts',
    haasGuide[3][1].map(([key, text]): [string, string] =>
      text.includes('X / Y') ? ['↑ ↓ / ← →', 'Move the cursor. In jog mode, move X / Z'] : [key, text],
    ),
  ],
]
