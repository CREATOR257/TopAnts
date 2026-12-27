# TopAnts: The Living Frontier — implementation notes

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

Open **Offline Skirmish**, select a species, map, difficulty and opponent counts,
and start.
Gameplay needs no internet, account, matchmaking, or game server. The local HTTP
process serves static files; the original worker executes the simulation.
`TOPANTS_PORT` selects another local port. Source builds/tests without the offline
flag retain upstream runtime paths.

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

One human colony, selectable from all five species, faces the original small
territorial bots and stronger named Nation AI. Both AI types receive insect identities drawn from ants, termites,
spiders, beetles and butterflies. A data-driven prefix/suffix naming catalog
produces varied names such as `BeetleEnclave`, `BlueButterflyMob` and
`BlackAntKingdom`; explicit species metadata keeps their HUD and nest identities
consistent. Identity selection preserves the original seeded spawn behaviour.

The original setup controls, default 400 bots, map-defined Nation counts, custom
counts, random selection and compact map option are available. All 132 original
maps use the original loader and map picker; the default is World. No replacement
bot strategy was introduced.

Species modifiers reuse the original growth, attack-cost, loss and transport
calculations. Original difficulty modifiers still apply.

| Species     | Strength                                              | Weakness                                                           | Specialist                                                              |
| ----------- | ----------------------------------------------------- | ------------------------------------------------------------------ | ----------------------------------------------------------------------- |
| Ants        | +20% reproduction; retained +5% capacity              | 10% lower territorial resistance                                   | Brood Chamber: +10% reproduction                                        |
| Termites    | Specialist defensive bastions                         | 15% slower neutral expansion                                       | Termite Bastion: 2× normal fort strength within 30 tiles                |
| Beetles     | 20% fewer attacker casualties                         | Reproduction costs one nutrient per five new insects               | Beetle Nursery: +10% reproduction                                       |
| Spiders     | Strong local web defence and combat nutrient recovery | Outside own web coverage, +15% attack casualties and conquest cost | Web Nest: 1.5× normal fort strength within 30 tiles; recovers nutrients |
| Butterflies | 40% faster migration at sea                           | 15% lower territorial resistance                                   | Migration Roost: +15% sea migration speed                               |

All five specialists start at **150,000 nutrients** and take five seconds to
construct. Brood Chambers, Nurseries and Roosts allow one of their type per colony,
including construction in progress. Bastions and Web Nests can be placed repeatedly;
their original cost wrapper charges 150k, then 300k, capped at 450k per later
placement. These specialist buildings stay at level 1. Shared colony nests,
fortifications, Foraging Chambers and migration rafts remain available to every
species, with their existing prices and upgrades where supported.

Completed, active specialists only work while standing on their owner's ground.
Capture transfers the fixed building's effect to its new owner. Global growth or
migration bonuses use the strongest bonus, so captured duplicate buildings do not
stack. Brood effects multiply base reproduction and researched reproduction;
Ants with one completed Brood Chamber reproduce at 1.32× the original rate before
research. A Butterfly Roost combines with its base speed to give 1.61× original
sea movement. Nearby fortifications also use their strongest coverage rather
than multiplying overlapping buildings. Vanilla fortifications retain normal
strength; only Termite Bastions have the doubled specialist effect.

Web scavenging pays **two nutrients per actual enemy casualty** when attacking or
defending under a completed, owned Web Nest. The shared colony budget is **50 per tick**,
or **500 per second** at the original 10Hz, across all simultaneous attacks and
overlapping webs. It does not pay for neutral expansion or allied fighting.
Beetle growth is automatically limited by affordable reproduction costs; it uses
the existing nutrient balance rather than a separate food-management interface.
The client caches completed global specialists once per update, and modifier
objects retain their identity across unrelated player updates.

`engine-lib/SpeciesStructures.ts` holds specialist prices, ranges and bonuses.
`engine-lib/ColonyDefinitions.ts` holds base species modifiers.
`engine/game/SpeciesCombat.ts` applies local coverage to the original attack inputs.
Human setup uses optional `topAntsSpecies`; old offline configurations default
to Ants. The original Nation structure AI receives occasional affordable
specialist construction after establishing a nest and chamber, preserving a
reserve for ordinary buildings. Small territorial bots keep their original
building behaviour. Neither AI researches evolutions yet.

