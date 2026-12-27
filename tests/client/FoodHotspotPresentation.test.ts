import { GameMapSize, GameMapType } from "@openfront/engine-api/game/GameTypes";
import { generateFoodHotspots } from "@openfront/engine-lib/FoodHotspots";
import { describe, expect, it } from "vitest";
import {
  foodHotspotPlacement,
  foodHotspotsFor,
  hoveredFoodHotspot,
} from "../../src/client/FoodHotspotPresentation";
import { foodGame } from "./fixtures/FoodGame";

describe("food objective presentation", () => {
  it("matches engine generation using map type/size and caches each game view", () => {
    const { game } = foodGame();
    const patches = foodHotspotsFor(game);
    expect(patches.length).toBeGreaterThan(0);
    expect(patches).toEqual(
      generateFoodHotspots(game, `${GameMapType.TheBox}:${GameMapSize.Normal}`),
    );
    expect(foodHotspotsFor(game)).toBe(patches);
    expect(foodHotspotsFor(foodGame().game)).toEqual(patches);
  });

  it("shows the same inclusive 32-tile range and centre ownership requirement as income", () => {
    const { game, owners } = foodGame();
    const patch = foodHotspotsFor(game)[0];
    const dx = game.x(patch.tile) > 256 ? -1 : 1;
    const edge = game.ref(game.x(patch.tile) + dx * 32, game.y(patch.tile));
    const outside = game.ref(game.x(patch.tile) + dx * 33, game.y(patch.tile));
    expect(foodHotspotPlacement(game, edge)?.bonusPercent).toBe(0);
    owners.set(patch.tile, 1);
    expect(foodHotspotPlacement(game, edge)?.bonusPercent).toBe(50);
    expect(foodHotspotPlacement(game, outside)).toBeUndefined();
    owners.set(patch.tile, 2);
    expect(foodHotspotPlacement(game, edge)?.bonusPercent).toBe(0);
  });

  it("keeps a usable hover target at map overview zoom without selecting distant markers", () => {
    const { game } = foodGame();
    const patch = foodHotspotsFor(game)[0];
    const x = game.x(patch.tile) + 0.5;
    const y = game.y(patch.tile) + 0.5;
    expect(hoveredFoodHotspot(game, [patch], x + 20, y, 0.25)).toBe(patch);
    expect(hoveredFoodHotspot(game, [patch], x + 20, y, 2)).toBeUndefined();
    expect(hoveredFoodHotspot(game, [patch], x + 33, y, 0.25)).toBeUndefined();
  });

  it("leaves original OpenFront games without food objectives", () => {
    const { game } = foodGame(false);
    expect(foodHotspotsFor(game)).toEqual([]);
    expect(foodHotspotPlacement(game, game.ref(100, 100))).toBeUndefined();
  });
});
