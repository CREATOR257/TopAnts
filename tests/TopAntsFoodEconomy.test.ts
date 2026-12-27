import {
  GameMapType,
  PlayerInfo,
  PlayerType,
  UnitType,
} from "@openfront/engine-api/game/GameTypes";
import { ConstructionExecution } from "@openfront/engine/execution/ConstructionExecution";
import { TrainExecution } from "@openfront/engine/execution/TrainExecution";
import { UpgradeStructureExecution } from "@openfront/engine/execution/UpgradeStructureExecution";
import {
  chamberFoodBonusPercent,
  foodHotspots,
} from "@openfront/engine/game/FoodEconomy";
import { Game } from "@openfront/engine/game/Game";
import { snapshotGame } from "@openfront/engine/snapshot/GameSnapshot";
import { setup } from "./util/Setup";
import { diffSnapshots, roundTrip } from "./util/Snapshot";

function advance(game: Game, ticks: number): void {
  for (let i = 0; i < ticks; i++) game.executeNextTick();
}

async function foodEconomy() {
  const game = await setup(
    "plains",
    { topAnts: true, gameMap: GameMapType.World },
    [
      new PlayerInfo("Ant Colony", PlayerType.Human, "ant-client", "ants"),
      new PlayerInfo(
        "Termite Colony",
        PlayerType.Human,
        "termite-client",
        "termites",
      ),
    ],
  );
  const ants = game.player("ants");
  const termites = game.player("termites");
  for (let x = 0; x < game.width(); x++) {
    for (let y = 0; y < game.height(); y++) ants.conquer(game.ref(x, y));
  }
  ants.setSpawnTile(game.ref(50, 50));
  termites.conquer(game.ref(99, 99));
  termites.setSpawnTile(game.ref(99, 99));
  ants.addGold(5_000_000n);
  return { game, ants, termites, patch: foodHotspots(game)[0] };
}

describe("food-enhanced chamber production", () => {
  test("owned food pays 50% extra only after construction, scales with levels, and can be captured", async () => {
    const { game, ants, termites, patch } = await foodEconomy();
    game.addExecution(
      new ConstructionExecution(ants, UnitType.Factory, patch.tile),
    );
    advance(game, 15);
    const chamber = ants.units(UnitType.Factory)[0];
    expect(chamber.isUnderConstruction()).toBe(true);
    const constructing = ants.gold();
    advance(game, 10);
    expect(ants.gold()).toBe(constructing);
    advance(game, 55);
    expect(chamber.isUnderConstruction()).toBe(false);
    expect(chamberFoodBonusPercent(game, chamber)).toBe(50);
    let before = ants.gold();
    advance(game, 100);
    expect(ants.gold() - before).toBe(7_500n);
    game.addExecution(new UpgradeStructureExecution(ants, chamber.id()));
    advance(game, 10);
    expect(chamber.level()).toBe(2);
    before = ants.gold();
    advance(game, 100);
    expect(ants.gold() - before).toBe(15_000n);
    termites.conquer(patch.tile);
    expect(chamberFoodBonusPercent(game, chamber)).toBe(0);
    before = ants.gold();
    advance(game, 100);
    expect(ants.gold()).toBe(before);
    termites.captureUnit(chamber);
    const captured = termites.gold();
    advance(game, 100);
    expect(termites.gold() - captured).toBe(15_000n);
    expect(ants.gold()).toBe(before);
    chamber.delete(false);
    const destroyed = termites.gold();
    advance(game, 100);
    expect(termites.gold()).toBe(destroyed);
  });

  test("capturing a nearby food centre removes only the bonus and reclaiming it restores income", async () => {
    const { game, ants, termites, patch } = await foodEconomy();
    const chamberTile = game.ref(
      game.x(patch.tile) > 50
        ? game.x(patch.tile) - 10
        : game.x(patch.tile) + 10,
      game.y(patch.tile),
    );
    game.addExecution(
      new ConstructionExecution(ants, UnitType.Factory, chamberTile),
    );
    advance(game, 80);
    const chamber = ants.units(UnitType.Factory)[0];
    expect(chamberFoodBonusPercent(game, chamber)).toBe(50);
    termites.conquer(patch.tile);
    let before = ants.gold();
    advance(game, 100);
    expect(ants.gold() - before).toBe(5_000n);
    ants.conquer(patch.tile);
    before = ants.gold();
    advance(game, 100);
    expect(ants.gold() - before).toBe(7_500n);
  });

  test("food layout and boosted economy survive snapshots and ownership changes", async () => {
    const { game, ants, patch } = await foodEconomy();
    game.addExecution(
      new ConstructionExecution(ants, UnitType.Factory, patch.tile),
    );
    advance(game, 120);
    const { restored } = await roundTrip(game, "plains");
    expect(foodHotspots(restored)).toEqual(foodHotspots(game));
    advance(game, 500);
    advance(restored, 500);
    expect(restored.player("ants").gold()).toBe(ants.gold());
    expect(diffSnapshots(snapshotGame(game), snapshotGame(restored))).toEqual(
      [],
    );
  });
});

