import {
  Difficulty,
  PlayerInfo,
  PlayerType,
  TerrainType,
  UnitType,
} from "@openfront/engine-api/game/GameTypes";
import { GameStartInfo, IntentSchema } from "@openfront/engine-api/Schemas";
import { evolutionResearchStatus } from "@openfront/engine-lib/ColonyDefinitions";
import { PseudoRandom } from "@openfront/engine-lib/PseudoRandom";
import { AttackLogicInput } from "@openfront/engine/configuration/EngineConfig";
import { AttackExecution } from "@openfront/engine/execution/AttackExecution";
import { ConstructionExecution } from "@openfront/engine/execution/ConstructionExecution";
import { Executor } from "@openfront/engine/execution/ExecutionManager";
import { ResearchEvolutionExecution } from "@openfront/engine/execution/ResearchEvolutionExecution";
import { createNationsForGame } from "@openfront/engine/game/NationCreation";
import { PlayerImpl } from "@openfront/engine/game/PlayerImpl";
import { snapshotGame } from "@openfront/engine/snapshot/GameSnapshot";
import { setup } from "./util/Setup";
import { diffSnapshots, roundTrip } from "./util/Snapshot";
import { UseRealAttackLogic } from "./util/TestConfig";

async function colonies(topAnts = true) {
  const game = await setup(
    "plains",
    { topAnts, difficulty: Difficulty.Hard, instantBuild: true },
    [],
    undefined,
    UseRealAttackLogic,
  );
  const ants = game.addPlayer(
    new PlayerInfo("Ant Colony", PlayerType.Human, "ant-client", "ants"),
  );
  const termites = game.addPlayer(
    new PlayerInfo("Termite Colony", PlayerType.Nation, null, "termites"),
  );
  for (let x = 5; x < 15; x++)
    for (let y = 5; y < 15; y++) ants.conquer(game.ref(x, y));
  for (let x = 15; x < 25; x++)
    for (let y = 5; y < 15; y++) termites.conquer(game.ref(x, y));
  ants.setSpawnTile(game.ref(10, 10));
  termites.setSpawnTile(game.ref(20, 10));
  ants.addGold(2_000_000n);
  termites.addGold(2_000_000n);
  return { game, ants, termites };
}

function attackInput(): AttackLogicInput {
  return {
    terrain: TerrainType.Plains,
    attackTroops: 25_000,
    attacker: { type: PlayerType.Human, numTiles: 10_000 },
    defender: {
      type: PlayerType.Nation,
      numTiles: 10_000,
      troops: 25_000,
      isTraitor: false,
      isDisconnectedTeammate: false,
    },
    defenderHasDefensePost: true,
    falloutRatio: null,
    borderSize: 20,
  };
}

