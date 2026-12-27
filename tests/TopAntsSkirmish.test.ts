import {
  Cell,
  Difficulty,
  GameMapSize,
  GameMapType,
  GameMode,
  GameType,
  Nation,
  PlayerInfo,
  PlayerType,
  UnitType,
} from "@openfront/engine-api/game/GameTypes";
import { GameStartInfo, Intent } from "@openfront/engine-api/Schemas";
import { evolutionResearchStatus } from "@openfront/engine-lib/ColonyDefinitions";
import { colonyIdentity } from "@openfront/engine-lib/ColonyNames";
import { PseudoRandom } from "@openfront/engine-lib/PseudoRandom";
import { Executor } from "@openfront/engine/execution/ExecutionManager";
import { NationAllianceBehavior } from "@openfront/engine/execution/nation/NationAllianceBehavior";
import { NationEmojiBehavior } from "@openfront/engine/execution/nation/NationEmojiBehavior";
import { NationWarshipBehavior } from "@openfront/engine/execution/nation/NationWarshipBehavior";
import { NationExecution } from "@openfront/engine/execution/NationExecution";
import { SpawnExecution } from "@openfront/engine/execution/SpawnExecution";
import { AiAttackBehavior } from "@openfront/engine/execution/utils/AiAttackBehavior";
import { WinCheckExecution } from "@openfront/engine/execution/WinCheckExecution";
import { Game, Player } from "@openfront/engine/game/Game";
import { createNationsForGame } from "@openfront/engine/game/NationCreation";
import { GameRunner } from "@openfront/engine/GameRunner";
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
          [
            UnitType.City,
            UnitType.DefensePost,
            UnitType.Factory,
            UnitType.Train,
            UnitType.TransportShip,
          ].includes(unit.type()),
        ),
    ).toBe(true);
  });

  test("normal human attacks, nests and research complete a victory against the original termite AI", async () => {
    const { game, ants, termites, executor } = await skirmish(
      Difficulty.Easy,
      600_000,
    );
    let sawTermiteAttack = false;
    let sawTermiteDefense = false;
    let sawTermiteGrowth = false;
    let sawNest = false;
    const upgrades = ["brood", "swarm", "chambers"] as const;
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
        } else {
          const evolution = upgrades.find(
            (id) =>
              !ants.colonyState()?.evolutions[id] &&
              evolutionResearchStatus(ants.colonyState(), id, ants.gold())
                .available,
          );
          if (evolution)
            intents.push({ type: "research_evolution", evolution });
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
    }
    expect(game.getWinner() === ants).toBe(true);
    expect(sawTermiteAttack).toBe(true);
    expect(sawTermiteDefense).toBe(true);
    expect(sawTermiteGrowth).toBe(true);
    expect(sawNest).toBe(true);
    for (const evolution of upgrades)
      expect(ants.colonyState()?.evolutions[evolution]).toBeGreaterThan(0);
    expect(ants.numTilesOwned()).toBeGreaterThan(game.numLandTiles() * 0.8);
    expect(
      game
        .units()
        .every((unit) =>
          [
            UnitType.City,
            UnitType.DefensePost,
            UnitType.Factory,
            UnitType.Train,
            UnitType.TransportShip,
          ].includes(unit.type()),
        ),
    ).toBe(true);
  });
});

describe("restored original map opponents", () => {
  function start(nations: number | "default" | "disabled"): GameStartInfo {
    return {
      gameID: GAME_ID,
      players: [],
      lobbyCreatedAt: 0,
      config: {
        topAnts: true,
        gameType: GameType.Singleplayer,
        gameMap: GameMapType.World,
        gameMapSize: GameMapSize.Normal,
        gameMode: GameMode.FFA,
        difficulty: Difficulty.Easy,
        nations,
        bots: 12,
        donateGold: false,
        donateTroops: false,
        infiniteGold: false,
        infiniteTroops: false,
        instantBuild: false,
        randomSpawn: false,
      },
    };
  }

  test("keeps the map's original nation count and locations while replacing their human identities", () => {
    const manifest = [
      {
        name: "First Country",
        flag: "us",
        coordinates: [20, 20] as [number, number],
      },
      {
        name: "Second Country",
        flag: "gb",
        coordinates: [70, 70] as [number, number],
      },
    ];
    const nations = createNationsForGame(
      start("default"),
      manifest,
      [],
      1,
      new PseudoRandom(42),
    );
    expect(nations).toHaveLength(2);
    expect(
      nations.map((nation) => [nation.spawnCell?.x, nation.spawnCell?.y]),
    ).toEqual([
      [20, 20],
      [70, 70],
    ]);
    expect(
      nations.map((nation) => ({
        name: nation.playerInfo.name,
        species: nation.playerInfo.speciesId,
      })),
    ).toEqual(
      manifest.map((nation, index) => colonyIdentity(nation.name, index + 1)),
    );
    expect(
      nations.every((nation) => nation.playerInfo.nationFlag === null),
    ).toBe(true);
    expect(
      createNationsForGame(
        start("disabled"),
        manifest,
        [],
        1,
        new PseudoRandom(42),
      ),
    ).toHaveLength(0);
    expect(
      createNationsForGame(start(7), manifest, [], 1, new PseudoRandom(42)),
    ).toHaveLength(7);
    const repeat = createNationsForGame(
      start("default"),
      manifest,
      [],
      1,
      new PseudoRandom(42),
    );
    expect(repeat.map((nation) => nation.playerInfo.id)).toEqual(
      nations.map((nation) => nation.playerInfo.id),
    );
  });

  test("the original runner spawns real Bot players whose existing AI grows and conquers", async () => {
    const human = new PlayerInfo(
      "Ant Colony",
      PlayerType.Human,
      "ants-client",
      "ants",
    );
    const game = await setup(
      "plains",
      {
        ...start("disabled").config,
        customAllianceDuration: 0,
        doomsdayClock: { enabled: false },
      },
      [human],
      undefined,
      UseRealAttackLogic,
      false,
    );
    const executor = new Executor(game, GAME_ID, "ants-client");
    new GameRunner(game, executor, () => {}).init();
    game.addExecution(new SpawnExecution(GAME_ID, human, game.ref(25, 25)));
    for (let tick = 0; tick < 500; tick++) turn(game, executor, []);
    const bots = game
      .players()
      .filter((player) => player.type() === PlayerType.Bot);
    expect(bots).toHaveLength(12);
    expect(
      bots.every((bot) => bot.colonyState()?.species === bot.info().speciesId),
    ).toBe(true);
    expect(
      new Set(bots.map((bot) => bot.colonyState()?.species)).size,
    ).toBeGreaterThan(1);
    expect(bots.some((bot) => bot.numTilesOwned() > 20)).toBe(true);
    expect(bots.some((bot) => bot.troops() > 1_000)).toBe(true);
  });
});