`City` is presented as a colony nest, with faction-specific names. Existing nest
construction, capture and paid level upgrades remain; each completed level adds
the existing 250,000 capacity before colony modifiers. `DefensePost` becomes a
colony fortification, retaining its original radius and defensive calculation.
OpenFront's HUD displays internal troop values divided by ten; this display scale
is preserved.

`Factory` is presented as a Foraging Chamber. A completed chamber produces **500
nutrients per second per level**, with the original resource multiplier applied.
The original paid building upgrade increases its level and production. Income
goes to the living current owner while the chamber is active, completed and on
owned territory. Construction, capture and destruction use the existing systems.

Nectar, fallen-fruit and decaying-wood patches are sparse food objectives on the
original terrain. A completed chamber within **32 tiles** of a patch produces
**50% more nutrients** while its owner controls the patch's centre square. The
radius is inclusive, bonuses do not stack, and all three food types have the same
effect. Losing the centre removes the bonus; reclaiming it restores the bonus.
Normal level-1 production therefore increases from 500 to 750 nutrients per
second before the existing resource multiplier. Building levels scale both.
`engine-lib/FoodHotspots.ts` generates an immutable layout from map name, size and
terrain, independent of AI/spawn randomness. Generation uses bounded land probes,
at most 128 patches, and a cached spatial index for nearby-chamber queries;
snapshots reconstruct the same layout without a new mutable resource simulation.

Original `FactoryExecution`, station connections, rail pathfinding and `Train`
deliveries form the insect trail economy. Chambers automatically connect to nearby
nests and chambers using the existing station range and valid routes. Travelling
foragers replace locomotive/carriage visuals; trails replace railway visuals.
Deliveries provide **additional** original income, normally 10,000 nutrients per
own nest arrival, separate from chamber production. Chamber levels also retain
their original effect on carrier spawning. Existing route caching, spawn
throttling, movement plans and snapshots are reused.

Enemy territory now interrupts deliveries: a carrier is intercepted when it
reaches a hostile square on its trail, including tiles skipped between its
normal movement steps. Neutral, owned, allied and same-team territory remain
passable. Reclaiming a route lets subsequent carriers through again. The route
and station network remain intact; interruption affects transport income, while
active chambers on owned land continue their base production and any owned-food
bonus. This check is bounded by carrier speed rather than scanning entire routes.

Territory colour changes blend over **100ms** using sparse GPU instances for
changed squares; ownership, borders and combat still update through the original
simulation. A recapture continues from the current displayed colour. Initial map
uploads, spawn updates and replay seeks remain immediate, and context restoration
starts from current authoritative state. Travelling foragers and each following
carrier interpolate the exact rail waypoints between ticks, following bends
rather than cutting corners. Rendering follows the current tick cadence, settles
on pause and snaps across large catch-up jumps or backwards seeks. This does not
alter travel time, delivery amounts or simulation positions.

Original transports are presented as migration rafts. They launch directly from
owned shores without ports and retain original targeting, troop allocation,
travel, landing, retreat and the three-active-transport limit. This restores
overseas conquest on the original maps.

The TopAnts configuration allows `City`, `DefensePost`, `Factory`, `Train`,
`TransportShip` and the five species specialists. Ports, trade ships, warships, shells, silos, SAMs and all nuclear
weapons remain unavailable to player and AI. Their reusable internal classes,
pathfinding and serialization remain. Human military shortcuts, help, icons and
settings are omitted from the offline interface.

`engine-api/game/Colony.ts` defines species and research state.
`engine-lib/ColonyDefinitions.ts` is the data catalog:

| Evolution    | Cost for level n | Effect                                                    | Available to     |
| ------------ | ---------------: | --------------------------------------------------------- | ---------------- |
| Defence      |      150,000 × n | +10% colony resistance per level                          | All five species |
| Attack       |      150,000 × n | Fewer attacking casualties, with diminishing improvements | All five species |
| Reproduction |      100,000 × n | +10% reproduction per level                               | All five species |

