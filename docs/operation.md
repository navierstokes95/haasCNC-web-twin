# VF-2 operator guide and simulation limits

[Back to the README](../README.md) · [日本語の README](../README.ja.md) · [i-CUT 4000 with the FANUC-style control](fanuc-31i.md) · [ST-10 lathe](haas-st10.md)

This simulator is independently developed, unofficial training software. Haas Automation, Inc. has no affiliation with it and has not endorsed it. The [MIT License](../LICENSE), [trademark notice](../TRADEMARKS.md) and [third-party licenses](../public/third-party.txt) are also under **Guide → Licenses** in the web and single-file versions.

This guide explains how to operate the VF-2 in the simulator. It is not a procedure for a real machine. Key positions and names follow the [Haas control pendant pages](https://www.haascnc.com/service/online-operator-s-manuals/mill-operator-s-manual/mill---control-pendant.html), and the workflow follows [mill operation](https://www.haascnc.com/service/online-operator-s-manuals/mill-operator-s-manual/mill---operation.html).

## The virtual setup

- The table moves in X and Y and the spindle head moves in Z. When X increases, seen from the tool, the table moves left as seen from the front of the machine.
- Travel is X 762, Y 406 and Z 508 mm. The table is 914 × 368 mm. The spindle limit is 8,100 rpm, rapid is 25,400 mm/min, cutting feed is limited to 16,500 mm/min and there are 20 tools. See the [VF-2 specifications](https://www.haas.co.uk/machines/vf-2/).
- Machine zero is at the positive end of each axis, so travel is negative. Machine Z refers to the spindle nose, which is 610 mm above the table at machine zero.
- A 160 × 100 × 32 mm aluminum block is clamped in the vise, with its top assumed to be 144 mm above the table. G54 to G59 all start at the center of that top face: machine X −381, Y −203, Z −466 mm.
- At startup T01 and H01 are active and the tool tip is at G54 X 0, Y 0, Z 70 mm. The machine is powered on and homed, with the door closed and the spindle stopped, so a sample can run right away.

| Virtual tool | Type | Diameter | Gauge length |
| --- | --- | ---: | ---: |
| T01 | End mill | 12 mm | 100 mm |
| T02 | Drill | 8 mm | 120 mm |
| T03 | End mill | 6 mm | 96 mm |
| T04 | Ball end mill | 10 mm | 100 mm |

The other tools and initial values are in [machine.ts](../src/cnc/machine.ts). The offset table holds values in the control. The tools themselves have a fixed size, so changing an offset changes how the displayed position and the path relate to the real cutting edge.

## Replace the workpiece

1. Press **Setup** next to the view buttons. **Current workpiece** shows the material, size and removed volume of the mounted part.
2. Under **New workpiece**, enter the width X, depth Y and thickness Z in mm and choose aluminum, steel or brass. The drawing and the top center in the current work coordinates update as you type. **Default stock** only resets this form.
3. Press **Open vise → Replace and clamp**. New stock clears the previous cuts, measurement points and program progress. Axis positions, the mounted tool, the part count, programs, G54 to G59 and tool offsets stay as they are.
4. If needed, set the work zero with **OFFSET** on the pendant. The program coordinates are not scaled to the stock.

![Size of the replacement and its top center in the current coordinates](setup.png)

To clamp the same part again, press **Close vise**. The cuts remain, even if you typed a replacement. **Back to 3D view** discards the replacement and leaves the vise open. While the vise is open you cannot run a program, move an axis, turn the spindle or change a tool. You can still check a path with **GRAPHICS**.

### Thickness and work zero

The XY center of the part and the support 112 mm above the table never move. Changing the thickness from 32 to 40 mm moves the top from machine Z −466 to −458 mm. With the initial G54 the top is then at Z +8 mm. To make the new top Z 0, press **OFFSET**, open the work offsets, select Z of G54, type `-458` and press **ENTER**. Offsets never change the shape or position of the part.

The virtual vise accepts X 40 to 240, Y 30 to 140 and Z 20 to 80 mm in steps of 0.1 mm. The material changes the look of the part and chips. Cutting forces and conditions are not calculated.

### When you cannot replace it

**Setup** always opens. If a program is running it is held, and the dialog says why the stock cannot be replaced.

- Finish a held program or end it with **RESET** first. Replacing also needs the spindle, coolant and chip conveyor to be stopped, and Setup stops them after manual operation.
- If the tool would overlap the part or vise, clamp the current part, raise the tool with **HANDLE JOG** and **+Z**, then open Setup again. Neither the tool nor an axis moves by itself.
- With the power off, or in an emergency stop or alarm, see “Stops and recovery” below.

## 1. Operate while cutting

![Feed hold during a cut](cutting.png)

**MEMORY** selects program operation. **▶** at the bottom left also selects it, except in MDI and graphics. **CYCLE START** on the pendant follows the current mode. Selecting a file never starts it.

- **FEED HOLD** stops the feed and leaves the spindle and coolant as they are. **CYCLE START** continues. Leaving the browser tab also holds the program.
- **SINGLE BLOCK** stops after each NC block. All motions of one drilling block run together.
- **OPTION STOP** makes M01 stop. M00 always stops. Set **BLOCK DELETE** before starting to skip lines that begin with `/`.
- **OVERRIDES** changes the feed, spindle and rapid percentages. **HANDLE FEED** and **HANDLE SPINDLE** assign the handle to an override. The 0.25× to 20× at the top of the page is a playback speed.
- **GRAPHICS → CYCLE START** traces the XY path on the LCD without moving the axes or cutting. **PROGRAM** returns. In the 3D toolpath (**F3**), rapid is orange and cutting feed is blue.
- Starting from **Overview** zooms to the cut by default. Choose a view to stop the automatic camera. **Top** hides the head and tool changer and marks the tip and diameter with a red circle, except during a tool change.

`O01001.nc` from the initial state at 100% takes about 45.8 s of simulated time and removes about 27.26 cm³. This comes from path length, programmed speed, dwell and an assumed tool-change time. Acceleration, spindle run-up and look-ahead are not included.

### Measure after cutting

In **Top**, press the ruler and click point A, then point B on the part. You get XYZ of each point, the XY distance and ΔZ, the height of B minus the height of A. A third click starts again. Values refer to the top center of the original stock, whatever the offsets are. Work offsets and tool position do not change.

## 2. Move by hand

The function and jog keys follow a photo of a real Haas mill pendant. The photo does not show the right part of the keypad. Those keys follow photos of a Haas lathe pendant, with **ATC FWD / REV** in place of the turret keys. The A/C axis and the **CLNT** keys belong to options and only show that they are not fitted.

| Task | In this simulator |
| --- | --- |
| Home | After **POWER OFF → POWER ON**, close the door and press **POWER UP**. Wait until all axes are home. **ZERO RETURN → ALL** also homes them |
| Jog | The four keys right of **HANDLE JOG** select 0.001, 0.01, 0.1 or 1 mm. A short press of ±X, ±Y or ±Z moves one step and holding it moves continuously |
| Handle | Select an axis in **POSITION**, then scroll, drag or use − / + beside the handle. **JOG LOCK** keeps an axis moving after you release its key. Press it again or **FEED HOLD** to stop |
| Manual data input | In **MDI**, type for example `G90 G00 X20 Y10`, then **ENTER → CYCLE START**. Earlier lines run too. **ERASE PROGRAM** clears them |
| Tool change | **ATC FWD / ATC REV** selects the next or previous tool. Type `T03` and press **ATC FWD** to select T03. **TOOL RELEASE** removes the tool |
| Spindle and coolant | Type a speed and press **FWD / REV**. **STOP** stops it. **COOLANT** switches the coolant |

### Watch a tool change

Choose **Inside**, set the speed to **0.5×** and press **ATC FWD** to see T01 change to T02. The fork enters the groove of the holder, the head lifts, the carousel turns, the head takes the next tool and the carousel moves back to the left. Stop anywhere with **FEED HOLD** and continue with **CYCLE START**.

The shape approximates the Haas [20-pocket umbrella tool changer diagram](https://haascnc.com/content/dam/haascnc/en/service/diagrams/exploded-view-diagrams/umbrella-tool-changer---20-pocket---40-taper.pdf). Clearances and timing are values of this simulator.

### Set offsets

1. Press **OFFSET** and choose the tool or work tab. Click a cell or move to it with the arrow keys.
2. Type a number and press **ENTER** or **F1** to replace the value. Lengths, diameters, wear and coordinates are in mm.
3. Select an axis of a work offset and press **PART ZERO SET** to make the current position its zero. For Z the active tool length is subtracted.
4. **TOOL OFFSET MEASURE** stores the current machine Z minus the Z of the active work offset as the tool length. There is no probing.

`O01004.nc` shows cutter compensation. In **OFFSET → Tool Offsets**, change the Wear to the right of Dia for T03 and compare the path with **F3**. The compensation is half the sum of diameter and diameter wear of the D number. The tool length is the sum of Length and the Wear next to it.

## 3. Manage programs

Click the file name at the bottom left or press **F1** to select, create or import a program. Use the pencil or **F2** to edit. The editor checks the syntax and travel and selects the line of an error when you click it. You can save an unfinished file. It is checked again before it runs.

- UTF-8 text up to 512 KiB, with the extensions `.nc`, `.tap`, `.cnc`, `.ngc`, `.gcode` and `.txt`.
- In **LIST PROGRAM**, choose with the arrows and press **SELECT PROGRAM**. In **EDIT**, **INSERT** adds a line after the current one, **ALTER** replaces it, **DELETE** removes it and **UNDO** restores the last edit.
- Saving a sample in the editor makes a copy. Your files stay in the local storage of the browser. Private windows and the single-file version depend on the browser settings. Panel edits to samples, MDI, axis positions, offsets and cuts reset when you reload.
- You can delete saved programs from the list. Programs are never sent to an outside service or a real machine.

## 4. Stops and recovery

| State | Recovery |
| --- | --- |
| Door opened | Feed, spindle and coolant stop. Press **CYCLE START** after the door has closed fully. Nothing restarts by itself |
| Emergency stop | Release the red button, then press **RESET**. After switching the power off and on you must also home the axes |
| Alarm | Read the cause and line in **ALARMS** and press **RESET**. Correct the code or offset before running again |
| Stopped halfway | **RESET** ends the program. Axis positions, the mounted tool, offsets and cuts remain |
| New stock | **Setup → Open vise → Replace and clamp**. Work zeros and tool offsets remain |
| Start over | Clear any stop or alarm, press **RESET**, then **Settings → Restore machine and workpiece**. Axes, tool, offsets, part count, vise and stock are reset. Programs and MDI remain |

## 5. Supported NC codes

A partial implementation based on the Haas [G-code pages](https://www.haascnc.com/service/online-operator-s-manuals/mill-operator-s-manual/mill---g-codes.html) and the [NGC mill operator's manual](https://www.haascnc.com/content/dam/haascnc/en/service/manual/operator/english---mill-ngc---operator%27s-manual---2025.pdf). One block per line with at most one M code. Comments in parentheses and text after a semicolon are ignored. A leading O number, N numbers and a single % are accepted.

| Code | Scope |
| --- | --- |
| G00 / G01 | Rapid and linear interpolation, feed per minute (G94) |
| G02 / G03 | Clockwise and counterclockwise arcs in G17, G18 and G19, IJK from the start point, positive and negative R, full circles and helices |
| G04 | An integer P is in milliseconds, a P with a decimal point in seconds |
| G20 / G21 | Inch and mm input. Internal coordinates, screens and offsets stay in mm |
| G28 / G53 | Home through an intermediate point, machine coordinates for one block |
| G40 / G41 / G42 | Cutter compensation off, left, right. D01 to D20, G17 at constant Z, G01 for entry and exit, lines and arcs only |
| G43 / G49 | Tool length compensation with an H number, and cancel. A tool change selects the H number of the tool |
| G54 to G59 | Separate work coordinate systems |
| G80 / G81 / G82 / G83 | Cancel, drill, drill with dwell and peck drill with Q along Z in G17, with G98, G99 and L |
| G90 / G91 | Absolute and incremental |
| M00 / M01 / M02 / M30 | Stop, optional stop, end |
| M03 / M04 / M05 | Spindle forward, reverse, stop. S is in rpm |
| M06 / M08 / M09 | Tool change with a T number, coolant on, off |

Cutter compensation trims inside corners at the intersection and joins outside corners with an arc. An entry or exit shorter than the offset, or an inside arc the tool does not fit into, raises an alarm. Close every compensated section with G40 in the same program. Self-intersection of the whole path and the look-ahead settings of a real control are not reproduced.

## 6. Limits of the model

- The enclosure, vise and tool changer approximate published information. Clearances between parts and the exact shape at the end of travel are not guaranteed. Rotary axes, extra coolant and options have no function. **RECOVER** opens the diagnostic display.
- The part is a height field with a grid of at most 0.25 mm in X and Y, adjusted so that grid points lie on the edges and the center. Flat, drill and ball tips sweep it. Undercuts, deflection, wear, forces, heat and the physics of chips and coolant are not modeled.
- Travel is checked before the start. While running, the simulator detects entering the material in rapid or with a stopped spindle, and contact with simplified vise and table zones. There is no collision check for the holder or the whole machine, and none in GRAPHICS.
- On the VF-2, macros, variables, subprograms, tapping, probing, program chaining and the full settings and alarm numbers of a real machine are not supported. Unsupported codes are reported on their line. The [i-CUT 4000](fanuc-31i.md) supports subprograms and rigid tapping, and the [ST-10](haas-st10.md) subprograms and tapping on the centerline.
