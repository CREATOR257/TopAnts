import { SPECIES_IDS } from "@openfront/engine-api/game/Colony";
import {
  GameMapType,
  Nation,
  PlayerInfo,
  PlayerType,
} from "@openfront/engine-api/game/GameTypes";
import { GameStartInfo } from "@openfront/engine-api/Schemas";
import {
  COLONY_NAME_PREFIXES,
  COLONY_NAME_SUFFIXES,
  colonyIdentity,
  uniqueColonyIdentity,
} from "@openfront/engine-lib/ColonyNames";
import { PseudoRandom } from "@openfront/engine-lib/PseudoRandom";
import { TribeSpawner } from "@openfront/engine/execution/TribeSpawner";
import { createNationsForGame } from "@openfront/engine/game/NationCreation";
import {
  newPlayerInfo,
  playerInfoData,
  PlayerInfoSchema,
} from "@openfront/engine/snapshot/CommonSchemas";
import { setup } from "./util/Setup";
import { expectSnapshotRoundTrip } from "./util/Snapshot";

describe("insect colony names", () => {
  test("varies insect prefixes and colony suffixes across all five matching identities deterministically", () => {
    const identities = Array.from({ length: 400 }, (_, index) =>
      colonyIdentity(`Original Tribe ${index}`, index + 1),
    );
    expect(new Set(identities.map((identity) => identity.species))).toEqual(
      new Set(SPECIES_IDS),
    );
    expect(
      new Set(identities.map((identity) => identity.name)).size,
    ).toBeGreaterThan(150);
    for (const [index, identity] of identities.entries()) {
      expect(identity).toEqual(
        colonyIdentity(`Original Tribe ${index}`, index + 1),
      );
      expect(
        COLONY_NAME_PREFIXES[identity.species].some((prefix) =>
          identity.name.startsWith(`${prefix} `),
        ),
      ).toBe(true);
      expect(
        COLONY_NAME_SUFFIXES.some((suffix) =>
          identity.name.endsWith(` ${suffix}`),
        ),
      ).toBe(true);
    }
  });

  test("nation naming preserves the original manifest positions, IDs and simulation PRNG stream", async () => {
    const game = await setup("plains", {
      topAnts: true,
      gameMap: GameMapType.World,
      nations: 7,
    });
    const start = {
      gameID: "colony-test",
      players: [],
      lobbyCreatedAt: 0,
      config: game.config().gameConfig(),
    } satisfies GameStartInfo;
    const manifest = [
      { name: "Original Country", coordinates: [20, 20] as [number, number] },
    ];
    const originalRandom = new PseudoRandom(42);
    const namedRandom = new PseudoRandom(42);
    const original = createNationsForGame(
      { ...start, config: { ...start.config, topAnts: false } },
      manifest,
      [],
      1,
      originalRandom,
    );
    const named = createNationsForGame(start, manifest, [], 1, namedRandom);
    const positions = (nations: Nation[]) =>
      nations.map((nation) => [
        nation.playerInfo.id,
        nation.spawnCell?.x,
        nation.spawnCell?.y,
      ]);
    expect(positions(named)).toEqual(positions(original));
    expect(namedRandom.getState()).toEqual(originalRandom.getState());
    expect(
      named.every(
        (nation) =>
          nation.playerInfo.speciesId !== undefined &&
          nation.playerInfo.nationFlag === null,
      ),
    ).toBe(true);
  });

  test("pending named bot spawns retain their species identity through snapshots", async () => {
    const game = await setup("plains", { topAnts: true });
    game.addExecution(...new TribeSpawner(game, "colony-test").spawnTribes(12));
    const restored = await expectSnapshotRoundTrip(game, "plains", 2);
    const before = game.players();
    const after = restored.players();
    expect(
      after.map((player) => [
        player.name(),
        player.info().speciesId,
        player.colonyState()?.species,
      ]),
    ).toEqual(
      before.map((player) => [
        player.name(),
        player.info().speciesId,
        player.colonyState()?.species,
      ]),
    );
    expect(
      after.every(
        (player) => player.info().speciesId === player.colonyState()?.species,
      ),
    ).toBe(true);
  });

  test("400 bots and 72 nations have deterministic unique names across their shared match", async () => {
    const config = {
      topAnts: true,
      gameMap: GameMapType.World,
      nations: 72 as const,
    };
    const template = await setup("plains", config);
    const start = {
      gameID: "crowded-colonies",
      players: [],
      lobbyCreatedAt: 0,
      config: template.config().gameConfig(),
    } satisfies GameStartInfo;
    const nations = createNationsForGame(
      start,
      [],
      [],
      1,
      new PseudoRandom(42),
    );
    const game = await setup(
      "plains",
      config,
      [],
      undefined,
      undefined,
      true,
      nations,
    );
    const names = () =>
      new TribeSpawner(game, "crowded-colonies")
        .spawnTribes(400)
        .map(
          (spawn) =>
            (spawn as unknown as { playerInfo: PlayerInfo }).playerInfo.name,
        );
    const bots = names();
    const allNames = [
      ...nations.map((nation) => nation.playerInfo.name),
      ...bots,
    ];
    expect(new Set(allNames).size).toBe(472);
    expect(bots).toEqual(names());
    expect(allNames.some((name) => / 2$/.test(name))).toBe(true);
    const reserved = new Set<string>();
    const first = uniqueColonyIdentity("Same", 1, reserved);
    expect(uniqueColonyIdentity("Same", 1, reserved).name).toBe(
      `${first.name} 2`,
    );
    expect(uniqueColonyIdentity("Same", 1, reserved).name).toBe(
      `${first.name} 3`,
    );
  });

  test("legacy player info still restores without optional species metadata", () => {
    const info = new PlayerInfo("Ant Colony", PlayerType.Human, null, "ants");
    const restored = newPlayerInfo(
      PlayerInfoSchema.parse(playerInfoData(info)),
    );
    expect(restored.speciesId).toBeUndefined();
    expect(restored.name).toBe(info.name);
  });
});