All three evolutions are repeatable and available to all five species, with no
designed maximum level. Reproduction grows linearly from the faction's
base modifier. Defence increases colony resistance through the original attack
severity and tile-cost values, including unfortified territory. Attack gives 10% fewer enemy-territory
attack casualties at level 1, then diminishing returns: its casualty multiplier
is `0.9 / (1 + 0.1 × (level - 1))`. The multiplier remains positive, preserving the
original territorial combat calculation. Species-specific expansion and open-ground
penalties feed those same original inputs. Capacity is retained only for compatibility with previously saved research
progress; it is not offered or accepted as new research.

Nutrients reuse the existing gold economy. Research uses validated turn intents,
authoritative eligibility/costs, immutable player deltas and existing UI style.
Species/levels participate in hashes and versioned snapshots; old Player snapshots
migrate with neutral colony state. The compact Evolution panel closes with Escape
and isolates its input from the map while open.

Offline startup omits auth, external SDKs, ads, telemetry, lobby sockets, online
catalogs, presence heartbeat and replay uploads. Production HTML is fully rendered
locally and assets use the same origin. The static launcher prevents external
asset connections through its content policy. Proprietary branding, font and music
are excluded from the offline build; open local effects and original vector insect
assets are used. Original copyright notices, source links and licence files remain.

## Follow-up implemented — 15 October 2026

- Replaced the initial finite research choices with three repeatable upgrades:
  Defence, Attack and Reproduction. All five species are eligible to purchase them,
  with increasing costs; legacy capacity progress remains readable.
- Restored all 132 maps and original bot/Nation setup and behaviour. The initial
  one-opponent, The Box restriction is removed.
- Added varied insect names and explicit species metadata to original bots and
  Nation AI, with matching colony identity displays.
- Enabled original shore-to-shore transport as insect migration rafts.
- Added Foraging Chamber production on top of the original connected trail
  delivery economy, with building upgrades and automatic insect paths.
- Added food-patch objectives, a non-stacking 50% nearby-chamber production bonus,
  and hostile-territory interception of foragers while passive income continues.
- Added 100ms captured-square colour transitions and smooth forager motion along
  the original paths, including each carrier through bends.
- Added five selectable species with distinct base strengths/weaknesses and one
  specialist structure each, plus affordable original-AI specialist construction.
- Added capped Web Nest combat nutrient recovery and paid Beetle reproduction.
- Retained the original attack engine, controls, camera, map-first interface and
  central ban on conventional weapons.

## Deliberate limits and planned features

English is the implemented insect interface; other upstream translations are
retained but not offered offline yet. Existing language/clan preferences are
preserved and cannot block an offline match.

Movement, structure and terrain evolutions, forest/desert metadata, AI research
decisions, and direct fortification levels are planned. The AI follows OpenFront's
existing strategy with a small specialist-building opportunity and does not
purchase the new evolution upgrades. Original
difficulty-specific targeting also remains: Easy AI can ignore distant island
opponents; Hard and Impossible have broader overseas targeting. Restoring maps and
transport does not introduce a new AI strategy or guarantee identical match
dynamics on every map.

Fortifications currently stay at level 1; nest and chamber levels and colony-wide
defensive research work. No terrain engine or large evolution tree was added. The
map format still has Plains, Highland, Mountain, Ocean and Impassable terrain.
Internal snapshot support remains, but a save/load interface is not implemented.
Historical replay files store only transport positions at simulation ticks;
their movement is smoothed between those endpoints, without the live game's
intermediate corner waypoints. Food types currently share one bonus, and patches
do not deplete. AI retains its original strategy rather than targeting food or
raiding trails deliberately.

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

First milestone validation (14 October 2026, before the follow-up above):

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

### Follow-up validation — 15 October 2026

- Offline production build, complete package typecheck, Oxlint and ESLint pass.
- The focused regression set covers 421 tests across 33 files. A stale partial
  setup fixture was corrected after the naming integration; its 15-test suite
  passes on rerun. The final setup/evolution rerun passes all 42 tests.
- Another 26 original nation-creation and tribe-name tests and five naming/identity
  integration tests pass, bringing the verified follow-up set to 452 tests across
  36 files.
- Coverage includes three repeatable upgrades for all five species, legacy saves,
  numeric safety, original combat golden values, human and AI island migration,
  original bot spawning, and unique deterministic names for 472 AI opponents.
