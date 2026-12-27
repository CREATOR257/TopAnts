import {
  ColonyStateSchema,
  RESEARCHABLE_EVOLUTION_IDS,
  SPECIES_IDS,
} from "@openfront/engine-api/game/Colony";
import {
  Difficulty,
  PlayerInfo,
  PlayerType,
  TerrainType,
  UnitType,
} from "@openfront/engine-api/game/GameTypes";
import { GameStartInfo, IntentSchema } from "@openfront/engine-api/Schemas";
import {
  computeColonyModifiers,
  DEFAULT_COLONY_MODIFIERS,
  evolutionResearchStatus,
} from "@openfront/engine-lib/ColonyDefinitions";
import { PseudoRandom } from "@openfront/engine-lib/PseudoRandom";
import { isSpeciesStructure } from "@openfront/engine-lib/SpeciesStructures";
import { AttackLogicInput } from "@openfront/engine/configuration/EngineConfig";
import { AttackExecution } from "@openfront/engine/execution/AttackExecution";
import { ConstructionExecution } from "@openfront/engine/execution/ConstructionExecution";
import { Executor } from "@openfront/engine/execution/ExecutionManager";
import { ResearchEvolutionExecution } from "@openfront/engine/execution/ResearchEvolutionExecution";
import { createNationsForGame } from "@openfront/engine/game/NationCreation";
import { PlayerImpl, PlayerState } from "@openfront/engine/game/PlayerImpl";
import {
  snapshotGame,
  snapshotGameData,
} from "@openfront/engine/snapshot/GameSnapshot";
import { encodeSnapshotValue } from "@openfront/engine/snapshot/SnapshotCodec";
import { setup } from "./util/Setup";
import { diffSnapshots, restoreTestGame, roundTrip } from "./util/Snapshot";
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
    expect(ants.colonyModifiers()).toEqual(DEFAULT_COLONY_MODIFIERS);
    expect(
      Object.values(UnitType).every(
        (type) =>
          game.config().isUnitDisabled(type) === isSpeciesStructure(type),
      ),
    ).toBe(true);
    expect(ants.researchEvolution("brood")).toBe(false);
  });

  test("a configured AI opponent has an insect identity and no national flag", () => {
    const nations = createNationsForGame(
      {
        players: [],
        config: { topAnts: true, nations: 1 },
      } as unknown as GameStartInfo,
      [],
      [],
      1,
      new PseudoRandom(1),
    );
    expect(nations).toHaveLength(1);
    expect(nations[0].playerInfo.name).toMatch(
      /Ant|Termite|Spider|Beetle|Butterfly/,
    );
    expect(SPECIES_IDS).toContain(nations[0].playerInfo.speciesId);
    expect(nations[0].playerInfo.nationFlag).toBeNull();
    expect(nations[0].playerInfo.playerType).toBe(PlayerType.Nation);
  });

  test("both species can research all three upgrades and retired research never spends nutrients", async () => {
    const { ants, termites } = await colonies();
    expect(ants.colonyState()?.species).toBe("ants");
    expect(termites.colonyState()?.species).toBe("termites");
    const before = ants.gold();
    expect(
      evolutionResearchStatus(ants.colonyState(), "capacity", before).reason,
    ).toBe("retired");
    expect(ants.researchEvolution("capacity")).toBe(false);
    expect(ants.gold()).toBe(before);
    expect(ants.researchEvolution("brood")).toBe(true);
    expect(ants.gold()).toBe(before - 100_000n);
    expect(ants.researchEvolution("brood")).toBe(true);
    expect(ants.gold()).toBe(before - 300_000n);
    expect(ants.researchEvolution("brood")).toBe(true);
    expect(ants.gold()).toBe(before - 600_000n);
    expect(ants.colonyState()?.evolutions.brood).toBe(3);
    for (const player of [ants, termites]) {
      expect(player.researchEvolution("swarm")).toBe(true);
      expect(player.researchEvolution("chambers")).toBe(true);
      expect(player.colonyModifiers().defenceResistance).toBeCloseTo(
        (player === ants ? 0.9 : 1) * 1.1,
      );
      expect(player.colonyModifiers().attackerLoss).toBe(0.9);
    }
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
    expect(ants.gold()).toBe(before - 450_000n);
    expect(ants.colonyState()?.evolutions.swarm).toBe(2);
    expect(original?.evolutions.swarm).toBe(0);
    expect(ants.colonyState()).not.toBe(original);
    expect(
      Object.values(updates)
        .flat()
        .some(
          (update) =>
            "colony" in update && update.colony?.evolutions.swarm === 2,
        ),
    ).toBe(true);
    expect(ants.colonyModifiers().attackerLoss).toBeCloseTo(0.9 / 1.1);
    expect(
      IntentSchema.safeParse({
        type: "research_evolution",
        evolution: "invalid",
      }).success,
    ).toBe(false);
  });

  test("all five named species keep their identities and can research the three shared evolutions", async () => {
    const { game } = await colonies();
    for (const [index, species] of SPECIES_IDS.entries()) {
      const player = game.addPlayer(
        new PlayerInfo(
          `Test ${species} colony`,
          PlayerType.Bot,
          null,
          `species-${species}`,
          false,
          null,
          [],
          null,
          null,
          species,
        ),
      );
      const startX = 30 + index * 10;
      for (let x = startX; x < startX + 5; x++)
        for (let y = 40; y < 45; y++) player.conquer(game.ref(x, y));
      player.setSpawnTile(game.ref(startX + 2, 42));
      player.addGold(10_000_000n);
      expect(player.colonyState()?.species).toBe(species);
      const originalModifiers = player.colonyModifiers();
      for (const id of RESEARCHABLE_EVOLUTION_IDS) {
        for (let level = 0; level < 3; level++) {
          const before = player.gold();
          const status = evolutionResearchStatus(
            player.colonyState(),
            id,
            before,
          );
          expect(status.available).toBe(true);
          expect(player.researchEvolution(id)).toBe(true);
          expect(player.gold()).toBe(before - status.cost!);
        }
      }
      expect(player.colonyModifiers().reproduction).toBeCloseTo(
        originalModifiers.reproduction * 1.3,
      );
      expect(player.colonyModifiers().defenceResistance).toBeCloseTo(
        originalModifiers.defenceResistance * 1.3,
      );
      expect(player.colonyModifiers().attackerLoss).toBeCloseTo(
        (originalModifiers.attackerLoss * 0.9) / 1.2,
      );
      for (const [key, value] of Object.entries(player.colonyModifiers())) {
        expect(Number.isFinite(value)).toBe(true);
        if (key === "reproductionNutrientCost")
          expect(value).toBeGreaterThanOrEqual(0);
        else expect(value).toBeGreaterThan(0);
      }
    }
    const { restored } = await roundTrip(game, "plains");
    for (const species of SPECIES_IDS) {
      const original = game.player(`species-${species}`) as PlayerImpl;
      const saved = restored.player(`species-${species}`) as PlayerImpl;
      expect(saved.colonyState()).toEqual(original.colonyState());
      expect(saved.colonyModifiers()).toEqual(original.colonyModifiers());
      expect(saved.hash()).toBe(original.hash());
    }
  });

  test("every evolution remains researchable past its former cap with exact increasing costs", async () => {
    const { ants, termites } = await colonies();
    ants.addGold(100_000_000n);
    termites.addGold(100_000_000n);
    for (const player of [ants, termites]) {
      for (const id of RESEARCHABLE_EVOLUTION_IDS) {
        const baseCost = id === "brood" ? 100_000n : 150_000n;
        for (let level = 0; level < 12; level++) {
          const before = player.gold();
          const status = evolutionResearchStatus(
            player.colonyState(),
            id,
            before,
          );
          expect(status).toMatchObject({
            available: true,
            level,
            cost: baseCost * BigInt(level + 1),
          });
          expect(player.researchEvolution(id)).toBe(true);
          expect(player.gold()).toBe(before - status.cost!);
          expect(player.colonyState()?.evolutions[id]).toBe(level + 1);
        }
      }
      expect(player.colonyModifiers().defenceResistance).toBeCloseTo(
        (player === ants ? 0.9 : 1) * 2.2,
      );
    }
    expect(ants.colonyModifiers().reproduction).toBeCloseTo(1.2 * 2.2);
    expect(ants.colonyModifiers().capacity).toBe(1.05);
    expect(termites.colonyModifiers().fortification).toBe(1);
    expect(ants.colonyModifiers().attackerLoss).toBeCloseTo(0.9 / 2.1);
  });

  test("large saved levels keep exact costs and finite positive combat modifiers", async () => {
    const { game } = await colonies();
    for (const level of [10, 1_000_000, Number.MAX_SAFE_INTEGER - 1]) {
      const state = ColonyStateSchema.parse({
        species: "ants",
        evolutions: {
          brood: level,
          capacity: level,
          swarm: level,
          chambers: level,
        },
      });
      const modifiers = computeColonyModifiers(state);
      for (const [key, value] of Object.entries(modifiers)) {
        expect(Number.isFinite(value)).toBe(true);
        if (key === "reproductionNutrientCost")
          expect(value).toBeGreaterThanOrEqual(0);
        else expect(value).toBeGreaterThan(0);
      }
      const cost = 150_000n * (BigInt(level) + 1n);
      expect(evolutionResearchStatus(state, "swarm", cost)).toMatchObject({
        available: true,
        cost,
      });
      expect(evolutionResearchStatus(state, "swarm", cost - 1n).reason).toBe(
        "funds",
      );
      const attack = game.config().attackLogic({
        ...attackInput(),
        attackerLossMultiplier: modifiers.attackerLoss,
      });
      expect(Number.isFinite(attack.attackerTroopLoss)).toBe(true);
      expect(attack.attackerTroopLoss).toBeGreaterThan(0);
      expect(attack.attackerTroopLoss).toBeLessThan(
        game.config().attackLogic(attackInput()).attackerTroopLoss,
      );
    }
    for (const level of [-1, 0.5, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
      expect(
        ColonyStateSchema.safeParse({
          species: "ants",
          evolutions: { brood: level },
        }).success,
      ).toBe(false);
    }
  });

  test("the numeric representation boundary cannot spend nutrients or corrupt a saved level", async () => {
    const { game } = await colonies();
    const data = snapshotGameData(game);
    const state = data.players
      .map((player) => player.d as PlayerState)
      .find((player) => player.info.id === "ants")!;
    state.colony = {
      species: "ants",
      evolutions: {
        ...state.colony!.evolutions,
        brood: Number.MAX_SAFE_INTEGER - 1,
      },
    };
    state.gold = 10_000_000_000_000_000_000_000n;
    const restored = await restoreTestGame(
      encodeSnapshotValue(data),
      "plains",
      UseRealAttackLogic,
    );
    const ants = restored.player("ants") as PlayerImpl;
    const before = ants.gold();
    expect(ants.researchEvolution("brood")).toBe(true);
    expect(ants.gold()).toBe(
      before - 100_000n * BigInt(Number.MAX_SAFE_INTEGER),
    );
    expect(ants.colonyState()?.evolutions.brood).toBe(Number.MAX_SAFE_INTEGER);
    const roundTripped = (await roundTrip(restored, "plains")).restored;
    const savedAnts = roundTripped.player("ants") as PlayerImpl;
    const colony = savedAnts.colonyState();
    const gold = savedAnts.gold();
    const hash = savedAnts.hash();
    expect(evolutionResearchStatus(colony, "brood", gold).reason).toBe(
      "numeric_limit",
    );
    expect(savedAnts.researchEvolution("brood")).toBe(false);
    expect(savedAnts.gold()).toBe(gold);
    expect(savedAnts.colonyState()).toBe(colony);
    expect(savedAnts.hash()).toBe(hash);
    expect(savedAnts.colonyState()?.evolutions.brood).toBe(
      Number.MAX_SAFE_INTEGER,
    );
    expect(
      diffSnapshots(snapshotGame(restored), snapshotGame(roundTripped)),
    ).toEqual([]);
  });

  test("retired capacity levels retain their effect across restore and active research", async () => {
    const { game, ants } = await colonies();
    const originalCapacity = game.config().maxTroops(ants);
    const data = snapshotGameData(game);
    const state = data.players
      .map((player) => player.d as PlayerState)
      .find((player) => player.info.id === "ants")!;
    state.colony = {
      species: "ants",
      evolutions: { ...state.colony!.evolutions, capacity: 3 },
    };
    const restored = await restoreTestGame(
      encodeSnapshotValue(data),
      "plains",
      UseRealAttackLogic,
    );
    const savedAnts = restored.player("ants") as PlayerImpl;
    expect(restored.config().maxTroops(savedAnts)).toBeCloseTo(
      originalCapacity * 1.3,
    );
    const before = savedAnts.gold();
    expect(savedAnts.researchEvolution("capacity")).toBe(false);
    expect(savedAnts.gold()).toBe(before);
    expect(savedAnts.researchEvolution("brood")).toBe(true);
    expect(savedAnts.colonyState()?.evolutions.capacity).toBe(3);
    expect(restored.config().maxTroops(savedAnts)).toBeCloseTo(
      originalCapacity * 1.3,
    );
    const again = (await roundTrip(restored, "plains")).restored;
    expect(again.player("ants").colonyState()?.evolutions.capacity).toBe(3);
    expect(again.player("ants").colonyModifiers()).toEqual(
      savedAnts.colonyModifiers(),
    );
    expect((again.player("ants") as PlayerImpl).hash()).toBe(savedAnts.hash());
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
    expect(ants.researchEvolution("capacity")).toBe(false);
    expect(game.config().maxTroops(ants)).toBeCloseTo(
      capBefore + 500_000 * 1.05,
    );
  });

  test("colony modifiers affect existing combat math only in applicable situations", async () => {
    const { game, ants, termites } = await colonies();
    ants.researchEvolution("swarm");
    termites.researchEvolution("chambers");
    const input = attackInput();
    const original = game.config().attackLogic(input);
    const adapted = game.config().attackLogic({
      ...input,
      attackerLossMultiplier: ants.colonyModifiers().attackerLoss,
      fortificationMultiplier: termites.colonyModifiers().fortification,
      defenceResistanceMultiplier: termites.colonyModifiers().defenceResistance,
    });
    expect(adapted.attackerTroopLoss).toBeCloseTo(
      original.attackerTroopLoss * 0.9 * 1.1,
    );
    expect(adapted.defenderTroopLoss).toBe(original.defenderTroopLoss);
    expect(adapted.tickFraction).toBeCloseTo(original.tickFraction * 1.1);
    const neutral = { ...input, defender: null };
    expect(
      game.config().attackLogic({
        ...neutral,
        attackerLossMultiplier: 0.9,
        fortificationMultiplier: 1.15,
        defenceResistanceMultiplier: 1.1,
      }),
    ).toEqual(game.config().attackLogic(neutral));
    const unfortified = { ...input, defenderHasDefensePost: false };
    const unfortifiedOriginal = game.config().attackLogic(unfortified);
    const unfortifiedAdapted = game.config().attackLogic({
      ...unfortified,
      fortificationMultiplier: 1.15,
      defenceResistanceMultiplier: 1.1,
    });
    expect(unfortifiedAdapted.attackerTroopLoss).toBeCloseTo(
      unfortifiedOriginal.attackerTroopLoss * 1.1,
    );
    expect(unfortifiedAdapted.tickFraction).toBeCloseTo(
      unfortifiedOriginal.tickFraction * 1.1,
    );
    expect(unfortifiedAdapted.defenderTroopLoss).toBe(
      unfortifiedOriginal.defenderTroopLoss,
    );
    expect(
      game.config().attackLogic({
        ...input,
        attackerLossMultiplier: 1,
        fortificationMultiplier: 1,
        defenceResistanceMultiplier: 1,
      }),
    ).toEqual(original);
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
    const supported = new Set([
      UnitType.City,
      UnitType.DefensePost,
      UnitType.Factory,
      UnitType.Train,
      UnitType.TransportShip,
    ]);
    for (const type of Object.values(UnitType)) {
      expect(game.config().isUnitDisabled(type)).toBe(
        !supported.has(type) && !isSpeciesStructure(type),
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
    ants.addGold(10_000_000n);
    // Research out of catalog order too: snapshot restore must remain canonical.
    for (let level = 0; level < 6; level++) {
      expect(ants.researchEvolution("swarm")).toBe(true);
      expect(ants.researchEvolution("brood")).toBe(true);
    }
    const hash = (ants as PlayerImpl).hash();
    game.addExecution(
      new ResearchEvolutionExecution(ants, "capacity"),
      new ResearchEvolutionExecution(ants, "chambers"),
    );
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
    expect(restored.player("ants").colonyState()?.evolutions.chambers).toBe(1);
    expect(restored.player("ants").colonyState()?.evolutions.capacity).toBe(0);
    expect(restored.player("ants").colonyState()?.evolutions.brood).toBe(6);
    expect(restored.player("ants").colonyState()?.evolutions.swarm).toBe(6);
    expect(diffSnapshots(snapshotGame(game), snapshotGame(restored))).toEqual(
      [],
    );
  });
});
