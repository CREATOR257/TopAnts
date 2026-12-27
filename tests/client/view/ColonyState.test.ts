import { GameUpdateType } from "@openfront/engine-api/game/GameUpdates";
import { describe, expect, it } from "vitest";
import { makePlayerView } from "../../util/viewStubs";

describe("PlayerView colony updates", () => {
  it("keeps cached modifiers through unrelated partial updates and refreshes them on research", () => {
    const evolutions = { brood: 1 };
    const player = makePlayerView({
      data: { colony: { species: "ants", evolutions } },
    });
    const modifiers = player.colonyModifiers();
    expect(modifiers.reproduction).toBeCloseTo(1.32);
    expect(modifiers.capacity).toBe(1.05);
    evolutions.brood = 2;
    expect(player.colonyState()?.evolutions.brood).toBe(1);
    player.applyUpdate({
      type: GameUpdateType.Player,
      id: player.id(),
      gold: 10n,
    });
    expect(player.colonyModifiers()).toBe(modifiers);
    player.applyUpdate({
      type: GameUpdateType.Player,
      id: player.id(),
      colony: { species: "ants", evolutions: { brood: 2, capacity: 1 } },
    });
    expect(player.colonyModifiers().reproduction).toBeCloseTo(1.44);
    expect(player.colonyModifiers().capacity).toBeCloseTo(1.155);
    expect(player.colonyModifiers()).not.toBe(modifiers);
    player.applyUpdate({
      type: GameUpdateType.Player,
      id: player.id(),
      colony: {
        species: "ants",
        evolutions: { brood: 20, capacity: 5, swarm: 20 },
      },
    });
    expect(player.colonyModifiers().reproduction).toBeCloseTo(3.6);
    expect(player.colonyModifiers().capacity).toBeCloseTo(1.575);
    expect(player.colonyModifiers().attackerLoss).toBeCloseTo(0.9 / 2.9);
  });

  it("preserves neutral upstream behavior and accepts explicit colony removal", () => {
    const player = makePlayerView();
    expect(player.colonyState()).toBeNull();
    expect(player.colonyModifiers()).toEqual({
      reproduction: 1,
      capacity: 1,
      attackerLoss: 1,
      fortification: 1,
      defenceResistance: 1,
      neutralExpansionCost: 1,
      openGroundAttackCost: 1,
      migrationSpeed: 1,
      reproductionNutrientCost: 0,
    });
    player.applyUpdate({
      type: GameUpdateType.Player,
      id: player.id(),
      colony: { species: "termites", evolutions: { chambers: 1 } },
    });
    expect(player.colonyModifiers().fortification).toBe(1);
    expect(player.colonyModifiers().neutralExpansionCost).toBeCloseTo(1 / 0.85);
    expect(player.colonyModifiers().defenceResistance).toBeCloseTo(1.1);
    player.applyUpdate({
      type: GameUpdateType.Player,
      id: player.id(),
      colony: null,
    });
    expect(player.colonyState()).toBeNull();
    expect(player.colonyModifiers().fortification).toBe(1);
  });
});