describe("TopAnts factions and evolution", () => {
  test("upstream mode retains neutral modifiers and every original unit", async () => {
    const { game, ants } = await colonies(false);
    expect(ants.colonyState()).toBeNull();
    expect(ants.colonyModifiers()).toEqual({
      reproduction: 1,
      capacity: 1,
      attackerLoss: 1,
      fortification: 1,
    });
    expect(
      Object.values(UnitType).every(
        (type) => !game.config().isUnitDisabled(type),
      ),
    ).toBe(true);
    expect(ants.researchEvolution("brood")).toBe(false);
  });

  test("one termite opponent has an insect identity and no national flag", () => {
    const nations = createNationsForGame(
      { config: { topAnts: true } } as GameStartInfo,
      [],
      [],
      1,
      new PseudoRandom(1),
    );
    expect(nations).toHaveLength(1);
    expect(nations[0].playerInfo.name).toBe("Termite Colony");
    expect(nations[0].playerInfo.nationFlag).toBeNull();
    expect(nations[0].playerInfo.playerType).toBe(PlayerType.Nation);
  });

  test("research checks prerequisites, levels, funds and species without spending on rejection", async () => {
    const { ants, termites } = await colonies();
    expect(ants.colonyState()?.species).toBe("ants");
    expect(termites.colonyState()?.species).toBe("termites");
    const before = ants.gold();
    expect(
      evolutionResearchStatus(ants.colonyState(), "capacity", before).reason,
    ).toBe("prerequisite");
    expect(ants.researchEvolution("capacity")).toBe(false);
    expect(ants.researchEvolution("chambers")).toBe(false);
    expect(ants.gold()).toBe(before);
    expect(ants.researchEvolution("brood")).toBe(true);
    expect(ants.gold()).toBe(before - 100_000n);
    expect(ants.researchEvolution("brood")).toBe(true);
    expect(ants.gold()).toBe(before - 300_000n);
    expect(ants.researchEvolution("brood")).toBe(false);
    expect(ants.gold()).toBe(before - 300_000n);
    expect(ants.researchEvolution("capacity")).toBe(true);
    expect(termites.researchEvolution("swarm")).toBe(false);
    expect(termites.researchEvolution("chambers")).toBe(true);
    termites.removeGold(termites.gold());
    expect(termites.researchEvolution("brood")).toBe(false);
    expect(
      evolutionResearchStatus(termites.colonyState(), "brood", termites.gold())
        .reason,
    ).toBe("funds");
  });

  test("purchases travel through original turn execution and emit immutable updates", async () => {
    const { game, ants } = await colonies();
    const original = ants.colonyState();
    ants.toUpdate();
    const before = ants.gold();
    const executor = new Executor(game, "evolution-game", "ant-client");
    game.addExecution(
      ...executor.createExecs({
        turnNumber: 0,
        intents: [
          {
            clientID: "ant-client",
            type: "research_evolution",
            evolution: "swarm",
          },
          {
            clientID: "ant-client",
            type: "research_evolution",
            evolution: "swarm",
          },
        ],
      }),
    );
    const updates = game.executeNextTick();
    expect(ants.gold()).toBe(before - 150_000n);
    expect(ants.colonyState()?.evolutions.swarm).toBe(1);
    expect(original?.evolutions.swarm).toBe(0);
    expect(ants.colonyState()).not.toBe(original);
    expect(
      Object.values(updates)
        .flat()
        .some(
          (update) =>
            "colony" in update && update.colony?.evolutions.swarm === 1,
        ),
    ).toBe(true);
    expect(ants.colonyModifiers().attackerLoss).toBe(0.9);
    expect(
      IntentSchema.safeParse({
        type: "research_evolution",
        evolution: "invalid",
      }).success,
    ).toBe(false);
  });

  test("research is unavailable before spawning and during spawn selection", async () => {
    const game = await setup(
      "plains",
      { topAnts: true },
      [],
      undefined,
      UseRealAttackLogic,
      false,
    );
    const player = game.addPlayer(
      new PlayerInfo("Ant Colony", PlayerType.Human, "ant-client", "ants"),
    );
    player.addGold(1_000_000n);
    expect(player.researchEvolution("brood")).toBe(false);
    player.conquer(game.ref(10, 10));
    player.setSpawnTile(game.ref(10, 10));
    expect(player.researchEvolution("brood")).toBe(false);
  });

  test("nest levels retain original capacity mechanics while brood increases reproduction", async () => {
    const { game, ants } = await colonies();
    const capBefore = game.config().maxTroops(ants);
    const nest = ants.buildUnit(UnitType.City, game.ref(10, 10), {});
    expect(game.config().maxTroops(ants) - capBefore).toBeCloseTo(
      250_000 * 1.05,
    );
    expect(ants.canUpgradeUnit(nest)).toBe(true);
    ants.upgradeUnit(nest);
    expect(nest.level()).toBe(2);
    expect(game.config().maxTroops(ants) - capBefore).toBeCloseTo(
      500_000 * 1.05,
    );
    const growthBefore = game.config().troopIncreaseRate(ants);
    expect(ants.researchEvolution("brood")).toBe(true);
    expect(game.config().troopIncreaseRate(ants)).toBeCloseTo(
      growthBefore * 1.1,
    );
    expect(ants.researchEvolution("capacity")).toBe(true);
    expect(game.config().maxTroops(ants)).toBeCloseTo(
      (capBefore + 500_000 * 1.05) * 1.1,
    );
  });

  test("colony modifiers affect existing combat math only in applicable situations", async () => {
    const { game, ants, termites } = await colonies();
    ants.researchEvolution("swarm");
    const input = attackInput();
    const original = game.config().attackLogic(input);
    const adapted = game.config().attackLogic({
      ...input,
      attackerLossMultiplier: ants.colonyModifiers().attackerLoss,
      fortificationMultiplier: termites.colonyModifiers().fortification,
    });
    expect(adapted.attackerTroopLoss).toBeCloseTo(
      original.attackerTroopLoss * 0.9 * 1.15,
    );
    expect(adapted.defenderTroopLoss).toBe(original.defenderTroopLoss);
    expect(adapted.tickFraction).toBeCloseTo(original.tickFraction * 1.15);
    const neutral = { ...input, defender: null };
    expect(
      game.config().attackLogic({
        ...neutral,
        attackerLossMultiplier: 0.9,
        fortificationMultiplier: 1.15,
      }),
    ).toEqual(game.config().attackLogic(neutral));
    const unfortified = { ...input, defenderHasDefensePost: false };
    expect(
      game
        .config()
        .attackLogic({ ...unfortified, fortificationMultiplier: 1.15 }),
    ).toEqual(game.config().attackLogic(unfortified));
  });

  test("original frontier attacks continue transferring ownership between colonies", async () => {
    const { game, ants, termites } = await colonies();
    ants.setTroops(500_000);
    termites.setTroops(10_000);
    ants.researchEvolution("swarm");
    const before = ants.numTilesOwned();
    game.addExecution(new AttackExecution(250_000, ants, termites.id()));
    for (let i = 0; i < 10; i++) game.executeNextTick();
    expect(ants.numTilesOwned()).toBeGreaterThan(before);
    expect(game.owner(game.ref(15, 10))).toBe(ants);
  });

  test("modern technology is gated in construction and reusable internal classes remain", async () => {
    const { game, ants } = await colonies();
    for (const type of Object.values(UnitType)) {
      expect(game.config().isUnitDisabled(type)).toBe(
        type !== UnitType.City && type !== UnitType.DefensePost,
      );
    }
    game.addExecution(
      new ConstructionExecution(ants, UnitType.MissileSilo, game.ref(10, 10)),
    );
    game.executeNextTick();
    game.executeNextTick();
    expect(ants.units(UnitType.MissileSilo)).toHaveLength(0);
    expect(ants.canBuild(UnitType.TransportShip, game.ref(10, 10))).toBe(false);
    expect(ants.canBuild(UnitType.City, game.ref(10, 10))).not.toBe(false);
  });

  test("queued research survives snapshot restore with identical state, hashes and future ticks", async () => {
    const { game, ants } = await colonies();
    // Research out of catalog order too: snapshot restore must remain canonical.
    ants.researchEvolution("swarm");
    ants.researchEvolution("brood");
    const hash = (ants as PlayerImpl).hash();
    game.addExecution(new ResearchEvolutionExecution(ants, "capacity"));
    const { restored } = await roundTrip(game, "plains");
    expect(restored.player("ants").colonyModifiers()).toEqual(
      ants.colonyModifiers(),
    );
    for (let i = 0; i < 5; i++) {
      game.executeNextTick();
      restored.executeNextTick();
    }
    expect((ants as PlayerImpl).hash()).not.toBe(hash);
    expect((restored.player("ants") as PlayerImpl).hash()).toBe(
      (ants as PlayerImpl).hash(),
    );
    expect(restored.player("ants").colonyState()?.evolutions.capacity).toBe(1);
    expect(diffSnapshots(snapshotGame(game), snapshotGame(restored))).toEqual(
      [],
    );
  });
});
