# ST-10 lathe

[Back to the README](../README.md) · [VF-2 operator guide](operation.md)

This is an independent training simulator. Haas Automation, Inc. has no affiliation with it and has not endorsed it. It contains no Haas software. **Never use it to prove a program or a procedure for a real machine.**

The model is a two-axis ST-10 with the 12-station bolt-on (BOT) turret, static tools and the optional tailstock with a hydraulic quill. Live tools, a sub-spindle, a bar feeder, a tool probe and macros are not simulated.

## What is based on what

Sources:

- **Drawing:** [Haas ST-10/15 machine layout drawing](https://haascnc.com/content/dam/haascnc/pdp_feed/mld/st-10_st-15_mld_12_2024.pdf) of 12/20/2024. It states a tolerance of 13 mm for itself.
- **Listing:** a [third-party specification listing](https://machinetoolindex.com/machines/haas-st-10). The Haas product page could not be read automatically, so these values were not compared with it.
- **Manual:** two workbooks of a Haas distributor, [Lathe Programming 2026](https://productivity.com/wp-content/uploads/2026/03/Lathe-Programming-2026.pdf) and [NGC Lathe Operator 2022](https://www.productivity.com/wp-content/uploads/2022/08/Haas-NGC-Lathe-Operator-with-VPS-8-2022.pdf).

| Item | Value | Source |
| --- | --- | --- |
| Travel X / Z | 200 / 406 mm | Listing, drawing |
| Rapid | 30.5 m/min | Listing |
| Spindle | 6,000 rpm, 11.2 kW, 102 N·m, A2-5 nose | Listing |
| Chuck | 165 mm, 44 mm bar capacity | Listing |
| Largest turning diameter | 305 mm with the BOT turret | Listing |
| Spindle height | 991 mm above the floor | Drawing p. 3 |
| Bulkhead to spindle face, chuck face, jaw face | 46, 137 and 169 mm | Drawing p. 4 |
| Bulkhead to the tool tip at Z home | 477 mm | Drawing p. 4 |
| X home to the centerline | 152 mm for turning tools, 185 mm for the bore of an ID holder | Drawing p. 4 |
| X slide | 45°, turret above and behind the spindle | Measured on drawing p. 7 |
| Turret | 332 mm across the flats, 84 mm thick, axis parallel to the spindle | Measured on drawing p. 4 |
| Station numbers | Counterclockwise, seen from the chuck | Drawing p. 4 |
| Door opening | 592 × 915 mm, sill at 680 mm, opens to the left | Drawing p. 3 |
| Outline of the enclosure and chip conveyor | 1,842 mm high, 3,437 mm wide with the conveyor | Traced from drawing p. 1 and 3 |
| Tailstock | Body moved by hand over 508 mm, 95 mm hydraulic quill | Listing, manual |

**Assumptions.** No source was found for these values:

| Item | Value used |
| --- | --- |
| Position of the turret center | 376.4 mm above the centerline at X home. The OD and ID views of the drawing place the disc about 26 mm apart, so it is set from the ID view |
| Position of the bulkhead | 16 mm to the left of the door opening |
| Cutting feed limit | 15,000 mm/min |
| Turret index time | 0.5 s to unclamp and clamp and 0.1 s per station |
| Quill time for M21 and M22 | 2.5 s |
| Reversal at the bottom of a tapped hole | 0.2 s |
| Spindle acceleration | Not modeled. The speed changes at once |
| Peck retract (setting 22), rough retract (setting 287) | 1 mm each |
| Thread finish allowance (setting 86), minimum thread cut (setting 99) | 0.05 and 0.03 mm on the radius |
| Tool set, inserts and holders in the turret | See below |
| Sizes of the jaws, live center, quill, tailstock casting and spindle cover | Typical shapes |
| Cutting force for the load meter | 800 N/mm² for aluminum, 2,100 for steel, 900 for brass |
| Working area behind the door, foot switch, colors and small parts | Approximation from the drawing |

## Coordinates

- X is programmed and displayed as a **diameter**. X0 is the spindle centerline. Z increases away from the chuck.
- Machine zero is at the end of the travel away from the part, so machine positions are negative.
- **G54 to G59 stay at X0 Z0.** The tool geometry holds the machine position at which each tool touches the centerline and the front face. It is preset for the default bar, Ø60 mm with 100 mm out of the jaws.
- For a bar with another stick-out, enter the Z value shown in **Setup** in the work offset, or measure the tools again.

## Turret

| Station | Tool | Nose radius | Tip | Cuts |
| --- | --- | --- | --- | --- |
| T01 | OD turning, 80° insert | 0.8 mm | 3 | Outside, faces |
| T02 | OD finishing, 35° insert | 0.4 mm | 3 | Outside, falling contours |
| T03 | OD groove, 3 mm | 0.2 mm | 3 | Z refers to the left edge |
| T04 | OD thread, 60° | – | 8 | Outside threads |
| T05 | Center drill | – | 7 | On the centerline |
| T06 | Drill 12 mm | – | 7 | On the centerline |
| T07 | Drill 20 mm | – | 7 | On the centerline |
| T08 | Boring bar | 0.4 mm | 2 | Bores from 20 mm |
| T09 | ID groove, 2.5 mm | 0.2 mm | 2 | Z refers to the left edge |
| T10 | ID thread, 60° | – | 6 | Inside threads |
| T11 | Tap M14 × 2 | – | 7 | After the 12 mm drill |
| T12 | Parting blade, 3 mm | 0.15 mm | 3 | Z refers to the left edge |

Tnnoo selects the station and the offset, for example T0101. T0100 cancels the offset. The turret takes the shorter way. Index it only where all tools clear the part, chuck and tailstock. Long drills also reach the headstock from the other side of the turret when Z is far to the left.

## Offsets

**OFFSET** steps through **Tool Geometry** (X, Z, radius, tip direction), **Tool Wear** and **Work Offsets**. X values are diameters.

- **X DIAMETER MEASURE:** take a cut, leave X where it is, measure the diameter, type it and press the key. The X geometry of the active offset is set.
- **Z FACE MEASURE:** touch the face with the tool and press the key. On the work page it sets the work zero instead.
- Radius and tip direction are used by G41 and G42 only. The tool itself keeps its real size, so a wrong value cuts a wrong contour.

## Chuck and tailstock

- **Setup** opens and closes the chuck and changes the bar: Ø20 to 150 mm, 40 to 250 mm out of the jaws. M10 clamps and M11 unclamps. M11 stops the spindle first.
- The tailstock body is moved by hand, in **Setup**: 145 to 653 mm from the jaw face to the live center.
- The quill moves up to 95 mm. **M21** advances it until it holds the part and **M22** retracts it. The right half of the foot switch and the **TS** keys do the same by hand.
- The quill stops at the part. If the part is out of reach, it runs to the end without holding.

## Supported codes

One block per line. A block may hold several G codes of different groups and one M code. Comments stand in parentheses.

| Code | Scope |
| --- | --- |
| G00, G01 | Rapid and feed. In G00 each axis moves at full speed, so the path is usually not straight |
| G02, G03 | Arcs with I and K or R |
| ,C  ,R | Chamfer and corner radius between two straight moves. I and K also cut a chamfer at a 90° corner |
| G04 | Dwell, P |
| G10 | Set offsets with L2, L10 and L11 |
| G18, G20, G21, G28, G53 | Plane, inch, mm, machine zero, machine positions. X in G53 is a diameter |
| G32 | Thread path |
| G40, G41, G42 | Tool nose compensation off, left and right |
| G50, G96, G97 | Highest speed, constant surface speed, constant rpm |
| G54 to G59 | Work offsets |
| G70 to G73 | Finish, rough along Z, rough along X, repeat the pattern. G71 and G72 work outside and inside. A P block with X and Z allows pockets (Type II) |
| G74, G75 | Peck on the face, peck grooving |
| G76 | Threading with K, D, A, I and P1 to P4 |
| G80 to G85 | Cancel, drill, spot drill, peck drill, tap and bore on the centerline |
| G90, G92, G94 | Single turning, threading and facing cycles |
| G98, G99 | Feed per minute, feed per revolution |
| M00 to M05, M08, M09, M30 | Stops, spindle, coolant, end |
| M10, M11, M21, M22 | Chuck and quill |
| M23, M24 | Thread chamfer on and off |
| M97, M98, M99 | Local subprogram, subprogram from the program list, return |

U and W are incremental X and Z. G90 is a turning cycle here, not absolute programming.

## Samples

| Program | What to watch for |
| --- | --- |
| [O01001](../examples/st10/O01001.nc) | Stepped shaft with G71, G70 and G42 |
| [O01002](../examples/st10/O01002.nc) | Pin with a thread relief and an M24 × 2 thread, G76 |
| [O01003](../examples/st10/O01003.nc) | Bushing: center drill, two drills, boring with G71 and G41 |
| [O01004](../examples/st10/O01004.nc) | Tapered nozzle, parted off |
| [O01005](../examples/st10/O01005.nc) | Tapped end with G83 and G84 |
| [O01006](../examples/st10/O01006.nc) | Grooves with subprogram [O01007](../examples/st10/O01007.nc) |

## Limits of the model

- The part is a body of revolution in slices of 0.2 mm. The real nose radius and lead and trail angles of the insert cut it. Threads are stored as crest and root and drawn as a groove.
- The simulator detects rapid moves into the part, cutting with a stopped spindle or in the wrong direction, a tool body rubbing on the part, and contact of the turret, holders and tools with the part, chuck, jaws, headstock and tailstock, also while the turret indexes. Holders are simplified boxes.
- The load meter compares the removal rate with the spindle power and torque. It does not stop the machine. Vibration, deflection, wear, heat and chip breaking are not modeled.
- A parted piece falls into the chip pan and disappears with the next bar.
