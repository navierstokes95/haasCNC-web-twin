# AGENTS.md

Instructions for coding agents working in this repository.

## What this is

A browser simulator of three CNC machines, for learning. It is unofficial and must not be used to prove out programs for a real machine.

| Machine         | `spec.id`  | Control                | Code                                                               |
| --------------- | ---------- | ---------------------- | ------------------------------------------------------------------ |
| VF-2 mill       | `vf2`      | Haas style             | `src/panel`, `src/scene`                                           |
| i-CUT 4000 mill | `icut4000` | FANUC 31i-B Plus style | `src/fanuc`, `src/scene/icut`                                      |
| ST-10 lathe     | `st10`     | Haas style lathe       | `src/panel/lathePendant.ts`, `src/cnc/lathe*.ts`, `src/scene/st10` |

Stack: TypeScript (strict), React 19, Three.js, Vite, Firebase (sign-in, Firestore, hosting). Node 22.14 or later.

## Commands

```sh
npm ci
npm run dev             # http://127.0.0.1:5173, asks for sign-in
npx vite --host 127.0.0.1 --mode standalone # the same app offline, without sign-in
npm test                # all unit tests
npx tsx --test tests/lathe.test.ts # one unit test file
npx tsc --noEmit        # type check
npm run build           # license notices, type check, dist/
npm run standalone      # release/VF-2-Simulator.html, a single offline file
```

Browser tests need builds first and use Playwright. `PLAYWRIGHT_CHANNEL=chrome` uses an installed Chrome.

```sh
npm run build && npm run test:site            # dist/ and test-results/site
node tests/browser.mjs st10Desktop            # one section
npm run standalone && npm run test:standalone # the offline file
```

Sections: `desktop`, `toolChange`, `mobile`, the same three with the prefix `fanuc` or `st10` (`fanucDesktop`, `st10ToolChange`), and `signIn`. The phone sections and `signIn` run on the web build only. Sections are independent: run them in parallel, but at most three browsers at once. Screenshots go to `test-results/`.

`?machine=vf2`, `?machine=icut4000` or `?machine=st10` opens a machine directly.

## How it fits together

1. **Machine data:** `src/cnc/machine.ts` holds a `MachineSpec` per machine (travel, speeds, tools) and the shared units and types. Code outside it reads `spec` instead of repeating numbers.
2. **Program to motion:** `compile()` turns NC text into a `Plan` of blocks and timed segments. There are three planners: `src/cnc/planner.ts` (VF-2), `src/fanuc/planner.ts` and `src/cnc/lathePlanner.ts`. A bad program throws `ProgramError` with its line.
3. **Execution:** `Controller.tick(dt)` in `src/cnc/controller.ts` runs the plan, moves the axes, cuts the stock and raises alarms. It knows nothing about React or Three.js, and must stay that way so it can be tested in Node.
4. **Control behaviour:** `Controller` → `Operator` (files, dialogs, camera) → `Pendant` (Haas) or `FanucPanel`. `LathePendant` extends `Pendant`.
5. **Views:** React components subscribe to the controller (`subscribe`, `snapshot`). Call `changed()` after a state change they must show. `src/scene/world.ts` draws the 3D machine each frame.
6. **Registry:** `src/machines.tsx` joins each machine to its control, screen, samples and guide. `models` in `src/scene/build.ts` joins it to its 3D parts and cameras.

To add a machine, add its id and spec in `machine.ts`, an entry in both registries, samples in `examples/`, a guide in `src/ui/guides.ts`, and tests.

## Units and axes

- Internal units are **mm and seconds**. Machine zero is at the positive end of each axis.
- **Lathe X is a radius internally** but a diameter in programs, offsets and on screen. Convert at those edges only.
- In the 3D scene, Y is up and Z points to the operator. On the ST-10 the spindle runs along scene X, and the turret moves in a group tilted by 45°, whose local Y points up and back. See `src/scene/st10/layout.ts`.

## Rules

- **Accuracy:** never present a guess as a fact. Values and codes for a real machine need a source, or an entry in the list of assumptions in `docs/haas-st10.md` or `docs/fanuc-31i.md`.
- **Unsupported codes:** raise an alarm or document the code as accepted without effect. Do not ignore it silently.
- **No manufacturer logos,** and keep the "Unofficial" label. See `TRADEMARKS.md`.
- **Machines are independent:** a change for one must leave the tests of the others passing with their assertions unchanged. Shared files are `src/cnc/controller.ts`, `src/cnc/machine.ts`, `src/panel` and `src/scene/world.ts`.
- **License notices:** `public/third-party.txt` is generated. Do not edit it. When you add a runtime dependency, add it to `scripts/notices.mjs`.
- **Offline file:** it must work without a network. Do not load fonts, scripts or images from other sites.

## Style

- Prettier: no semicolons, single quotes, 110 columns. Format only the files you change. `npm run format` rewrites everything, and `npm run format:check` already fails on some files in `src/auth`.
- Comments say why, in short plain sentences.
- Text on screen is plain English. Haas and FANUC key names are in capitals as on the machine.
- The layout must work on phones, from 375 × 667 upwards, and in landscape. Dialogs must fit without clipping.

## Tests

- A bug fix starts with a test that fails.
- Test cutting and motion against values worked out by hand, not against the output of the code.
- 3D shape tests measure the built scene (`tests/st10-scene.test.ts`, `tests/carousel.test.ts`, `tests/turret.test.ts`).
- `src/cnc/programs.ts` uses `import.meta.glob`, which only exists in Vite. Unit tests read files from `examples/` or use inline programs instead.
- Do not weaken or delete an assertion to make a test pass. If it checks wrong behaviour, correct it and say so.

Before you call a change done: type check, unit tests, build, and the browser sections for what you touched. After changing shared code, run the sections of all three machines.

## Sign-in, security and deployment

- `src/auth` and `firestore.rules` control who may use the site. Do not change or bypass them unless the task is about access. Tests use the offline mode, never a real account or a bypass.
- The offline mode (`--mode standalone`) has no sign-in. **Never deploy a standalone build.** Only `dist/` from `npm run build` is deployed.
- The Firebase values in `src/firebase.ts` are public client settings. Never commit service account keys, tokens or `.env` files.
- `firebase deploy` publishes the site, the Firestore rules and the sign-in settings together. It does not build: run `npm run build` first. `firebase deploy --only hosting` publishes the site alone.
- Commit, push and deploy only when asked. Check which branch you are on first, because a deploy replaces the live site with that branch.
- Stage files by name. `controllerPhotos.zip` in the root must stay out of git, because one of its photos shows a person.

## More

- `README.md`: features and quick start. `README.ja.md` is the Japanese version; keep both in step.
- `docs/operation.md`: using the simulator
- `docs/fanuc-31i.md`, `docs/haas-st10.md`: supported codes, sources, assumptions and limits
