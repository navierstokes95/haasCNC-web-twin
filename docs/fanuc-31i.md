# i-CUT 4000 with a FANUC 31i-B Plus style control

[Back to the README](../README.md) · [VF-2 operator guide](operation.md)

This is an independent training simulator. Hyundai WIA and FANUC have no affiliation with it and have not endorsed it. It contains no FANUC software. **Never use it to prove a program or a procedure for a real machine.**

## What is based on what

> **Control model.** Photos of a real i-CUT 4000 show a *Series 31i-MODEL B Plus*, and the display and keys here follow them. The Hyundai WIA brochure (October 2022) lists a *FANUC 0i Plus* and a *FANUC i Series – Smart Plus* instead, so other machines of this type can differ.

| Item | Value | Source |
| --- | --- | --- |
| Travel X / Y / Z | 550 / 400 / 300 mm | Brochure |
| Table | 650 × 400 mm | Brochure |
| Spindle nose to table | 200 to 500 mm | Brochure |
| Spindle | 12,000 rpm, BBT30, direct drive | Brochure |
| Rapid | 56 m/min on all axes | Brochure |
| Tools | 21, turret, fixed pockets, up to Ø80 × 240 mm | Brochure |
| Tool change | 1.0 s tool to tool | Brochure |
| Overrides | Feed 0 to 200 %, spindle 0 to 150 % in 10 % steps, rapid 1 / 25 / 50 / 100 % | Brochure |
| Manual feed | Jog 0 to 2,000 mm/min, handle ×1 / ×10 / ×100 | Brochure |
| Offsets | 400 pairs, geometry and wear for H and D, G54.1 P1 to P48 | Brochure |
| Outside dimensions | 1,640 × 2,027 × 2,655 mm | Brochure |
| Cutting feed limit | 20,000 mm/min | **Assumption** |
| T-slots | 3 slots of 14 mm, 125 mm apart | **Assumption** |
| Table height | 820 mm | **Estimate**, scaled from the dimension drawing |
| Tools in the turret, vise and stock | See below | **Assumption** |
| Turret swing, clearances, door and panel lines | — | **Approximation** from pictures |

The tool change always takes 1.0 s, whatever the distance between the pockets. The vise is the same as on the VF-2.

| Tool | Type | Tool | Type | Tool | Type |
| --- | --- | --- | --- | --- | --- |
| T01 | End mill Ø12 | T08 | Tap M8 × 1.25 | T15 | Tap M5 × 0.8 |
| T02 | Drill Ø8 | T09 | End mill Ø16 | T16 | Drill Ø8.5 |
| T03 | End mill Ø6 | T10 | Drill Ø10 | T17 | Tap M10 × 1.5 |
| T04 | Ball Ø10 | T11 | End mill Ø20 | T18 | Drill Ø3.3 |
| T05 | Drill Ø5 | T12 | End mill Ø8 | T19 | Tap M4 × 0.7 |
| T06 | Tap M6 × 1 | T13 | End mill Ø10 | T20 | Ball Ø6 |
| T07 | Drill Ø6.8 | T14 | Drill Ø4.2 | T21 | End mill Ø4 |

## Operator panel

The display, MDI unit and operator panel follow photos of a real machine. There they are stacked in one tall cabinet. On the computer screen the operator panel stands beside the other two, and the 3D machine shows the real arrangement.

**MDI unit.** The key positions come from the photos. The legends of the first two rows (O N G P 7 8 9, X Y Z Q 4 5 6), RESET, ESC, ALTER, INSERT, HELP and PAGE ↑ are readable there. **The other legends are assumed:** the letters from the third row down, the signs, TAB, SHIFT, CTRL, ALT, CAN, DELETE, INPUT, the key that changes the screen half, and the order of the function keys.

**Operator panel.** The key blocks, the red key, the two square buttons, the power buttons, the tool number, the dials and the key switch are where the photo shows them. **No key legend is readable, so every assignment is assumed:**

- Modes: EDIT, MDI, MEM, HANDLE, JOG, RAPID, ZERO RTN
- Switches: SBK (single block), BDT (block skip), OPT STOP, DRY RUN, M/C LOCK, Z LOCK, WORK LIGHT
- Machine: SP CW, SP STOP, SP CCW, COOLANT, CHIP CONV
- Rapid: RAPID F1, 25, 50, 100
- START and HOLD as the square buttons, I and O as power on and off
- The right dial, which a hand covers in the photo, as the spindle override
- Blank keys, including the red one, exist on the machine but have no function here.

**Handle unit.** The handwheel with its axis and step switches is a separate unit on a cable. Its emergency stop button is only drawn on the 3D machine.

## Screens

The left half shows the position and the right half the selected function. Each half has five soft keys on the touch screen. **(OPRT)** opens the operations of the right half and **◀** or **ESC** goes back. The key with the divided rectangle switches between the position half and the last screen. G codes that the simulator does not process, such as G160 and G80.5, always show their cancelled state, and the load (LM) and tolerance values stay at 0.

| Key | Pages | Operations |
| --- | --- | --- |
| POS | ABSOLUTE, RELATIVE, ALL, HANDLE, MONITOR | Preset or clear the relative position |
| PROG | PROGRAM (MDI), FOLDER, NEXT, CHECK | Search, rewind, undo, editor, import, delete |
| OFS/SET | OFFSET, SETTING, WORK | NO.SRH, INP.C., MEASUR, +INPUT, INPUT |
| SYSTEM | PARAM, DGNOS | Search and input |
| MESSAGE | ALARM, MSG, HISTORY | Clear the history |
| GRAPH | GRAPH | Draw without moving the axes |

