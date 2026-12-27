import type { SpeciesId } from "@openfront/engine-api/game/Colony";
import { UnitType } from "@openfront/engine-api/game/GameTypes";
import { GameUpdateType } from "@openfront/engine-api/game/GameUpdates";
import { describe, expect, it } from "vitest";
import {
  makeEmptyGu,
  makeGameView,
  makePlayerUpdate,
  makeUnitUpdate,
} from "../../util/viewStubs";

function setup(species: SpeciesId = "ants") {
  const game = makeGameView();
  const first = makeEmptyGu(1);
  first.updates[GameUpdateType.Player] = [
    makePlayerUpdate({
      id: "one",
      smallID: 1,
      colony: { species, evolutions: {} },
    }),
    makePlayerUpdate({
      id: "two",
      smallID: 2,
      colony: { species: "beetles", evolutions: {} },
    }),
  ];
  game.update(first);
  return { game, player: game.player("one"), enemy: game.player("two") };
}

const land = (owner: number) => (0x80 << 16) | owner;

describe("client specialist bonus lifecycle", () => {
  it.each([
    ["ants", UnitType.AntBroodChamber, "reproduction", 1.2, 1.32],
    ["beetles", UnitType.BeetleNursery, "reproduction", 1, 1.1],
    [
      "butterflies",
      UnitType.ButterflyMigrationRoost,
      "migrationSpeed",
      1.4,
      1.61,
    ],
  ] as const)(
    "%s gains its %s bonus only when complete, active and on owned ground",
    (species, type, modifier, base, boosted) => {
      const { game, player } = setup(species);
      const baseModifiers = player.colonyModifiers();
      expect(baseModifiers[modifier]).toBeCloseTo(base);

      const constructing = makeEmptyGu(2);
      constructing.packedTileUpdates = new Uint32Array([11, land(1)]);
      constructing.updates[GameUpdateType.Unit] = [
        makeUnitUpdate({
          unitType: type,
          pos: 11,
          lastPos: 11,
          underConstruction: true,
        }),
      ];
      game.update(constructing);
      expect(player.colonyModifiers()).toBe(baseModifiers);

      const complete = makeEmptyGu(3);
      complete.updates[GameUpdateType.Unit] = [
        makeUnitUpdate({ unitType: type, pos: 11, lastPos: 11 }),
      ];
      game.update(complete);
      const withBonus = player.colonyModifiers();
      expect(withBonus[modifier]).toBeCloseTo(boosted);
      expect(withBonus).not.toBe(baseModifiers);

      // Territory can change before a captured structure's owner update arrives.
      const lostGround = makeEmptyGu(4);
      lostGround.packedTileUpdates = new Uint32Array([11, land(2)]);
      game.update(lostGround);
      expect(player.colonyModifiers()[modifier]).toBeCloseTo(base);
      const regainGround = makeEmptyGu(5);
      regainGround.packedTileUpdates = new Uint32Array([11, land(1)]);
      game.update(regainGround);
      expect(player.colonyModifiers()[modifier]).toBeCloseTo(boosted);

      const deleted = makeEmptyGu(6);
      deleted.updates[GameUpdateType.Unit] = [
        makeUnitUpdate({
          unitType: type,
          pos: 11,
          lastPos: 11,
          isActive: false,
        }),
      ];
      game.update(deleted);
      expect(player.colonyModifiers()[modifier]).toBeCloseTo(base);
      game.update(makeEmptyGu(7));
      expect(game.unit(1)).toBeUndefined();
      expect(player.colonyModifiers()[modifier]).toBeCloseTo(base);
    },
  );

  it("transfers a captured specialist to its new owner without stacking duplicate growth buildings", () => {
    const { game, player, enemy } = setup();
    const built = makeEmptyGu(2);
    built.packedTileUpdates = new Uint32Array([11, land(1), 22, land(2)]);
    built.updates[GameUpdateType.Unit] = [
      makeUnitUpdate({
        unitType: UnitType.AntBroodChamber,
        pos: 11,
        lastPos: 11,
      }),
      makeUnitUpdate({
        id: 2,
        ownerID: 2,
        unitType: UnitType.BeetleNursery,
        pos: 22,
        lastPos: 22,
      }),
    ];
    game.update(built);
    expect(player.colonyModifiers().reproduction).toBeCloseTo(1.32);
    expect(enemy.colonyModifiers().reproduction).toBeCloseTo(1.1);

    const capture = makeEmptyGu(3);
    capture.packedTileUpdates = new Uint32Array([11, land(2)]);
    capture.updates[GameUpdateType.Unit] = [
      makeUnitUpdate({
        ownerID: 2,
        unitType: UnitType.AntBroodChamber,
        pos: 11,
        lastPos: 11,
      }),
    ];
    game.update(capture);
    expect(player.colonyModifiers().reproduction).toBeCloseTo(1.2);
    expect(enemy.colonyModifiers().reproduction).toBeCloseTo(1.1);
    expect(game.completedSpecialistsOwnedBy(2)).toEqual([
      UnitType.AntBroodChamber,
      UnitType.BeetleNursery,
    ]);
  });

  it("combines research with completed bonuses while preserving cache identity through unrelated player updates", () => {
    const { game, player } = setup();
    const built = makeEmptyGu(2);
    built.packedTileUpdates = new Uint32Array([11, land(1)]);
    built.updates[GameUpdateType.Unit] = [
      makeUnitUpdate({
        unitType: UnitType.AntBroodChamber,
        pos: 11,
        lastPos: 11,
      }),
    ];
    game.update(built);
    const withBonus = player.colonyModifiers();

    const gold = makeEmptyGu(3);
    gold.updates[GameUpdateType.Player] = [
      { type: GameUpdateType.Player, id: "one", gold: 200_000n },
    ];
    game.update(gold);
    expect(player.colonyModifiers()).toBe(withBonus);
    game.update(makeEmptyGu(4));
    expect(player.colonyModifiers()).toBe(withBonus);

    const research = makeEmptyGu(5);
    research.updates[GameUpdateType.Player] = [
      {
        type: GameUpdateType.Player,
        id: "one",
        colony: { species: "ants", evolutions: { brood: 1 } },
      },
    ];
    game.update(research);
    const researched = player.colonyModifiers();
    expect(researched.reproduction).toBeCloseTo(1.2 * 1.1 * 1.1);
    expect(researched).not.toBe(withBonus);
    expect(player.colonyModifiers()).toBe(researched);
  });
});
