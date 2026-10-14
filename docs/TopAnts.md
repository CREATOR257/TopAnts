# TopAnts: The Living Frontier — first playable milestone

This is a modified OpenFront game, based on upstream commit
`0dc1f9e4ed008f2880eedf07b41741b12835cdf8`. The creator257 fork and its local
checkout were verified unchanged before development. Work uses the local
`topants/living-frontier-phase-1` branch. Five independent investigations covered
the engine, structures, interface, offline runtime, and faction/evolution state.

## Run locally

Dependencies require Node 24.15+ (24.x) and npm 12.1+ (12.x). Install from the
existing lockfile with `npm run inst` (`npm ci --ignore-scripts`).

- `npm run offline`: build and serve at <http://127.0.0.1:9000/>.
- `Play-TopAnts.cmd`: the same command on Windows; keep its terminal open.
- `npm run start:offline`: serve an already built offline version.
- `npm run dev:offline`: use the existing Vite client during development.

Open **Offline Skirmish**, select difficulty, and start. Gameplay needs no internet,
account, matchmaking, or game server. The local HTTP process serves static files;
the original worker executes the simulation. `TOPANTS_PORT` selects another local
port. Source builds/tests without the offline flag retain upstream runtime paths.

## Reused architecture

`packages/engine-api` contains contracts and validated intents; `engine-lib`
contains maps, deterministic helpers and shared configuration; `engine` contains
the simulation, executions, AI and snapshots. The client renders WebGL2 updates
and uses Lit/Tailwind menus. `LocalServer` bundles intents into local turns and
feeds the existing worker. Its 100ms simulation cadence, pause and speed controls
remain intact.

Tile ownership, borders, frontier queues, attack/retreat logic, mouse/keyboard
controls, camera, renderer, construction and victory/defeat handling are reused.
No provinces, separate combat engine, individual insects, or permanent new sidebar
were added. Population remains numeric. Modifiers are cached on research/restore,
not recomputed for each tile or frame.

## Implemented

One human ant colony faces one original Nation AI, presented as a termite colony.
Ants have 10% stronger reproduction and 5% more capacity. Termite fortifications
have 15% stronger defensive effect. Original difficulty modifiers also apply.

`City` is presented as a colony nest, with faction-specific names. Existing nest
construction, capture and paid level upgrades remain; each completed level adds
the existing 250,000 capacity before colony modifiers. `DefensePost` becomes a
colony fortification, retaining its original radius and defensive calculation.
OpenFront's HUD displays internal troop values divided by ten; this display scale
is preserved.

The TopAnts configuration allows only those two structures. Ports, factories,
trains, transports, trade ships, warships, shells, silos, SAMs and all nuclear
weapons are unavailable to player and AI. Their reusable internal classes,
pathfinding and serialization remain. Human military shortcuts, help, icons and
settings are omitted from the offline interface.

`engine-api/game/Colony.ts` defines species and research state.
`engine-lib/ColonyDefinitions.ts` is the data catalog:

| Evolution           | Cost in nutrients | Effect                                                 | Requirement                  |
| ------------------- | ----------------: | ------------------------------------------------------ | ---------------------------- |
| Reproductive brood  | 100,000 / 200,000 | +10% reproduction per level                            | Ants or termites; two levels |
| Colony capacity     |           150,000 | +10% capacity                                          | Brood level 1                |
| Swarm coordination  |           150,000 | 10% fewer attacking casualties against enemy territory | Ants                         |
| Reinforced chambers |           150,000 | +15% fortification effectiveness                       | Termites                     |

Nutrients reuse the existing gold economy. Research uses validated turn intents,
authoritative prerequisites/costs, immutable player deltas and existing UI style.
Species/levels participate in hashes and versioned snapshots; old Player snapshots
migrate with neutral colony state. The compact Evolution panel closes with Escape
and isolates its input from the map while open.

Offline startup omits auth, external SDKs, ads, telemetry, lobby sockets, online
catalogs, presence heartbeat and replay uploads. Production HTML is fully rendered
locally and assets use the same origin. The static launcher prevents external
asset connections through its content policy. Proprietary branding, font and music
are excluded from the offline build; open local effects and original vector insect
assets are used. Original copyright notices, source links and licence files remain.

## Deliberate limits and planned features

The retained map picker initially offers **The Box**, verified entirely connected
land. Other original map files and generation remain in the repository; enable
more maps after checking land connectivity or implementing insect migration.
English is the implemented insect interface; other upstream translations are
retained but not offered offline yet. Existing language/clan preferences are
preserved and cannot block an offline match.

Spiders, beetles and butterflies have catalog entries marked unimplemented.
Movement, structure and terrain evolutions, forest/desert metadata, overseas travel,
AI research decisions, and direct fortification levels are planned. Fortifications
currently stay at level 1; nest levels and colony-wide defensive research work.
The map format still has Plains, Highland, Mountain, Ocean and Impassable terrain.
Internal snapshot support remains, but a save/load interface is not implemented.

## Validation

Before changes, `build-dev` passed and the original map, HUD, camera/spawn and local
single-player startup were inspected. The full untouched upstream suite reported
641 passing files, 11 failing files, 8,983 passing tests, 81 failures and one skip.
Failures were seven locale-formatting expectations and 74 deployment-script tests
whose `bash` executable was unavailable on the initial PowerShell PATH.

Targeted conversion tests cover research costs/prerequisites/species/levels,
population/capacity, unchanged attack golden values, technology gates, nest upgrades,
snapshot migration/queued research, player deltas, modal/shortcut input, offline
requests/lifecycle, and saved identity preferences.

Final validation (14 October 2026):

- Offline production build, complete package typecheck, Oxlint and ESLint pass.
- Two complete scripted skirmishes pass using original Nation AI and ordinary
  intents: human victory with attacks, AI defence, population, nests and research;
  and termite victory over idle ants. Both use the original 80% territory condition.
- The full suite has 9,091 tests: 9,080 passed, 10 failed and one skipped. Seven
  failures are the same locale-formatting expectations as baseline; two deployment
  tests need `jq`. An inventory test timed out during parallel build/test validation
  and passed unchanged on rerun. The conversion suites and gameplay regressions
  pass; 39 tests including inventory, Steam, offline startup and saved identity
  passed on that rerun. Bash was supplied from the existing Git installation for
  the final suite, avoiding the baseline's missing-Bash failures.
- Browser checks cover local-only startup, absence of account/multiplayer controls,
  map/spawn, territorial expansion, AI growth, original building placement, an ant
  nest, research costs/prerequisites, Escape closing, and population capacity
  increasing from displayed 54.6K to 60.0K after research.
- `out/topants-evolution.jpg` records the working compact Evolution interface.
  Test/build logs are in the ignored `out/` directory. No dependencies were updated.
