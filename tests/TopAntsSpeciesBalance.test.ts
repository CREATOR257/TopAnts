import { SpeciesId } from "@openfront/engine-api/game/Colony";
import {
  PlayerInfo,
  PlayerType,
  TerrainType,
  UnitType,
} from "@openfront/engine-api/game/GameTypes";
import { computeColonyModifiers } from "@openfront/engine-lib/ColonyDefinitions";
import { AttackLogicInput } from "@openfront/engine/configuration/EngineConfig";
import { AttackExecution } from "@openfront/engine/execution/AttackExecution";
import { Game } from "@openfront/engine/game/Game";
import { speciesFortificationAt } from "@openfront/engine/game/SpeciesCombat";
import { snapshotGame } from "@openfront/engine/snapshot/GameSnapshot";
import { setup } from "./util/Setup";
import { diffSnapshots, roundTrip } from "./util/Snapshot";
import { UseRealAttackLogic } from "./util/TestConfig";

function info(species: SpeciesId, id: string = species) {
  return new PlayerInfo(
    species,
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

class ObservedCombat extends UseRealAttackLogic {
  inputs: AttackLogicInput[] = [];
  attackLogic(input: AttackLogicInput) {
    this.inputs.push(input);
    return super.attackLogic(input);
  }
}

async function battle(
  attackerSpecies: SpeciesId,
  defenderSpecies: SpeciesId = "termites",
) {
  const game = await setup(
    "plains",
    { topAnts: true, instantBuild: true },
    [info(attackerSpecies, "attacker"), info(defenderSpecies, "defender")],
    undefined,
    ObservedCombat,
  );
  const attacker = game.player("attacker");
  const defender = game.player("defender");
  for (let x = 5; x < 45; x++)
    for (let y = 5; y < 45; y++) {
      (x < 25 ? attacker : defender).conquer(game.ref(x, y));
    }
  for (const player of [attacker, defender]) {
    player.setSpawnTile(game.ref(player === attacker ? 15 : 35, 25));
    player.setTroops(100_000);
    player.addGold(5_000_000n);
  }
  return { game, attacker, defender };
}

const input: AttackLogicInput = {
  terrain: TerrainType.Plains,
  attackTroops: 50_000,
  attacker: { type: PlayerType.Human, numTiles: 1000 },
  defender: {
    type: PlayerType.Human,
    numTiles: 1000,
    troops: 50_000,
    isTraitor: false,
    isDisconnectedTeammate: false,
  },
  defenderHasDefensePost: false,
  borderSize: 10,
  falloutRatio: null,
};

function runAttack(
  game: Game,
  attacker: ReturnType<Game["player"]>,
  targetID: string,
) {
  game.addExecution(new AttackExecution(25_000, attacker, targetID));
  for (let tick = 0; tick < 3; tick++) game.executeNextTick();
  return (game.config() as ObservedCombat).inputs;
}

describe("TopAnts meaningful species combat", () => {
  test("base strengths and weaknesses scale the original calculations", async () => {
    const { game } = await battle("ants");
    const baseline = game.config().attackLogic(input);
    for (const [species, resistance] of [
      ["ants", 0.9],
      ["butterflies", 0.85],
    ] as const) {
      const modifiers = computeColonyModifiers({ species, evolutions: {} });
      const defended = game
        .config()
        .attackLogic({
          ...input,
          defenceResistanceMultiplier: modifiers.defenceResistance,
        });
      expect(defended.attackerTroopLoss).toBeCloseTo(
        baseline.attackerTroopLoss * resistance,
      );
      expect(defended.tickFraction).toBeCloseTo(
        baseline.tickFraction * resistance,
      );
    }
    const beetles = computeColonyModifiers({
      species: "beetles",
      evolutions: {},
    });
    expect(beetles.reproductionNutrientCost).toBe(0.2);
    expect(
      game
        .config()
        .attackLogic({ ...input, attackerLossMultiplier: beetles.attackerLoss })
        .attackerTroopLoss,
    ).toBeCloseTo(baseline.attackerTroopLoss * 0.8);
    const neutral = { ...input, defender: null };
    const neutralBaseline = game.config().attackLogic(neutral);
    const termites = computeColonyModifiers({
      species: "termites",
      evolutions: {},
    });
    const expansion = game
      .config()
      .attackLogic({
        ...neutral,
        neutralExpansionCostMultiplier: termites.neutralExpansionCost,
      });
    expect(expansion.tickFraction).toBeCloseTo(
      neutralBaseline.tickFraction / 0.85,
    );
    expect(expansion.attackerTroopLoss).toBe(neutralBaseline.attackerTroopLoss);
  });

  test("real conquest uses beetle durability and spider open-ground penalties", async () => {
    const beetleBattle = await battle("beetles");
    const beetleInputs = runAttack(
      beetleBattle.game,
      beetleBattle.attacker,
      beetleBattle.defender.id(),
    );
    expect(beetleInputs.length).toBeGreaterThan(0);
    expect(
      beetleInputs.every((value) => value.attackerLossMultiplier === 0.8),
    ).toBe(true);
    expect(beetleBattle.attacker.numTilesOwned()).toBeGreaterThan(800);

    const spiderBattle = await battle("spiders");
    const spiderInputs = runAttack(
      spiderBattle.game,
      spiderBattle.attacker,
      spiderBattle.defender.id(),
    );
    expect(spiderInputs.length).toBeGreaterThan(0);
    expect(
      spiderInputs.every(
        (value) => value.openGroundAttackCostMultiplier === 1.15,
      ),
    ).toBe(true);

    const supportedBattle = await battle("spiders");
    supportedBattle.attacker.buildUnit(
      UnitType.SpiderWebNest,
      supportedBattle.game.ref(23, 25),
      {},
    );
    const supportedInputs = runAttack(
      supportedBattle.game,
      supportedBattle.attacker,
      supportedBattle.defender.id(),
    );
    expect(
      supportedInputs.some(
        (value) => value.openGroundAttackCostMultiplier === 1,
      ),
    ).toBe(true);
  });

  test("bastions double normal fort strength and web nests provide local defence without stacking", async () => {
    const { game, attacker, defender } = await battle("ants");
    const tile = game.ref(25, 25);
    const normal = defender.buildUnit(
      UnitType.DefensePost,
      game.ref(35, 25),
      {},
    );
    expect(speciesFortificationAt(game, tile, defender)).toEqual({
      strength: 0,
      hasWebNest: false,
    });
    const bastion = defender.buildUnit(
      UnitType.TermiteBastion,
      game.ref(35, 25),
      {},
    );
    expect(speciesFortificationAt(game, tile, defender).strength).toBe(2);
    bastion.setUnderConstruction(true);
    expect(speciesFortificationAt(game, tile, defender).strength).toBe(0);
    bastion.setUnderConstruction(false);
    const inputs = runAttack(game, attacker, defender.id());
    expect(
      inputs.some(
        (value) =>
          value.defenderHasDefensePost && value.fortificationMultiplier === 2,
      ),
    ).toBe(true);
    const fortified = game
      .config()
      .attackLogic({ ...input, defenderHasDefensePost: true });
    const doubled = game
      .config()
      .attackLogic({
        ...input,
        defenderHasDefensePost: true,
        fortificationMultiplier: 2,
      });
    expect(doubled.attackerTroopLoss).toBeCloseTo(
      fortified.attackerTroopLoss * 2,
    );
    expect(doubled.tickFraction).toBeCloseTo(fortified.tickFraction * 2);
    normal.delete();
    bastion.delete();

    const spider = game.addPlayer(info("spiders"));
    spider.addGold(5_000_000n);
    for (const [x, y] of [
      [70, 70],
      [75, 70],
    ])
      spider.conquer(game.ref(x, y));
    const web = spider.buildUnit(UnitType.SpiderWebNest, game.ref(70, 70), {});
    spider.buildUnit(UnitType.SpiderWebNest, game.ref(75, 70), {});
    expect(speciesFortificationAt(game, game.ref(72, 70), spider)).toEqual({
      strength: 1.5,
      hasWebNest: true,
    });
    expect(speciesFortificationAt(game, game.ref(5, 70), spider).strength).toBe(
      0,
    );
    attacker.conquer(web.tile());
    expect(speciesFortificationAt(game, game.ref(44, 70), spider)).toEqual({
      strength: 0,
      hasWebNest: false,
    });
  });

  test("specialist effects track completion, captured ground, research, deletion and snapshots", async () => {
    const { game, attacker: ants, defender: termites } = await battle("ants");
    const original = ants.colonyModifiers();
    expect(original.reproduction).toBe(1.2);
    expect(ants.colonyModifiers()).toBe(original);
    const chamber = ants.buildUnit(
      UnitType.AntBroodChamber,
      game.ref(15, 25),
      {},
    );
    chamber.setUnderConstruction(true);
    expect(ants.colonyModifiers().reproduction).toBe(1.2);
    chamber.setUnderConstruction(false);
    expect(ants.colonyModifiers().reproduction).toBeCloseTo(1.32);
    expect(ants.researchEvolution("brood")).toBe(true);
    expect(ants.colonyModifiers().reproduction).toBeCloseTo(1.32 * 1.1);
    termites.conquer(chamber.tile());
    expect(ants.colonyModifiers().reproduction).toBeCloseTo(1.2 * 1.1);
    termites.captureUnit(chamber);
    expect(termites.colonyModifiers().reproduction).toBeCloseTo(1.1);
    const { restored } = await roundTrip(game, "plains");
    expect(restored.player(termites.id()).colonyModifiers()).toEqual(
      termites.colonyModifiers(),
    );
    expect(diffSnapshots(snapshotGame(game), snapshotGame(restored))).toEqual(
      [],
    );
    chamber.delete();
    expect(termites.colonyModifiers().reproduction).toBe(1);
    expect(
      computeColonyModifiers({ species: "ants", evolutions: {} }, [
        UnitType.AntBroodChamber,
        UnitType.BeetleNursery,
      ]).reproduction,
    ).toBeCloseTo(1.32);
  });

  test("configured human species works without changing explicit bot identities", async () => {
    const game = await setup("plains", {
      topAnts: true,
      topAntsSpecies: "butterflies",
    });
    expect(
      game
        .addPlayer(
          new PlayerInfo("Human", PlayerType.Human, "human-client", "human"),
        )
        .colonyState()?.species,
    ).toBe("butterflies");
    expect(game.addPlayer(info("beetles")).colonyState()?.species).toBe(
      "beetles",
    );
  });
});
