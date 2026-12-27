import {
  FOOD_HOTSPOT_LIMIT,
  FOOD_HOTSPOT_RADIUS,
  FoodHotspot,
  foodHotspotAt,
  foodHotspotBonusPercent,
  generateFoodHotspots,
} from "@openfront/engine-lib/FoodHotspots";
import { GameMapImpl } from "@openfront/engine-lib/game/GameMapImpl";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";

function plains(width = 100, height = 100): GameMapImpl {
  return new GameMapImpl(
    width,
    height,
    new Uint8Array(width * height).fill(128),
    width * height,
  );
}

describe("TopAnts food objectives", () => {
  test("bounded deterministic placement ignores conquest and never mutates map/RNG", () => {
    const map = plains(2400, 2400);
    const hotspots = generateFoodHotspots(map, "World:Normal");
    expect(hotspots.length).toBe(FOOD_HOTSPOT_LIMIT);
    expect(new Set(hotspots.map((patch) => patch.kind)).size).toBe(3);
    expect(generateFoodHotspots(map, "World:Normal")).toEqual(hotspots);
    expect(generateFoodHotspots(map, "Other:Normal")).not.toEqual(hotspots);
    for (const patch of hotspots) {
      expect(map.isLand(patch.tile)).toBe(true);
      expect(map.isImpassable(patch.tile)).toBe(false);
      expect(map.ownerID(patch.tile)).toBe(0);
      map.setOwnerID(patch.tile, 7);
    }
    expect(generateFoodHotspots(map, "World:Normal")).toEqual(hotspots);
    expect(Object.isFrozen(hotspots)).toBe(true);
    expect(Object.isFrozen(hotspots[0])).toBe(true);
  });

  test("water and impassable tiles are ineligible without changing original terrain", () => {
    const terrain = new Uint8Array(100 * 100);
    for (let y = 0; y < 100; y++) {
      for (let x = 0; x < 100; x++) {
        terrain[y * 100 + x] = x < 50 ? 0 : x < 70 ? 159 : 128;
      }
    }
    const map = new GameMapImpl(100, 100, terrain, 5000);
    const before = terrain.slice();
    const hotspots = generateFoodHotspots(map, "coast");
    expect(hotspots.length).toBe(1);
    expect(map.x(hotspots[0].tile)).toBeGreaterThanOrEqual(70);
    expect(terrain).toEqual(before);
    expect(
      generateFoodHotspots(
        new GameMapImpl(10, 10, new Uint8Array(100), 0),
        "water",
      ),
    ).toEqual([]);
  });

  test("range is inclusive and only an owned patch provides one non-stacking bonus", () => {
    const map = plains(200, 200);
    const patches: readonly FoodHotspot[] = [
      { id: 1, tile: map.ref(70, 80), kind: "nectar" },
      { id: 2, tile: map.ref(80, 80), kind: "fruit" },
    ];
    map.setOwnerID(patches[0].tile, 1);
    map.setOwnerID(patches[1].tile, 2);
    expect(foodHotspotAt(map, patches, map.ref(75, 80))?.id).toBe(1);
    expect(foodHotspotBonusPercent(map, patches, map.ref(75, 80), 1)).toBe(50);
    map.setOwnerID(patches[1].tile, 1);
    expect(foodHotspotBonusPercent(map, patches, map.ref(75, 80), 1)).toBe(50);
    expect(
      foodHotspotBonusPercent(
        map,
        patches,
        map.ref(70 - FOOD_HOTSPOT_RADIUS, 80),
        1,
      ),
    ).toBe(50);
    expect(foodHotspotAt(map, patches, map.ref(37, 80))).toBeUndefined();
    map.setOwnerID(patches[0].tile, 3);
    map.setOwnerID(patches[1].tile, 3);
    expect(foodHotspotBonusPercent(map, patches, map.ref(75, 80), 1)).toBe(0);
  });

  test("all original maps support sparse food objectives at normal and compact sizes", () => {
    const root = path.resolve("resources/maps");
    const maps = readdirSync(root, { withFileTypes: true }).filter((entry) =>
      entry.isDirectory(),
    );
    expect(maps.length).toBeGreaterThanOrEqual(132);
    for (const entry of maps) {
      const directory = path.join(root, entry.name);
      const manifest = JSON.parse(
        readFileSync(path.join(directory, "manifest.json"), "utf8"),
      );
      for (const layer of ["map", "map4x"] as const) {
        const metadata = manifest[layer];
        const terrain = readFileSync(path.join(directory, `${layer}.bin`));
        const map = new GameMapImpl(
          metadata.width,
          metadata.height,
          terrain,
          metadata.num_land_tiles,
        );
        const patches = generateFoodHotspots(map, `${manifest.id}:${layer}`);
        expect(patches.length, `${entry.name}:${layer}`).toBeGreaterThan(0);
        expect(patches.length).toBeLessThanOrEqual(FOOD_HOTSPOT_LIMIT);
        for (const patch of patches) {
          expect(map.isLand(patch.tile)).toBe(true);
          expect(map.isImpassable(patch.tile)).toBe(false);
        }
      }
    }
  });
});