- Economy tests verify isolated production, additional trail deliveries,
  construction, capture, upgrades and deterministic snapshot continuation.
- Browser checks verify a 400-bot/72-nation World match, mixed insect names and
  matching species, original AI defeat, two connected nests and a Foraging
  Chamber, a 10,000-nutrient delivery, and repeatable levels 2/2/3 in the three-row
  Evolution menu. No browser errors were reported.
- Screenshots: `out/topants-insect-names.jpg`, `out/topants-trails-economy.jpg`,
  and `out/topants-three-evolutions.jpg`. The full suite was not rerun for this
  follow-up; its historical results above remain recorded separately.

### Food and animation regression checks — 15 October 2026

- The transport-focused set passes 101 tests across seven suites, including exact
  engine/car waypoints, midpoint corner sampling, 0.5x/2x timing, pause/resume,
  repeated uploads, inactive units, catch-up and replay seeking. Integer unit
  positions and original nuke smoothing remain unchanged.
- Original replay builder, normalizer and binary round-trip tests pass. Parity
  still compares all simulation positions; live-only sub-tick waypoints are
  excluded because historical replay files contain only tick endpoints.
- The root TypeScript check and scoped Oxlint/ESLint checks pass for these
  rendering changes. Integrated build/gameplay results are recorded after the
  complete food, territory-colour and transport changes are validated together.

Integrated validation:

- Offline production build, complete package typecheck, Oxlint and ESLint pass.
- The full suite reports 9,146 passing tests, nine failing tests and one skipped
  test (9,156 total). Seven failures are the existing locale-formatting
  expectations; two deployment-script tests require unavailable `jq`. All new
  food, UI, animation and transport tests pass. Logs and JSON results are in
  `out/topants-food-*`.
- Food generation passes on all 132 original maps in normal and compact sizes.
  Economy tests cover bonus ownership, range, construction, upgrades, capture,
  exact snapshot continuation, hostile route cuts and automatic recovery.
- Browser verification covers original keyboard zoom, spawning on a patch,
  ownership-sensitive food tooltips, the chamber range preview, construction,
  territory expansion and original AI construction. Territory and food shaders
  compile with no browser warnings or errors.
- Food markers use one sparse instanced draw, with no new map-sized texture.
  Range previews appear on hover or chamber placement. Objectives and focus
  restore after WebGL context loss; tooltip cleanup follows the input overlay.

### Species and specialist regression checks — 15 October 2026

- 84 client tests across seven files pass for species setup, species-only build
  menus and hotbar selection, original build preview/context controls, specialist
  statistics and replay headers. Root TypeScript and scoped ESLint pass.
- 85 view tests across four files pass, including real packed tile/unit updates
  for construction, completion, owned-ground loss/recovery, capture, non-stacking
  global bonuses, deletion, research and unchanged modifier-cache identities.
- Integrated simulation and production browser checks are recorded after the
  complete species, structures and economy changes are validated together.

Integrated species validation:

- Full package typecheck, offline production build, Oxlint and ESLint pass.
- The full suite ran 9,221 tests: 9,210 passed, ten failed and one skipped.
  The new English-key ordering failure was fixed and passes on rerun. The other
  nine failures match the previously recorded seven locale expectations and two
  deployment tests needing `jq`. All species, specialist, web-economy and migration
  tests pass; logs are in `out/topants-species-*`.
- Twelve web-income tests cover actual enemy casualties in ordinary conquest,
  attacking and defending under webs, shared income limits, allies, neutral land,
  incomplete/out-of-range/lost structures, destruction and snapshot continuation.
  The shared per-tick budget is included in hashes and version-3 Player snapshots;
  older Player records migrate with an empty budget.
- Eleven reproduction-economy tests cover actual produced insects, affordability,
  recovery after starvation, free reproduction for other species, population caps,
  Nursery effects and exact snapshot continuation. Beetle fees round up per tick.
- Browser tests verify species selection reaches the real worker, shared buildings
  remain present, Web Nest construction and the 150k-to-300k price increase, and
  Migration Roost construction with its one-per-colony limit. Both specialist
  sprites render without browser errors. Recorded views:
  `out/topants-spider-web-nest.jpg` and `out/topants-butterfly-roost.jpg`.
