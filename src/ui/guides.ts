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
        'The four keys to the right of HANDLE JOG are 0.001, 0.01, 0.1 and 1 mm. RAPID in the middle of the axis keys switches held keys to rapid speed. X/Z switches the handle between X and Z.',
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
        'Store the current position with X DIAMETER MEASURE on a work offset cell of any axis or Z FACE MEASURE on a tool offset. The real tool sizes are fixed.',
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
    'Run a lathe sample',
    [
      [
        'Start',
        'Press the play button at the bottom left or CYCLE START on the panel. The ST-10 starts powered on and homed with a Ø60 × 100 mm aluminum bar clamped in the 3-jaw chuck.',
      ],
      [
        'Diameter Mode',
        'X coordinates are programmed and displayed in Diameter (Ø mm), with X0 on the spindle centerline and Z0 at the front face of the bar stock (-Z toward the chuck).',
      ],
      [
        'Canned Cycles',
        'Supports G71/G70 OD & ID rough/finish, G72 face roughing, G74 peck drilling, G75 grooving/parting, G76 multi-pass threading, G96/G50 Constant Surface Speed, and T0101–T1212 turret indexing.',
      ],
      [
        'Setup & Chuck',
        'Open Setup in the 3D view, press Open chuck, adjust bar diameter (20–150 mm), stickout (40–220 mm) and material, then press Replace and clamp.',
      ],
      [
        'Inspect',
        'While stopped, choose Profile view (Top button) to inspect the turned diameters and lengths along Z.',
      ],
    ],
  ],
  [
    'Turret & Jogging',
    [
      [
        '12-Station Turret',
        'T0101 OD Rough, T0202 OD Finish, T0303 OD Groove, T0404 OD Thread, T0505 Center Drill, T0606 Ø12 Drill, T0707 Ø20 Drill, T0808 Boring Bar, T1212 Parting Blade.',
      ],
      [
        'Manual Jog',
        'Press HANDLE JOG and use ±X or ±Z (Y is disabled on the 2-axis ST-10). Incremental U/W moves are supported in MDI and programs.',
      ],
    ],
  ],
]
