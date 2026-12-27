import { SPECIES_IDS, SpeciesId } from "@openfront/engine-api/game/Colony";
import {
  PlayerInfo,
  PlayerType,
  Structures,
  UnitType,
} from "@openfront/engine-api/game/GameTypes";
import { IntentSchema } from "@openfront/engine-api/Schemas";
import {
  OTHER_INDEX_BUILT,
  OTHER_INDEX_CAPTURE,
  unitTypeToOtherUnit,
} from "@openfront/engine-api/StatsSchemas";
import { PseudoRandom } from "@openfront/engine-lib/PseudoRandom";
import {
  isSpeciesStructure,
  SPECIALIST_STRUCTURES,
  specialistStructureDefinition,
  speciesStructureFor,
} from "@openfront/engine-lib/SpeciesStructures";
import { ConstructionExecution } from "@openfront/engine/execution/ConstructionExecution";
import { NationStructureBehavior } from "@openfront/engine/execution/nation/NationStructureBehavior";
import { PlayerExecution } from "@openfront/engine/execution/PlayerExecution";
import { Game } from "@openfront/engine/game/Game";
import { snapshotGame } from "@openfront/engine/snapshot/GameSnapshot";
import { setup } from "./util/Setup";
import { diffSnapshots, roundTrip } from "./util/Snapshot";

function advance(game: Game, count: number): void {
  for (let i = 0; i < count; i++) game.executeNextTick();
}

function colonyInfo(species: SpeciesId, id = species): PlayerInfo {
  return new PlayerInfo(
    `${species} colony`,
    PlayerType.Human,
    `${id}-client`,
    id,
    false,
    null,
    [],
    null,
    null,
    species,
  );
}

async function colony(species: SpeciesId, instantBuild = true) {
  const game = await setup("plains", { topAnts: true, instantBuild }, [
    colonyInfo(species),
  ]);
  const player = game.player(species);
  for (let x = 2; x < 98; x++)
    for (let y = 2; y < 98; y++) player.conquer(game.ref(x, y));
  player.setSpawnTile(game.ref(50, 50));
  player.addGold(5_000_000n);
  return { game, player };
}

