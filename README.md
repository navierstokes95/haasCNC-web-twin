# VF-2, i-CUT 4000 and ST-10 Simulator

**English** · [日本語](README.ja.md)

**[Open the simulator](https://haasvf2-web.vercel.app/)** · [VF-2 guide](docs/operation.md) · [i-CUT 4000 / FANUC guide](docs/fanuc-31i.md) · [ST-10 lathe guide](docs/haas-st10.md) · [License](#license-and-reuse)

This independent, unofficial simulator models two three-axis vertical machining centers and a two-axis lathe in your browser. Haas Automation, Inc., Hyundai WIA and FANUC have no affiliation with the project and have not sponsored or endorsed it.

| Machine | Control |
| --- | --- |
| Haas VF-2 | Haas-style mill pendant, with function and jog keys from a photo |
| Hyundai WIA i-CUT 4000 | FANUC Series 31i-B Plus style display, MDI keys and operator panel |
| Haas ST-10 | Haas-style lathe pendant from photos, with lathe offsets, cycles and tailstock keys |

Choose the machine from its name at the top left, or open the simulator with `?machine=icut4000` or `?machine=st10`. Each machine keeps its own programs. You cannot switch while a program is running or held.

> The display, MDI keys and operator panel follow photos of a real i-CUT 4000 with a Series 31i-MODEL B Plus, key by key. Some of the keys are not simulated. See [what is based on what](docs/fanuc-31i.md#what-is-based-on-what).

A virtual CNC controller connects the control panel, jog handle, and NC programs to a Three.js model of the machine and workpiece. Follow the active block and coordinates on the LCD as the table moves, the spindle turns, and each tool cuts the workpiece.

![VF-2 machine and control pendant at startup](docs/simulator.png)

![i-CUT 4000 with the FANUC-style display and operator panel](docs/icut-4000.png)

**For learning and visualization only.** This independent project contains no official Haas or FANUC software or machine firmware. NC command support and collision detection are limited. FANUC alarm texts, parameter numbers and some panel labels are unverified. Do not use the simulator to operate a real machine or verify a program, cutting conditions, or machine safety. The examples are designed for the simulator’s default setup.

## Run your first program

Use a browser with WebGL 2 support. For offline use, open `VF-2-Simulator.html` directly in your browser. The standalone file needs no server or internet connection. To run from source, see [Development](#development).

The simulator starts powered on and homed, with a 160 × 100 × 32 mm aluminum block in the vise. These steps use the VF-2. On the i-CUT 4000, run `O0001.nc` in the same way.

1. Press the green **▶** button at the bottom left or **CYCLE START** on the pendant to run `O01001.nc`.
2. The camera moves to the tool tip. Press **FEED HOLD** to pause the feed and inspect the spindle and active block. Press **CYCLE START** to resume. Use the speed multiplier at the top right to change playback speed.
3. Watch T01 mill a pocket. The machine then switches to T02 and drills a hole at each corner.
4. When the program finishes, select **Top** and click the ruler icon. Click the pocket floor, then the uncut top surface. The readout should show a height difference of **5.00 mm**.

![Measuring the height difference between the pocket floor and the uncut surface](docs/measurement.png)

## Replace the stock

1. Open **Setup** next to the camera controls in the 3D view.
2. Enter the width (X), depth (Y), and thickness (Z) in millimeters and choose a material. To start with a fresh block of the same size and material, keep the current values.
3. Select **Open vise**, then **Replace and clamp**. This clears the previous cuts, measurement points, and program progress. To keep the current workpiece and its cuts, select **Close vise** instead.

**Replacing the stock preserves G54–G59 work offsets and tool offsets.** If you change the thickness, check the Z coordinate of the top center in **Setup**. For example, increasing the thickness from 32 to 40 mm puts the new top surface at Z +8 mm in the original G54 coordinate system. Use **OFFSET** on the pendant to adjust the work origin. The programmed toolpath keeps its original dimensions.

[Stock replacement and worked example](docs/operation.md#replace-the-workpiece)

## Controls

The pendant keys below are those of the VF-2. The [FANUC guide](docs/fanuc-31i.md#operator-panel) covers the i-CUT 4000.

| Task | How to do it |
| --- | --- |
| Change the view | Choose **Overview**, **Inside**, **Cutting**, or **Top**. Drag to rotate, right-drag to pan, and scroll or pinch to zoom. |
| Change the stock | Use **Setup** in the 3D view to set dimensions, choose a material, and operate the vise. |
| Enlarge the pendant | Click the expand button at the top right of the LCD, the keyboard icon in the 3D view, or the display or keys on the 3D machine. |
| Manage programs | Click the filename at the bottom left to select, create, or import a program. Click the pencil to edit it. You can also drop a supported NC text file into the simulator. |
| Jog or enter commands | Press **HANDLE JOG**, select an axis and increment, then drag the handle. In **MDI**, type a command and press **ENTER** to add a line. |
| View positions and set offsets | Press **POSITION** to cycle through coordinate displays. Press **OFFSET** to switch between tool and work offsets. Select a cell, enter a value, and press **ENTER**. |
| Preview a toolpath | Press **GRAPHICS**, then **CYCLE START** to preview the program on the LCD without moving the virtual axes. Press **F3** to toggle the 3D toolpath. |
| Pause, resume, or cancel | Press **Space** to hold the feed, **Ctrl + Enter** or **⌘ + Enter** to start or resume, and **Esc** to cancel or close a dialog. |
| Trigger an emergency stop | Press the red **EMERGENCY STOP** button or **Shift + Esc**. Press the virtual button again to release it, then press **RESET**. |

The [VF-2 guide](docs/operation.md) covers power-up, homing, offsets, MDI, alarm recovery, supported commands, and simulation limits. You can also open **Guide** at the top right of the simulator.

## Sample programs

| Program | What to watch for |
| --- | --- |
| [O01001](examples/O01001.nc) | T01 mills a pocket, followed by an optional stop (M01), a tool change, and four holes drilled with T02 using G81. |
| [O01002](examples/O01002.nc) | G83 peck drilling produces eight holes on a bolt circle. |
| [O01003](examples/O01003.nc) | The tool descends along a helix and cuts concentric grooves. |
| [O01004](examples/O01004.nc) | G42 D03 applies cutter compensation to a contour of lines and arcs. Change the diameter wear offset for T03 to compare toolpaths. |

| i-CUT 4000 program | What to watch for |
| --- | --- |
| [O0001](examples/icut4000/O0001.nc) | Pocket and four drilled holes with G83. |
| [O0002](examples/icut4000/O0002.nc) | Drilling and rigid tapping M6 with M29 and G84. |
| [O0003](examples/icut4000/O0003.nc) | Nested subprograms at two G54.1 work zeros. |
| [O0004](examples/icut4000/O0004.nc) | G41 cutter compensation around an island. |

| ST-10 program | What to watch for |
| --- | --- |
| [O01001](examples/st10/O01001.nc) | Stepped shaft roughed with G71 and finished with G70 and G42. |
| [O01002](examples/st10/O01002.nc) | Pin with a relief groove and an M24 × 2 thread cut with G76. |
| [O01003](examples/st10/O01003.nc) | Bushing drilled twice and bored with G71 and G41. |
| [O01004](examples/st10/O01004.nc) | Tapered nozzle, parted off. |
| [O01005](examples/st10/O01005.nc) | Hole drilled with G83 and tapped M14 × 2 with G84. |
| [O01006](examples/st10/O01006.nc) | Five grooves cut by calling subprogram [O01007](examples/st10/O01007.nc). |

## Development

Use Node.js 22.14 or later, npm, and a browser with WebGL 2 support.

```sh
npm ci
npm run dev
```

Open the local URL printed in the terminal. If the 3D view is slow, check that your browser has hardware acceleration enabled.

| Command | Purpose |
| --- | --- |
| `npm run build` | Refresh notices, type-check the project and build the static site in `dist/`. |
| `npm run notices` | Regenerate `public/third-party.txt` from the installed packages and [additional Three.js notices](licenses/three-additional.txt). |
| `npm run preview` | Serve the built site from `dist/` locally. |
| `npm run standalone` | Create `release/VF-2-Simulator.html` with all machines, the code, fonts, sample programs, and license notices embedded. |
| `npm test` | Run unit tests for the CNC controller, pendant, offsets, and material removal. |
| `npm run format:check` | Check code formatting. |

The Playwright tests exercise both a web build and the standalone file in Chromium. The deployed site asks visitors to sign in, so `npm run test:browser` first builds the offline mode of the app into `test-results/site` and tests that. The `signIn` section checks that `dist/` shows only the sign-in page without an account. Name sections to run only those, for example `node tests/browser.mjs fanucDesktop fanucToolChange`. Run the commands in order to save screenshots to `test-results/`.

```sh
npx playwright install chromium
npm run build
npm run test:browser
npm run standalone
npm run test:standalone
```

### Deploy to Vercel

[vercel.json](vercel.json) configures the Vite build and sets `dist/` as the output directory. [.vercelignore](.vercelignore) limits uploads to the files needed for the build.

Sign in with the Vercel CLI. From a fresh clone, run `vercel link` and select the existing project. Check which files will be uploaded with `--dry`, then deploy to production.

```sh
vercel deploy --prod --dry
vercel deploy --prod
```

## Project structure and references

The controller and the machine model are separate, following the architecture in the [original design notes](https://chatgpt.com/share/6b21fdee-a1dc-83e8-bd0a-c88eb78b26ff). The simulator generates the 3D model, pendant, and display in code.

- [src/cnc](src/cnc) handles coordinate transforms, NC parsing, motion planning, cutter compensation, machine state, and material removal. You can test it without a renderer.
- [src/panel](src/panel) implements the keypad, jog handle input, operating modes, program management, and LCD. The layout draws on the Haas manuals for the [control pendant](https://www.haascnc.com/service/online-operator-s-manuals/mill-operator-s-manual/mill---control-pendant.html) and [control display](https://www.haascnc.com/service/online-operator-s-manuals/mill-operator-s-manual/mill---control-display.html).
- [src/fanuc](src/fanuc) implements the FANUC-style planner, alarms, word editing, screens and panel. [src/machines.tsx](src/machines.tsx) connects each machine to its control, guide and samples.
- [src/scene](src/scene) models the enclosure, spindle, tools, tool changer, vise, workpiece, and cameras. The geometry follows the [VF-2 specifications](https://www.haas.co.uk/machines/vf-2/) and [machine layout drawing](https://pub-aem.haascnc.com/content/dam/haascnc/pdp_feed/mld/vf-2_mld__1_2023.pdf). The i-CUT 4000 is in [src/scene/icut](src/scene/icut) and is based on a Hyundai WIA brochure dated October 2022. The ST-10 is in [src/scene/st10](src/scene/st10) and follows the Haas layout drawing of December 2024. Its [guide](docs/haas-st10.md) lists every source and assumption.
- [src/ui](src/ui) contains the in-app guides, program editor, setup dialog, simulator settings, keyboard shortcuts, and synthesized sounds.

## License and reuse

The original code, documentation and sample NC programs are available under the [MIT License](LICENSE). You may use, modify and redistribute them free of charge, including in commercial products. Keep the copyright and permission notices with copies or substantial portions of the software. Feedback and contributions are welcome.

The license covers only rights the contributors can grant. It does not grant rights to third-party trademarks, logos, protected machine designs or control panel artwork. If you adapt this project for another machine, we recommend using original or appropriately licensed branding, models and interface designs. See [Trademarks and third-party rights](TRADEMARKS.md).

Libraries, icons and fonts retain [their own licenses](public/third-party.txt). Both the web and offline builds include all three documents under **Guide → Licenses**.
