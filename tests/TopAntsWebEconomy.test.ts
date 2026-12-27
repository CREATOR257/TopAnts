import {
  PlayerInfo,
  PlayerType,
  UnitType,
} from "@openfront/engine-api/game/GameTypes";
import { readVersioned } from "@openfront/engine-lib/snapshot/SnapshotType";
import { AttackExecution } from "@openfront/engine/execution/AttackExecution";
import { PlayerImpl, PlayerSnapshot } from "@openfront/engine/game/PlayerImpl";
import {
  snapshotGame,
  snapshotGameData,
} from "@openfront/engine/snapshot/GameSnapshot";
import { afterEach, describe, expect, test, vi } from "vitest";
import { setup } from "./util/Setup";
import { diffSnapshots, roundTrip } from "./util/Snapshot";

async function battlefield(
  web: "active" | "none" | "unfinished" | "outside" | "lost" = "active",
) {
  const game = await setup("plains", { topAnts: true }, [
    new PlayerInfo(
      "Ants",
      PlayerType.Human,
      "ant-client",
      "ants",
      false,
      null,
      [],
      null,
      null,
      "ants",
    ),
    new PlayerInfo(
      "Spiders",
      PlayerType.Human,
      "spider-client",
      "spiders",
      false,
      null,
      [],
      null,
      null,
      "spiders",
    ),
  ]);
  const ants = game.player("ants");
  const spiders = game.player("spiders");
  for (let x = 1; x < 99; x++) {
    for (let y = 1; y < 99; y++) {
      (x < 50 ? ants : spiders).conquer(game.ref(x, y));
    }
  }
  ants.setSpawnTile(game.ref(20, 50));
  spiders.setSpawnTile(game.ref(80, 50));
  ants.setTroops(100_000);
  spiders.setTroops(100_000);
  spiders.addGold(1_000_000n);
  const webTile = web === "outside" ? game.ref(90, 90) : game.ref(60, 50);
  if (web !== "none") {
    spiders
      .buildUnit(UnitType.SpiderWebNest, webTile, {})
      .setUnderConstruction(web === "unfinished");
    if (web === "lost") ants.conquer(webTile);
  }
  vi.spyOn(game.config(), "attackLogic").mockReturnValue({
    attackerTroopLoss: 1000,
    defenderTroopLoss: 0,
    tickFraction: 1,
  });
  const attack = (troops = 100, y = 50) => {
    game.addExecution(
      new AttackExecution(troops, ants, spiders.id(), game.ref(49, y)),
    );
  };
  const advance = (ticks = 1) => {
    for (let i = 0; i < ticks; i++) game.executeNextTick();
  };
  return { game, ants, spiders, attack, advance };
}

afterEach(() => vi.restoreAllMocks());

describe("Web Nest combat nutrients", () => {
  test("ordinary conquest combat earns nutrients under a web and stops when the web is destroyed", async () => {
    const { game, spiders, attack, advance } = await battlefield();
    vi.mocked(game.config().attackLogic).mockRestore();
    const before = spiders.gold();
    attack(5000);
    advance(20);
    expect(spiders.gold()).toBeGreaterThan(before);
    expect(spiders.gold() - before).toBeLessThanOrEqual(1000n);
    for (const web of spiders.units(UnitType.SpiderWebNest)) web.delete(false);
    const afterWeb = spiders.gold();
    advance(20);
    expect(spiders.gold()).toBe(afterWeb);
  });

  test("rewards actual enemy casualties rather than the calculated loss of an exhausted attack", async () => {
    const { spiders, attack, advance } = await battlefield();
    const before = spiders.gold();
    // The formula requests 1000 losses, but this attacking force has only ten.
    attack(10);
    advance(2);
    expect(spiders.gold() - before).toBe(20n);
  });

  test.each(["none", "unfinished", "outside", "lost"] as const)(
    "%s web does not yield combat nutrients",
    async (state) => {
      const { spiders, attack, advance } = await battlefield(state);
      const before = spiders.gold();
      attack();
      advance(2);
      expect(spiders.gold()).toBe(before);
    },
  );

  test("overlapping webs and simultaneous attacks share the colony's 50-per-tick budget", async () => {
    const { game, spiders, attack, advance } = await battlefield();
    spiders.buildUnit(UnitType.SpiderWebNest, game.ref(65, 50), {});
    const before = spiders.gold();
    attack(100, 50);
    attack(100, 52);
    advance(2);
    expect(spiders.gold() - before).toBe(50n);
  });

  test("allies cannot feed nutrients into a web", async () => {
    const { ants, spiders, attack, advance } = await battlefield();
    ants.createAllianceRequest(spiders)!.accept();
    const before = spiders.gold();
    attack();
    advance(2);
    expect(spiders.gold()).toBe(before);
  });

  test("neutral expansion has no combat nutrient reward", async () => {
    const { game, spiders, advance } = await battlefield();
    const before = spiders.gold();
    game.addExecution(new AttackExecution(100, spiders, null));
    advance(2);
    expect(spiders.gold()).toBe(before);
  });

  test("same-tick budget, future income and hashes survive snapshot restoration", async () => {
    const { game, spiders, advance } = await battlefield();
    const beforeHash = (spiders as PlayerImpl).hash();
    expect(spiders.addWebScavengeIncome(10)).toBe(20n);
    expect((spiders as PlayerImpl).hash()).not.toBe(beforeHash);
    const { restored } = await roundTrip(game, "plains");
    const copy = restored.player("spiders");
    expect(copy.addWebScavengeIncome(100)).toBe(30n);
    expect(spiders.addWebScavengeIncome(100)).toBe(30n);
    expect(copy.addWebScavengeIncome(100)).toBe(0n);
    expect(spiders.addWebScavengeIncome(100)).toBe(0n);
    advance();
    restored.executeNextTick();
    expect(spiders.addWebScavengeIncome(100)).toBe(50n);
    expect(copy.addWebScavengeIncome(100)).toBe(50n);
    expect(diffSnapshots(snapshotGame(game), snapshotGame(restored))).toEqual(
      [],
    );
  });

  test("an attack supported by an owned web recovers actual enemy casualties", async () => {
    const { game, ants, spiders, advance } = await battlefield();
    vi.mocked(game.config().attackLogic).mockReturnValue({
      attackerTroopLoss: 0,
      defenderTroopLoss: 1000,
      tickFraction: 1,
    });
    ants.setTroops(10);
    const before = spiders.gold();
    game.addExecution(
      new AttackExecution(100, spiders, ants.id(), game.ref(50, 50)),
    );
    advance(2);
    expect(spiders.gold() - before).toBe(20n);
  });

  test("older player records start with an empty budget and invalid losses cannot pay", async () => {
    const { game, spiders } = await battlefield();
    const record = snapshotGameData(game).players.find(
      (entry) => (entry.d as { info: { id: string } }).info.id === spiders.id(),
    )!;
    const legacy = { ...(record.d as Record<string, unknown>) };
    delete legacy.webScavengeTick;
    delete legacy.webNutrientsThisTick;
    expect(readVersioned(PlayerSnapshot, { v: 2, d: legacy })).toMatchObject({
      webScavengeTick: -1,
      webNutrientsThisTick: 0,
    });
    const before = spiders.gold();
    for (const loss of [0, -1, NaN, Infinity]) {
      expect(spiders.addWebScavengeIncome(loss)).toBe(0n);
    }
    expect(spiders.gold()).toBe(before);
  });
});