describe("original cross-water migration in TopAnts", () => {
  async function migration(mainlandType: PlayerType) {
    const mainlandInfo = new PlayerInfo(
      "Mainland Colony",
      mainlandType,
      "ants-client",
      "mainland",
    );
    const islandInfo = new PlayerInfo(
      "Island Colony",
      PlayerType.Nation,
      null,
      "island",
    );
    const game = await setup(
      "ocean_and_land",
      {
        topAnts: true,
        difficulty: Difficulty.Medium,
        customAllianceDuration: 0,
      },
      [mainlandInfo, islandInfo],
      undefined,
      UseRealAttackLogic,
    );
    const mainland = game.player("mainland");
    const island = game.player("island");
    game.map().forEachTile((tile) => {
      if (game.isLand(tile))
        (game.x(tile) <= 7 ? mainland : island).conquer(tile);
    });
    mainland.setTroops(100_000);
    island.setTroops(1);
    return { game, mainland, island };
  }

  function crossWater(game: Game, attacker: Player, target: Player) {
    let migrationStarted = false;
    let crossedWater = false;
    let sawBeachhead = false;
    let sawProgressiveConquest = false;
    const initialLand = attacker.numTilesOwned();
    const targetLand = target.numTilesOwned();
    for (let tick = 0; tick < 100 && target.isAlive(); tick++) {
      game.executeNextTick();
      const swarms = attacker.units(UnitType.TransportShip);
      migrationStarted ||= swarms.length > 0;
      crossedWater ||= swarms.some((swarm) => game.isWater(swarm.tile()));
      const captured = attacker.numTilesOwned() - initialLand;
      sawBeachhead ||= captured > 0 && captured < targetLand;
      sawProgressiveConquest ||= captured > 1;
    }
    expect(game.units(UnitType.Port)).toHaveLength(0);
    expect(game.units(UnitType.Warship)).toHaveLength(0);
    expect(migrationStarted).toBe(true);
    expect(crossedWater).toBe(true);
    expect(sawBeachhead).toBe(true);
    expect(sawProgressiveConquest).toBe(true);
    expect(target.isAlive()).toBe(false);
    expect(attacker.numTilesOwned()).toBe(initialLand + targetLand);
  }

  test("the original player boat intent launches from shore without a port, crosses and conquers an island", async () => {
    const { game, mainland, island } = await migration(PlayerType.Human);
    const executor = new Executor(game, GAME_ID, "ants-client");
    game.addExecution(
      executor.createExec({
        type: "boat",
        dst: game.ref(14, 7),
        troops: 20_000,
        clientID: "ants-client",
      }),
    );
    crossWater(game, mainland, island);
  });

  test("the original AI boat behavior can also cross and conquer in TopAnts mode", async () => {
    const { game, mainland, island } = await migration(PlayerType.Nation);
    const random = new PseudoRandom(42);
    const emoji = new NationEmojiBehavior(random, game, mainland);
    const alliance = new NationAllianceBehavior(random, game, mainland, emoji);
    const warships = new NationWarshipBehavior(random, game, mainland, emoji);
    const behavior = new AiAttackBehavior(
      random,
      game,
      mainland,
      0,
      0,
      0,
      alliance,
      emoji,
      warships,
    );
    expect(behavior.sendAttack(island)).toBe(true);
    crossWater(game, mainland, island);
  });
});
