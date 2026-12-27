import { SpeciesId } from "@openfront/engine-api/game/Colony";
import {
  PlayerInfo,
  PlayerType,
  UnitType,
} from "@openfront/engine-api/game/GameTypes";
import {
  GridPathPlan,
  packMotionPlans,
  unpackMotionPlans,
} from "@openfront/engine-lib/game/MotionPlans";
import { TransportShipExecution } from "@openfront/engine/execution/TransportShipExecution";
import {
  restoreGame,
  snapshotGame,
} from "@openfront/engine/snapshot/GameSnapshot";
import {
  MotionPlanResolver,
  PlannedUnits,
} from "../../src/client/view/MotionPlanResolver";
import { createGame, L, W } from "../core/pathfinding/_fixtures";
import { TestConfig } from "../util/TestConfig";

function migrationMap(species: SpeciesId = "butterflies") {
  const width = 90;
  const height = 12;
  const grid = Array<string>(width * height).fill(W);
  for (const startX of [1, 80])
    for (let x = startX; x < startX + 8; x++)
      for (let y = 2; y < 10; y++) grid[y * width + x] = L;
  return createGame(
    { width, height, grid },
    { topAnts: true, topAntsSpecies: species, disableNavMesh: true },
  );
}

function migration(species: SpeciesId, roost = false) {
  const game = migrationMap(species);
  game.endSpawnPhase();
  const player = game.addPlayer(
    new PlayerInfo(species, PlayerType.Human, "human-client", "human"),
  );
  for (let x = 1; x < 9; x++)
    for (let y = 2; y < 10; y++) player.conquer(game.ref(x, y));
  player.setSpawnTile(game.ref(4, 5));
  player.setTroops(100_000);
  player.addGold(5_000_000n);
  if (roost)
    player.buildUnit(UnitType.ButterflyMigrationRoost, game.ref(4, 5), {});
  game.addExecution(
    new TransportShipExecution(player, game.ref(84, 5), 10_000),
  );
  game.executeNextTick();
  const boat = player.units(UnitType.TransportShip)[0];
  expect(boat).toBeDefined();
  const plan = unpackMotionPlans(game.drainPackedMotionPlans()!).find(
    (value): value is GridPathPlan => value.kind === "grid",
  )!;
  return { game, player, boat, plan };
}

describe("scaled insect migration", () => {
  test("old grid plan bytes stay unchanged while scaled plans preserve carried hundredths", () => {
    const legacy: GridPathPlan = {
      kind: "grid",
      unitId: 7,
      planId: 2,
      startTick: 3,
      ticksPerStep: 1,
      path: [10, 11, 12],
    };
    expect(Array.from(packMotionPlans([legacy]))).toEqual([
      1, 1, 10, 7, 2, 3, 1, 3, 10, 11, 12,
    ]);
    const scaled = { ...legacy, speedPercent: 161, speedRemainder: 42 };
    expect(unpackMotionPlans(packMotionPlans([scaled]))[0]).toEqual({
      ...scaled,
      path: new Uint32Array(scaled.path),
    });
    const malformed = packMotionPlans([scaled]);
    malformed[9] = 100;
    expect(unpackMotionPlans(malformed)).toEqual([]);
  });

  test.each([
    ["ants", false, 100],
    ["butterflies", false, 140],
    ["butterflies", true, 161],
  ] as const)(
    "%s migration with roost=%s follows exactly %s percent of the original sea rate",
    (species, roost, speedPercent) => {
      const { game, boat, plan } = migration(species, roost);
      expect(plan.speedPercent).toBe(speedPercent);
      expect(plan.startTick).toBe(game.ticks());
      let tile = boat.tile();
      const units: PlannedUnits = {
        tileOf: () => tile,
        move: (_id, next) => {
          tile = next;
        },
        rest: () => {},
      };
      const resolver = new MotionPlanResolver();
      resolver.applyRecords([plan]);
      for (let tick = 1; tick <= 20; tick++) {
        game.executeNextTick();
        const extra = game.drainPackedMotionPlans();
        if (extra) resolver.applyRecords(unpackMotionPlans(extra));
        resolver.advance(game.ticks(), units);
        expect(tile).toBe(boat.tile());
        expect(plan.path[Math.floor((tick * speedPercent) / 100)]).toBe(
          boat.tile(),
        );
      }
    },
  );

  test("roost completion/deletion rebase movement without losing fractional progress", () => {
    const { game, player, boat, plan } = migration("butterflies");
    let tile = boat.tile();
    const units: PlannedUnits = {
      tileOf: () => tile,
      move: (_id, next) => {
        tile = next;
      },
      rest: () => {},
    };
    const resolver = new MotionPlanResolver();
    resolver.applyRecords([plan]);
    let roost: ReturnType<typeof player.buildUnit> | undefined;
    for (let tick = 1; tick <= 20; tick++) {
      if (tick === 4)
        roost = player.buildUnit(
          UnitType.ButterflyMigrationRoost,
          game.ref(4, 5),
          {},
        );
      if (tick === 11) roost!.delete();
      game.executeNextTick();
      const packed = game.drainPackedMotionPlans();
      if (packed) resolver.applyRecords(unpackMotionPlans(packed));
      resolver.advance(game.ticks(), units);
      expect(tile).toBe(boat.tile());
    }
  });

  test("mid-voyage snapshots preserve fractional movement and subsequent coast arrival", () => {
    const { game, boat } = migration("butterflies", true);
    for (let tick = 0; tick < 7; tick++) game.executeNextTick();
    const bytes = snapshotGame(game);
    const pristine = migrationMap();
    const restored = restoreGame(bytes, {
      config: (config) => new TestConfig(config, false),
      gameMap: pristine.map(),
      miniGameMap: pristine.miniMap(),
    });
    const restoredBoat = restored.unit(boat.id())!;
    for (let tick = 0; tick < 80 && boat.isActive(); tick++) {
      game.executeNextTick();
      restored.executeNextTick();
      expect(restoredBoat.tile()).toBe(boat.tile());
      expect(restoredBoat.isActive()).toBe(boat.isActive());
    }
    expect(boat.isActive()).toBe(false);
    expect(restored.ownerID(game.ref(80, 5))).toBe(
      game.ownerID(game.ref(80, 5)),
    );
  });
});
