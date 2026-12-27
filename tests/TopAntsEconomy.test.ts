import {
  PlayerInfo,
  PlayerType,
  UnitType,
} from "@openfront/engine-api/game/GameTypes";
import { GOLD_INDEX_WORK } from "@openfront/engine-api/StatsSchemas";
import { ConstructionExecution } from "@openfront/engine/execution/ConstructionExecution";
import { UpgradeStructureExecution } from "@openfront/engine/execution/UpgradeStructureExecution";
import { Game } from "@openfront/engine/game/Game";
import { snapshotGame } from "@openfront/engine/snapshot/GameSnapshot";
import { setup } from "./util/Setup";
import { diffSnapshots, roundTrip } from "./util/Snapshot";

function advance(game: Game, ticks: number): void {
  for (let i = 0; i < ticks; i++) game.executeNextTick();
}

async function economy(topAnts = true, connected = false) {
  const game = await setup("plains", { topAnts }, [
    new PlayerInfo("Ant Colony", PlayerType.Human, "ant-client", "ants"),
  ]);
  const ants = game.player("ants");
  for (let x = 0; x < game.width(); x++)
    for (let y = 0; y < game.height(); y++) ants.conquer(game.ref(x, y));
  ants.setSpawnTile(game.ref(50, 50));
  ants.addGold(5_000_000n);
  game.addExecution(
    new ConstructionExecution(ants, UnitType.Factory, game.ref(70, 50)),
  );
  if (connected) {
    game.addExecution(
      new ConstructionExecution(ants, UnitType.City, game.ref(10, 50)),
    );
  }
  return { game, ants };
}

describe("TopAnts foraging structures and trails", () => {
  test("only insect structures, carriers and migration are enabled", async () => {
    const { game } = await economy();
    const allowed = new Set([
      UnitType.City,
      UnitType.DefensePost,
      UnitType.Factory,
      UnitType.Train,
      UnitType.TransportShip,
      UnitType.AntBroodChamber,
      UnitType.TermiteBastion,
      UnitType.BeetleNursery,
      UnitType.SpiderWebNest,
      UnitType.ButterflyMigrationRoost,
    ]);
    for (const type of Object.values(UnitType)) {
      expect(game.config().isUnitDisabled(type)).toBe(!allowed.has(type));
    }
  });

  test("an isolated completed chamber produces nutrients without deliveries", async () => {
    const { game, ants } = await economy();
    advance(game, 5);
    const chamber = ants.units(UnitType.Factory)[0];
    expect(chamber.isUnderConstruction()).toBe(true);
    const duringConstruction = ants.gold();
    advance(game, 10);
    expect(ants.gold()).toBe(duringConstruction);
    advance(game, 65);
    expect(chamber.isUnderConstruction()).toBe(false);
    const before = ants.gold();
    const workBefore =
      game.stats().getPlayerStats(ants)?.gold?.[GOLD_INDEX_WORK] ?? 0n;
    advance(game, 100);
    expect(ants.gold() - before).toBe(5_000n);
    expect(ants.trainGold()).toBe(0n);
    expect(game.stats().getPlayerStats(ants)?.gold?.[GOLD_INDEX_WORK]).toBe(
      BigInt(workBefore) + 5_000n,
    );
  });

  test("original automatic connections and deliveries add income to production", async () => {
    const { game, ants } = await economy(true, true);
    advance(game, 80);
    const chamber = ants.units(UnitType.Factory)[0];
    const nest = ants.units(UnitType.City)[0];
    const manager = game.railNetwork().stationManager();
    const chamberStation = manager.findStation(chamber);
    const nestStation = manager.findStation(nest);
    expect(chamberStation).not.toBeNull();
    expect(nestStation).not.toBeNull();
    expect(chamberStation!.getRailroads().size).toBeGreaterThan(0);
    expect(
      game.railNetwork().findStationsPath(chamberStation!, nestStation!).length,
    ).toBeGreaterThan(1);
    const before = ants.gold();
    const deliveryBefore = ants.trainGold();
    let observedCarriers = false;
    for (let i = 0; i < 2_000; i++) {
      game.executeNextTick();
      observedCarriers ||= ants.unitCount(UnitType.Train) > 0;
    }
    const deliveries = ants.trainGold() - deliveryBefore;
    expect(observedCarriers).toBe(true);
    expect(deliveries).toBeGreaterThan(0n);
    expect(deliveries % 10_000n).toBe(0n);
    expect(ants.gold() - before).toBe(100_000n + deliveries);
    expect(ants.unitCount(UnitType.Port)).toBe(0);
    expect(ants.unitCount(UnitType.TradeShip)).toBe(0);
  });

  test("the original structure upgrade increases chamber production", async () => {
    const { game, ants } = await economy();
    advance(game, 80);
    const chamber = ants.units(UnitType.Factory)[0];
    game.addExecution(new UpgradeStructureExecution(ants, chamber.id()));
    advance(game, 10);
    expect(chamber.level()).toBe(2);
    const before = ants.gold();
    advance(game, 100);
    expect(ants.gold() - before).toBe(10_000n);
  });

  test("capture transfers production and lost territory or destroyed chambers pay nothing", async () => {
    const { game, ants } = await economy();
    advance(game, 80);
    const chamber = ants.units(UnitType.Factory)[0];
    const termites = game.addPlayer(
      new PlayerInfo("Termite Colony", PlayerType.Nation, null, "termites"),
    );
    termites.conquer(chamber.tile());
    termites.setSpawnTile(chamber.tile());
    const antsBefore = ants.gold();
    advance(game, 100);
    expect(ants.gold()).toBe(antsBefore);
    termites.captureUnit(chamber);
    const termitesBefore = termites.gold();
    advance(game, 100);
    expect(termites.gold() - termitesBefore).toBe(5_000n);
    expect(ants.gold()).toBe(antsBefore);
    chamber.delete(false);
    const afterDeletion = termites.gold();
    advance(game, 100);
    expect(termites.gold()).toBe(afterDeletion);
  });

  test("production respects the original resource multiplier and leaves upstream unchanged", async () => {
    const { game, ants } = await economy(false);
    advance(game, 80);
    const before = ants.gold();
    advance(game, 100);
    expect(ants.gold()).toBe(before);
    expect(game.config().factoryGoldPerSecond(1, ants)).toBe(0n);
    const boosted = await setup("plains", { topAnts: true, goldMultiplier: 2 });
    expect(boosted.config().factoryGoldPerSecond(3, ants)).toBe(3_000n);
  });

  test("connected economy restores and continues with identical income, carriers and state", async () => {
    const { game } = await economy(true, true);
    advance(game, 400);
    const { restored, bytes, again } = await roundTrip(game, "plains");
    expect(diffSnapshots(bytes, again)).toEqual([]);
    advance(game, 800);
    advance(restored, 800);
    expect(restored.player("ants").gold()).toBe(game.player("ants").gold());
    expect(restored.player("ants").trainGold()).toBe(
      game.player("ants").trainGold(),
    );
    expect(diffSnapshots(snapshotGame(game), snapshotGame(restored))).toEqual(
      [],
    );
  });
});