describe("TopAnts species specialist structures", () => {
  test.each(SPECIES_IDS)(
    "%s keeps common structures and can only construct its own specialist",
    async (species) => {
      const { game, player } = await colony(species);
      const tile = game.ref(50, 50);
      for (const type of [
        UnitType.City,
        UnitType.DefensePost,
        UnitType.Factory,
      ]) {
        expect(player.canBuild(type, tile)).not.toBe(false);
      }
      for (const candidate of SPECIES_IDS) {
        const type = speciesStructureFor(candidate);
        expect(Structures.has(type)).toBe(true);
        expect(game.config().isUnitDisabled(type)).toBe(false);
        expect(player.canBuild(type, tile) !== false).toBe(
          candidate === species,
        );
        if (candidate !== species) {
          expect(() => player.buildUnit(type, tile, {})).toThrow(
            "Cannot build specialist",
          );
        }
      }

      const type = speciesStructureFor(species);
      const cost = game.unitInfo(type).cost(game, player);
      expect(cost).toBe(BigInt(SPECIALIST_STRUCTURES[type].cost));
      const before = player.gold();
      game.addExecution(new ConstructionExecution(player, type, tile));
      advance(game, 2);
      const specialist = player.units(type)[0];
      expect(specialist.isUnderConstruction()).toBe(false);
      expect(specialist.level()).toBe(1);
      expect(player.gold()).toBe(before - cost);
      expect(player.canUpgradeUnit(specialist)).toBe(false);
      const key = unitTypeToOtherUnit[type];
      expect(
        game.stats().getPlayerStats(player)?.units?.[key]?.[OTHER_INDEX_BUILT],
      ).toBe(1n);
    },
  );

  test("pending construction counts toward global specialist limits", async () => {
    const { game, player } = await colony("ants", false);
    const type = UnitType.AntBroodChamber;
    game.addExecution(
      new ConstructionExecution(player, type, game.ref(20, 50)),
    );
    game.addExecution(
      new ConstructionExecution(player, type, game.ref(70, 50)),
    );
    const before = player.gold();
    advance(game, 2);
    const chamber = player.units(type)[0];
    expect(player.units(type)).toHaveLength(1);
    expect(chamber.isUnderConstruction()).toBe(true);
    expect(player.gold()).toBe(before - 150_000n);
    expect(player.canBuild(type, game.ref(70, 50))).toBe(false);
    advance(game, 52);
    expect(chamber.isUnderConstruction()).toBe(false);
    expect(player.canBuild(type, game.ref(70, 50))).toBe(false);
    chamber.delete();
    expect(player.canBuild(type, game.ref(70, 50))).not.toBe(false);
  });

  test.each([UnitType.TermiteBastion, UnitType.SpiderWebNest] as const)(
    "%s prices repeated local coverage with the original cost escalation",
    async (type) => {
      const { game, player } = await colony(
        specialistStructureDefinition(type).speciesId,
      );
      for (const [x, expected] of [
        [10, 150_000],
        [35, 300_000],
        [60, 450_000],
        [85, 450_000],
      ]) {
        expect(game.unitInfo(type).cost(game, player)).toBe(BigInt(expected));
        expect(player.canBuild(type, game.ref(x, 50))).not.toBe(false);
        game.addExecution(
          new ConstructionExecution(player, type, game.ref(x, 50)),
        );
        advance(game, 2);
      }
      expect(player.units(type)).toHaveLength(4);
      expect(game.unitInfo(UnitType.DefensePost).cost(game, player)).toBe(
        50_000n,
      );
    },
  );

  test("captured specialists retain type, cost the captor nothing, and round-trip", async () => {
    const { game, player } = await colony("ants");
    const specialist = player.buildUnit(
      UnitType.AntBroodChamber,
      game.ref(30, 50),
      {},
    );
    const captor = game.addPlayer(colonyInfo("beetles"));
    captor.conquer(specialist.tile());
    captor.setSpawnTile(specialist.tile());
    const before = captor.gold();
    captor.captureUnit(specialist);
    expect(specialist.owner()).toBe(captor);
    expect(specialist.type()).toBe(UnitType.AntBroodChamber);
    expect(captor.gold()).toBe(before);
    expect(player.units(UnitType.AntBroodChamber)).toHaveLength(0);
    expect(captor.canBuild(UnitType.AntBroodChamber, specialist.tile())).toBe(
      false,
    );
    expect(
      game.stats().getPlayerStats(captor)?.units?.brood?.[OTHER_INDEX_CAPTURE],
    ).toBe(1n);
    const { restored } = await roundTrip(game, "plains");
    expect(diffSnapshots(snapshotGame(game), snapshotGame(restored))).toEqual(
      [],
    );
    expect(restored.unit(specialist.id())?.type()).toBe(
      UnitType.AntBroodChamber,
    );
    expect(restored.unit(specialist.id())?.owner().id()).toBe(captor.id());
  });

  test("construction state restores and completes using the original execution", async () => {
    const { game, player } = await colony("butterflies", false);
    game.addExecution(
      new ConstructionExecution(
        player,
        UnitType.ButterflyMigrationRoost,
        game.ref(50, 50),
      ),
    );
    advance(game, 20);
    const { restored } = await roundTrip(game, "plains");
    expect(diffSnapshots(snapshotGame(game), snapshotGame(restored))).toEqual(
      [],
    );
    advance(game, 40);
    advance(restored, 40);
    expect(diffSnapshots(snapshotGame(game), snapshotGame(restored))).toEqual(
      [],
    );
    expect(
      restored
        .player("butterflies")
        .units(UnitType.ButterflyMigrationRoost)[0]
        .isUnderConstruction(),
    ).toBe(false);
  });

  test("the original player execution captures specialists when their ground is taken", async () => {
    const { game, player } = await colony("ants");
    const specialist = player.buildUnit(
      UnitType.AntBroodChamber,
      game.ref(30, 50),
      {},
    );
    const captor = game.addPlayer(colonyInfo("termites"));
    captor.conquer(specialist.tile());
    captor.setSpawnTile(specialist.tile());
    game.addExecution(new PlayerExecution(player));
    advance(game, 2);
    expect(specialist.isActive()).toBe(true);
    expect(specialist.owner()).toBe(captor);
    expect(captor.units(UnitType.AntBroodChamber)).toContain(specialist);
  });

  test.each(SPECIES_IDS)(
    "original nation construction builds a %s specialist after its nest and chamber",
    async (species) => {
      const { game, player } = await colony(species);
      player.buildUnit(UnitType.City, game.ref(30, 30), {});
      player.buildUnit(UnitType.Factory, game.ref(70, 70), {});
      const behavior = new NationStructureBehavior(
        new PseudoRandom(7),
        game,
        player,
      );
      Object.assign(behavior, { placementsCount: 2 });
      const type = speciesStructureFor(species);
      const before = player.gold();
      expect(behavior.handleStructures()).toBe(true);
      advance(game, 2);
      expect(player.units(type)).toHaveLength(1);
      expect(player.gold()).toBe(
        before - BigInt(SPECIALIST_STRUCTURES[type].cost),
      );
      expect(player.gold()).toBeGreaterThanOrEqual(125_000n);
    },
  );

  test("nation specialists wait for the original economy and a nutrient reserve", async () => {
    const { game, player } = await colony("ants");
    const behavior = new NationStructureBehavior(
      new PseudoRandom(7),
      game,
      player,
    );
    Object.assign(behavior, { placementsCount: 2 });
    const attempt = () =>
      (
        behavior as unknown as { maybeBuildSpeciesStructure(): boolean }
      ).maybeBuildSpeciesStructure();
    expect(attempt()).toBe(false);
    player.buildUnit(UnitType.City, game.ref(30, 30), {});
    player.buildUnit(UnitType.Factory, game.ref(70, 70), {});
    player.removeGold(player.gold() - 150_000n);
    expect(attempt()).toBe(false);
    player.addGold(250_000n);
    expect(attempt()).toBe(true);
    advance(game, 2);
    expect(player.units(UnitType.AntBroodChamber)).toHaveLength(1);
    expect(attempt()).toBe(false);
  });

  test("new specialist intents validate, but original games keep them disabled", async () => {
    const game = await setup("plains");
    for (const type of Object.values(UnitType)) {
      expect(game.config().isUnitDisabled(type)).toBe(isSpeciesStructure(type));
      if (isSpeciesStructure(type)) {
        expect(
          IntentSchema.safeParse({ type: "build_unit", unit: type, tile: 0 })
            .success,
        ).toBe(true);
      }
    }
  });
});
