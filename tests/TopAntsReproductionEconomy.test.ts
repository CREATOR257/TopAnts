import { SpeciesId } from "@openfront/engine-api/game/Colony";
import {
  PlayerInfo,
  PlayerType,
  UnitType,
} from "@openfront/engine-api/game/GameTypes";
import { PlayerExecution } from "@openfront/engine/execution/PlayerExecution";
import { Game } from "@openfront/engine/game/Game";
import { snapshotGame } from "@openfront/engine/snapshot/GameSnapshot";
import { vi } from "vitest";
import { setup } from "./util/Setup";
import { diffSnapshots, roundTrip } from "./util/Snapshot";

async function reproducingColony(
  species: SpeciesId = "beetles",
  { topAnts = true, workers = false } = {},
) {
  const game = await setup("plains", { topAnts, instantBuild: true }, [
    new PlayerInfo(
      `${species} colony`,
      PlayerType.Human,
      "colony-client",
      "colony",
      false,
      null,
      [],
      null,
      null,
      species,
    ),
  ]);
  const player = game.player("colony");
  for (let x = 10; x < 90; x++)
    for (let y = 10; y < 90; y++) player.conquer(game.ref(x, y));
  player.setSpawnTile(game.ref(50, 50));
  if (!workers) vi.spyOn(game.config(), "goldAdditionRate").mockReturnValue(0n);
  game.addExecution(new PlayerExecution(player));
  game.executeNextTick(); // Initialize the original execution before observing a tick.
  return { game, player };
}

function advance(game: Game, ticks: number): void {
  for (let i = 0; i < ticks; i++) game.executeNextTick();
}

describe("TopAnts automatic beetle reproduction economy", () => {
  afterEach(() => vi.restoreAllMocks());

  test("one nutrient can reproduce at most five beetles", async () => {
    const { game, player } = await reproducingColony();
    player.removeGold(player.gold());
    player.addGold(1n);
    const before = player.troops();
    expect(game.config().troopIncreaseRate(player)).toBe(5);
    game.executeNextTick();
    expect(player.troops() - before).toBe(5);
    expect(player.gold()).toBe(0n);
    game.executeNextTick();
    expect(player.troops() - before).toBe(5);
    expect(player.gold()).toBe(0n);
  });

  test("worker income restarts reproduction on the tick after nutrients run out", async () => {
    const { game, player } = await reproducingColony("beetles", {
      workers: true,
    });
    player.removeGold(player.gold());
    const before = player.troops();
    const workerIncome = game.config().goldAdditionRate(player);
    expect(workerIncome).toBeGreaterThan(0n);
    expect(game.config().troopIncreaseRate(player)).toBe(0);
    game.executeNextTick();
    expect(player.troops()).toBe(before);
    expect(player.gold()).toBe(workerIncome);

    game.executeNextTick();
    const reproduced = player.troops() - before;
    expect(reproduced).toBeGreaterThan(0);
    expect(player.gold()).toBe(
      2n * workerIncome - BigInt(Math.ceil(reproduced / 5)),
    );
  });

  test("the fee is charged for actual whole insects after population rounding", async () => {
    const { game, player } = await reproducingColony();
    player.addGold(1_000n);
    vi.spyOn(game.config(), "troopIncreaseRate").mockReturnValue(25.8);
    const troopsBefore = player.troops();
    const nutrientsBefore = player.gold();
    game.executeNextTick();
    expect(player.troops() - troopsBefore).toBe(25);
    expect(nutrientsBefore - player.gold()).toBe(5n);
  });

  test("reproduction at the population cap charges no nutrients", async () => {
    const { game, player } = await reproducingColony();
    player.addGold(1_000n);
    player.setTroops(Math.floor(game.config().maxTroops(player)));
    const troopsBefore = player.troops();
    const nutrientsBefore = player.gold();
    expect(game.config().troopIncreaseRate(player)).toBe(0);
    game.executeNextTick();
    expect(player.troops()).toBe(troopsBefore);
    expect(player.gold()).toBe(nutrientsBefore);
  });

  test.each(["ants", "termites", "spiders", "butterflies"] as const)(
    "%s still reproduce without a nutrient fee",
    async (species) => {
      const { game, player } = await reproducingColony(species);
      player.removeGold(player.gold());
      const before = player.troops();
      game.executeNextTick();
      expect(player.troops()).toBeGreaterThan(before);
      expect(player.gold()).toBe(0n);
    },
  );

  test("upstream reproduction remains free even with beetle startup metadata", async () => {
    const { game, player } = await reproducingColony("beetles", {
      topAnts: false,
    });
    player.removeGold(player.gold());
    const before = player.troops();
    game.executeNextTick();
    expect(player.colonyState()).toBeNull();
    expect(player.troops()).toBeGreaterThan(before);
    expect(player.gold()).toBe(0n);
  });

  test("the nursery increases growth while charging for exactly the insects produced", async () => {
    const { game, player } = await reproducingColony();
    player.addGold(1_000_000n);
    const ordinaryGrowth = game.config().troopIncreaseRate(player);
    player.buildUnit(UnitType.BeetleNursery, game.ref(50, 50), {});
    expect(player.colonyModifiers().reproduction).toBeCloseTo(1.1);
    const nurseryGrowth = game.config().troopIncreaseRate(player);
    expect(nurseryGrowth).toBeGreaterThan(ordinaryGrowth);
    const troopsBefore = player.troops();
    const nutrientsBefore = player.gold();
    game.executeNextTick();
    const reproduced = player.troops() - troopsBefore;
    expect(reproduced).toBe(nurseryGrowth);
    expect(nutrientsBefore - player.gold()).toBe(
      BigInt(Math.ceil(reproduced / 5)),
    );
  });

  test("automatic reproduction and nutrient spending continue exactly after snapshot restore", async () => {
    const { game, player } = await reproducingColony("beetles", {
      workers: true,
    });
    player.addGold(150_000n);
    player.buildUnit(UnitType.BeetleNursery, game.ref(50, 50), {});
    player.removeGold(player.gold());
    player.addGold(1n);
    player.setTroops(100_000);
    advance(game, 17);
    const { restored } = await roundTrip(game, "plains");
    expect(diffSnapshots(snapshotGame(game), snapshotGame(restored))).toEqual(
      [],
    );
    for (let i = 0; i < 30; i++) {
      game.executeNextTick();
      restored.executeNextTick();
      expect(restored.player("colony").troops()).toBe(player.troops());
      expect(restored.player("colony").gold()).toBe(player.gold());
    }
    expect(diffSnapshots(snapshotGame(game), snapshotGame(restored))).toEqual(
      [],
    );
  });
});
