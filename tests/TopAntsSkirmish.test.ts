import {
  Cell,
  Difficulty,
  Nation,
  PlayerInfo,
  PlayerType,
  UnitType,
} from "@openfront/engine-api/game/GameTypes";
import { Intent } from "@openfront/engine-api/Schemas";
import { Executor } from "@openfront/engine/execution/ExecutionManager";
import { NationExecution } from "@openfront/engine/execution/NationExecution";
import { SpawnExecution } from "@openfront/engine/execution/SpawnExecution";
import { WinCheckExecution } from "@openfront/engine/execution/WinCheckExecution";
import { Game, Player } from "@openfront/engine/game/Game";
import { setup } from "./util/Setup";
import { UseRealAttackLogic } from "./util/TestConfig";

const GAME_ID = "ant-termite-skirmish";

async function skirmish(difficulty = Difficulty.Easy, startingGold = 0) {
  const human = new PlayerInfo(
    "Ant Colony",
    PlayerType.Human,
    "ants-client",
    "ants",
  );
  const termiteInfo = new PlayerInfo(
    "Termite Colony",
    PlayerType.Nation,
    null,
    "termites",
  );
  const nation = new Nation(new Cell(45, 25), termiteInfo);
  const game = await setup(
    "plains",
    {
      topAnts: true,
      difficulty,
      startingGold,
      bots: 0,
      nations: 1,
      customAllianceDuration: 0,
      doomsdayClock: { enabled: false },
    },
    [human],
    undefined,
    UseRealAttackLogic,
    false,
    [nation],
  );
  game.addExecution(
    new NationExecution(GAME_ID, nation),
    new WinCheckExecution(),
    new SpawnExecution(GAME_ID, human, game.ref(25, 25)),
  );
  const executor = new Executor(game, GAME_ID, "ants-client");
  return {
    game,
    ants: game.player("ants"),
    termites: game.player("termites"),
    executor,
  };
}

function turn(game: Game, executor: Executor, intents: Intent[]) {
  game.addExecution(
    ...executor.createExecs({
      turnNumber: game.ticks(),
      intents: intents.map((intent) => ({
        ...intent,
        clientID: "ants-client",
      })),
    }),
  );
  game.executeNextTick();
}

function landAttack(player: Player, enemy: Player): Intent | null {
  if (!player.isAlive() || player.troops() < 5_000) return null;
  const enemyBorder = player.sharesBorderWith(enemy);
  const wilderness = player.nearby().some((p) => !p.isPlayer());
  if (!enemyBorder && !wilderness) return null;
  return {
    type: "attack",
    targetID: enemyBorder ? enemy.id() : null,
    troops: Math.floor(player.troops() * (enemyBorder ? 0.55 : 0.25)),
  };
}

describe("complete offline TopAnts skirmishes", () => {
  test("original AI expands, grows and defeats an idle human colony", async () => {
    const { game, ants, termites, executor } = await skirmish();
    for (let tick = 0; tick < 9_000 && game.getWinner() === null; tick++)
      turn(game, executor, []);
    expect(game.getWinner() === termites).toBe(true);
    expect(termites.numTilesOwned()).toBeGreaterThan(game.numLandTiles() * 0.8);
    expect(termites.troops()).toBeGreaterThan(0);
    expect(ants.colonyState()?.species).toBe("ants");
    expect(termites.colonyState()?.species).toBe("termites");
    expect(
      game
        .units()
        .every((unit) =>
          [UnitType.City, UnitType.DefensePost].includes(unit.type()),
        ),
    ).toBe(true);
  });

  test("normal human attacks, nests and research complete a victory against the original termite AI", async () => {
    const { game, ants, termites, executor } = await skirmish(
      Difficulty.Easy,
      250_000,
    );
    let sawTermiteAttack = false;
    let sawTermiteDefense = false;
    let sawTermiteGrowth = false;
    let sawNest = false;
    let sawEvolution = false;
    let previousTermiteTroops = termites.troops();
    for (let tick = 0; tick < 9_000 && game.getWinner() === null; tick++) {
      const intents: Intent[] = [];
      if (tick % 50 === 0 && ants.hasSpawned()) {
        const attack = landAttack(ants, termites);
        if (attack) intents.push(attack);
        const spawn = ants.spawnTile();
        if (
          spawn !== undefined &&
          ants.units(UnitType.City).length === 0 &&
          ants.canBuild(UnitType.City, spawn) !== false
        ) {
          intents.push({
            type: "build_unit",
            unit: UnitType.City,
            tile: spawn,
          });
        } else if (
          !ants.colonyState()?.evolutions.brood &&
          ants.gold() >= 100_000n
        ) {
          intents.push({ type: "research_evolution", evolution: "brood" });
        }
      }
      turn(game, executor, intents);
      sawTermiteAttack ||= termites.outgoingAttacks().length > 0;
      sawTermiteDefense ||= termites
        .incomingAttacks()
        .some((attack) => attack.attacker() === ants);
      sawTermiteGrowth ||= termites.troops() > previousTermiteTroops;
      previousTermiteTroops = termites.troops();
      sawNest ||= ants
        .units(UnitType.City)
        .some((nest) => !nest.isUnderConstruction());
      sawEvolution ||= (ants.colonyState()?.evolutions.brood ?? 0) > 0;
    }
    expect(game.getWinner() === ants).toBe(true);
    expect(sawTermiteAttack).toBe(true);
    expect(sawTermiteDefense).toBe(true);
    expect(sawTermiteGrowth).toBe(true);
    expect(sawNest).toBe(true);
    expect(sawEvolution).toBe(true);
    expect(ants.numTilesOwned()).toBeGreaterThan(game.numLandTiles() * 0.8);
    expect(
      game
        .units()
        .every((unit) =>
          [UnitType.City, UnitType.DefensePost].includes(unit.type()),
        ),
    ).toBe(true);
  });
});