describe("vulnerable insect trails", () => {
  test("a captured square intercepts deliveries while chambers keep producing; reclaim resumes original traffic", async () => {
    const { game, ants, termites } = await foodEconomy();
    game.addExecution(
      new ConstructionExecution(ants, UnitType.Factory, game.ref(70, 50)),
    );
    game.addExecution(
      new ConstructionExecution(ants, UnitType.City, game.ref(10, 50)),
    );
    advance(game, 80);
    const chamber = ants.units(UnitType.Factory)[0];
    const nest = ants.units(UnitType.City)[0];
    const chamberStation = game
      .railNetwork()
      .stationManager()
      .findStation(chamber)!;
    const nestStation = game.railNetwork().stationManager().findStation(nest)!;
    const rail = [...chamberStation.getRailroads()][0];
    expect(rail).toBeDefined();
    const cutTile = rail.tiles[Math.floor(rail.tiles.length / 2)];
    termites.conquer(cutTile);
    // Let already-past carriers finish before measuring a stable blocked route.
    advance(game, 100);
    const deliveriesBefore = ants.trainGold();
    const passiveBefore = ants.gold();
    const perSecond = 500n + BigInt(chamberFoodBonusPercent(game, chamber) * 5);
    advance(game, 2_000);
    expect(ants.trainGold()).toBe(deliveriesBefore);
    expect(ants.gold() - passiveBefore).toBe(perSecond * 200n);
    ants.conquer(cutTile);
    advance(game, 2_000);
    expect(ants.trainGold()).toBeGreaterThan(deliveriesBefore);
    expect(
      game.railNetwork().findStationsPath(chamberStation, nestStation).length,
    ).toBeGreaterThan(1);
  });

  test("neutral and allied trail squares stay traversable, but a hostile square skipped by speed is intercepted", async () => {
    const { game, ants, termites } = await foodEconomy();
    game.addExecution(
      new ConstructionExecution(ants, UnitType.Factory, game.ref(70, 50)),
    );
    game.addExecution(
      new ConstructionExecution(ants, UnitType.City, game.ref(10, 50)),
    );
    advance(game, 80);
    const manager = game.railNetwork().stationManager();
    const source = manager.findStation(ants.units(UnitType.Factory)[0])!;
    const destination = manager.findStation(ants.units(UnitType.City)[0])!;
    const rail = [...source.getRailroads()][0];
    const path = rail.from === source ? rail.tiles : [...rail.tiles].reverse();
    const intercept = path[1];
    termites.conquer(intercept);
    const blocked = new TrainExecution(
      game.railNetwork(),
      ants,
      source,
      destination,
      0,
    );
    blocked.init(game, game.ticks());
    blocked.tick(game.ticks() + 1);
    expect(blocked.isActive()).toBe(false);
    ants.createAllianceRequest(termites)!.accept();
    const allied = new TrainExecution(
      game.railNetwork(),
      ants,
      source,
      destination,
      0,
    );
    allied.init(game, game.ticks());
    allied.tick(game.ticks() + 1);
    expect(allied.isActive()).toBe(true);
    termites.relinquish(intercept);
    const neutral = new TrainExecution(
      game.railNetwork(),
      ants,
      source,
      destination,
      0,
    );
    neutral.init(game, game.ticks());
    neutral.tick(game.ticks() + 1);
    expect(neutral.isActive()).toBe(true);
  });
});