CTRL, ALT, the key with nine squares and CUSTOM have no function in the simulator.

### Edit a program

1. Press **EDIT** and **PROG**. The yellow cursor marks a word.
2. Type a word. **INSERT** adds it after the cursor, **ALTER** replaces the word at the cursor and **DELETE** removes it.
3. End a block with **EOB**. If your text ends with EOB, the next words start a new block.
4. To create a program type `O77` and press **INSERT**. To open one type its number and press the down arrow. To delete one type its number and press **DELETE**.

**SHIFT** selects the small character of the next key. On a computer keyboard you can type directly. `;` is EOB and **Enter** presses INSERT or INPUT.

### Set offsets

- **Tool length:** OFS/SET, **OFFSET**, column H GEOM. Type `100.` and press **INPUT**. `-0.05` and **+INPUT** adds to the value.
- **Radius:** the D columns hold a **radius**. For a 16 mm end mill enter `8.`. This differs from the diameter on the VF-2.
- **Work zero:** **WORK**, select G54, type `X0`, open **(OPRT)** and press **MEASUR**. The current X becomes 0.
- **EXT** shifts all work coordinate systems. G54.1 P1 follows G59.

A number without a decimal point is in units of 0.001 mm on these screens too.

## Program input

**`X10.` is 10 mm. `X10` is 0.010 mm.** This is the most common surprise when coming from another control. For calculator-style input, select MDI, set **PARAMETER WRITE** to 1 on the SETTING page and set parameter **3401#0** to 1 on the SYSTEM screen. F, S, T, H, D and other counts are read as they are written.

A program in memory must end with M02, M30 or M99. Memory operation starts at the cursor. **RESET** goes back to the start.

### G codes

| Code | Scope |
| --- | --- |
| G00, G01, G02, G03 | Rapid, linear, arcs in G17, G18, G19 with IJK or R, helices |
| G04 | Dwell. X in seconds, P in milliseconds |
| G09, G61, G64 | Accepted and shown. There is no acceleration model, so they do not change the motion |
| G10 | L2 (EXT, G54 to G59), L20 (G54.1), L10 to L13 (H and D geometry and wear). Applied when the block runs |
| G17, G18, G19, G20, G21 | Plane, inch and mm input |
| G28, G30, G53 | Reference points and machine coordinates. G53 needs G90 |
| G40, G41, G42 | Cutter compensation with D in G17 |
| G43, G44, G49 | Tool length compensation with H |
| G52, G54 to G59, G54.1 P1 to P48 | Local and work coordinate systems |
| G73, G74, G76, G80 to G86, G89 | Drilling, tapping and boring cycles with G98, G99 and K (or L) repeats |
| G90, G91, G94, G95 | Absolute, incremental, feed per minute and per revolution |

G11, G15, G50, G50.1, G67 and G69 are accepted as cancel codes. **Not simulated:** macro B (`#`, IF, WHILE, G65, G66), rotation G68, scaling G51, polar G16, G87, G88, peck tapping, skip and probing.

### M codes

M00, M01, M02, M30, M03, M04, M05, M06, M07, M08, M09, M19, M29, M98 and M99. M07 behaves like M08. Subprograms nest 10 deep. `M98 P100 L4` and `M98 P40100` both run O100 four times. `M99 P50` returns to N50. M99 in a main program repeats it.

### Differences from the VF-2 in this simulator

- M06 does not select an H number. Program `G43 H__` after each tool change.
- G43 or G49 alone moves nothing. The length takes effect with the next Z.
- RESET and M30 cancel the tool length, G52 and cycles and return to G54.
- An alarm comes up when the program reaches the bad block. Blocks before it are executed.
- Single block stops after an NC block, not at each step of a drilling cycle.
- Fixed values: 1 mm clearance in G73 and G83, and the shift of G76 is towards +X.

### Rigid tapping

Program `M29 S1000`, then G84 or G74. With G95, F is the pitch. With G94, F is pitch × speed. The simulator checks that the tool in the spindle is a tap and that the pitch matches. Overrides have no effect during a tap, and FEED HOLD waits until the tap has left the hole.

## Alarms

> The alarm numbers and texts are written from general knowledge of the FANUC 30i/31i family. We could **not** check them against the operator's manual (B-64484EN). The same applies to the parameter and diagnosis numbers. Look them up in the manual of your machine.

`PS` alarms are program errors, `OT` alarms are overtravel and `SW` is the parameter switch. Messages that begin with `SIM` belong to this simulator, for example a collision with the vise or a code that is not simulated. The full list is in [alarms.ts](../src/fanuc/alarms.ts).

The machine starts without a reference return because it is assumed to have absolute encoders.

## Samples

| Program | What to watch for |
| --- | --- |
| [O0001](../examples/icut4000/O0001.nc) | Pocket with T01, then four holes with G83 and T02 |
| [O0002](../examples/icut4000/O0002.nc) | Drill with G73, then rigid tapping M6 × 1 with M29 and G84 |
| [O0003](../examples/icut4000/O0003.nc) | Two nested subprograms at two G54.1 work zeros, which G10 L20 sets first |
| [O0004](../examples/icut4000/O0004.nc) | G41 D09. Change the D wear of offset 009 to change the size of the island |

O1000 and O1001 are the subprograms of O0003.

The limits of the workpiece and collision model are the same as in the [VF-2 guide](operation.md#6-limits-of-the-model). The turret, holder and enclosure are not part of the collision check.
