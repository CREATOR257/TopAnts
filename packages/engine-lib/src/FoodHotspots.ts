import { GameMap, TileRef } from "@openfront/engine-api/game/GameMap";
import { PseudoRandom } from "./PseudoRandom";
import { simpleHash } from "./Util";

export type FoodHotspotKind = "nectar" | "fruit" | "wood";

export interface FoodHotspot {
  readonly id: number;
  readonly tile: TileRef;
  readonly kind: FoodHotspotKind;
}

/** The original map and its read-only client view both provide this surface. */
export type FoodHotspotMap = Pick<
  GameMap,
  | "width"
  | "height"
  | "numLandTiles"
  | "ref"
  | "x"
  | "y"
  | "isLand"
  | "isImpassable"
  | "ownerID"
>;

export const FOOD_HOTSPOT_RADIUS = 32;
export const FOOD_HOTSPOT_BONUS_PERCENT = 50;
export const FOOD_HOTSPOT_LIMIT = 128;
const CELL_SIZE = 192;
const MIN_SPACING = FOOD_HOTSPOT_RADIUS * 3;
const FOOD_KINDS: readonly FoodHotspotKind[] = ["nectar", "fruit", "wood"];
const INDEX_CELL_SIZE = FOOD_HOTSPOT_RADIUS * 2;
const indexes = new WeakMap<
  readonly FoodHotspot[],
  Map<string, readonly FoodHotspot[]>
>();

/**
 * Sparse, immutable map objectives, independent of players and their RNG streams.
 * Each shuffled 192-tile cell gets at most 16 land probes; no full-map scan is
 * needed. TopAnts terrain is immutable, so the same map/seed also restores the
 * same objectives from a snapshot without storing new mutable state.
 */
export function generateFoodHotspots(
  map: FoodHotspotMap,
  seed: string,
): readonly FoodHotspot[] {
  if (map.numLandTiles() === 0) return Object.freeze([]);
  const random = new PseudoRandom(
    simpleHash(`TopAnts:food:${seed}:${map.width()}:${map.height()}`),
  );
  const columns = Math.ceil(map.width() / CELL_SIZE);
  const rows = Math.ceil(map.height() / CELL_SIZE);
  const cells = random.shuffleArray(
    Array.from({ length: columns * rows }, (_, i) => i),
  );
  const target = Math.min(
    FOOD_HOTSPOT_LIMIT,
    Math.max(1, Math.ceil(map.numLandTiles() / 30_000)),
  );
  const result: FoodHotspot[] = [];
  for (const cell of cells) {
    const left = (cell % columns) * CELL_SIZE;
    const top = Math.floor(cell / columns) * CELL_SIZE;
    const right = Math.min(left + CELL_SIZE, map.width());
    const bottom = Math.min(top + CELL_SIZE, map.height());
    for (let probe = 0; probe < 16; probe++) {
      const tile = map.ref(
        random.nextInt(left, right),
        random.nextInt(top, bottom),
      );
      if (!map.isLand(tile) || map.isImpassable(tile)) continue;
      if (
        result.some((patch) => {
          const dx = map.x(tile) - map.x(patch.tile);
          const dy = map.y(tile) - map.y(patch.tile);
          return dx * dx + dy * dy < MIN_SPACING * MIN_SPACING;
        })
      ) {
        continue;
      }
      result.push(
        Object.freeze({
          id: result.length + 1,
          tile,
          kind: FOOD_KINDS[random.nextInt(0, FOOD_KINDS.length)],
        }),
      );
      break;
    }
    if (result.length >= target) break;
  }
  return Object.freeze(result);
}

function hotspotIndex(
  map: FoodHotspotMap,
  hotspots: readonly FoodHotspot[],
): Map<string, readonly FoodHotspot[]> {
  let index = indexes.get(hotspots);
  if (index) return index;
  const buckets = new Map<string, FoodHotspot[]>();
  for (const hotspot of hotspots) {
    const key = `${Math.floor(map.x(hotspot.tile) / INDEX_CELL_SIZE)},${Math.floor(map.y(hotspot.tile) / INDEX_CELL_SIZE)}`;
    const bucket = buckets.get(key) ?? [];
    bucket.push(hotspot);
    buckets.set(key, bucket);
  }
  index = buckets;
  indexes.set(hotspots, index);
  return index;
}

/** Nearest patch in range; passing an owner requires its centre to be owned. */
export function foodHotspotAt(
  map: FoodHotspotMap,
  hotspots: readonly FoodHotspot[],
  tile: TileRef,
  ownerID?: number,
): FoodHotspot | undefined {
  const x = map.x(tile);
  const y = map.y(tile);
  const cellX = Math.floor(x / INDEX_CELL_SIZE);
  const cellY = Math.floor(y / INDEX_CELL_SIZE);
  const index = hotspotIndex(map, hotspots);
  let closest: FoodHotspot | undefined;
  let distance = FOOD_HOTSPOT_RADIUS * FOOD_HOTSPOT_RADIUS;
  for (let dx = -1; dx <= 1; dx++) {
    for (let dy = -1; dy <= 1; dy++) {
      for (const patch of index.get(`${cellX + dx},${cellY + dy}`) ?? []) {
        if (ownerID !== undefined && map.ownerID(patch.tile) !== ownerID) {
          continue;
        }
        const px = x - map.x(patch.tile);
        const py = y - map.y(patch.tile);
        const d2 = px * px + py * py;
        if (
          d2 < distance ||
          (d2 === distance && (!closest || patch.id < closest.id))
        ) {
          closest = patch;
          distance = d2;
        }
      }
    }
  }
  return closest;
}

/** One bonus per chamber, including in overlapping custom/test patch regions. */
export function foodHotspotBonusPercent(
  map: FoodHotspotMap,
  hotspots: readonly FoodHotspot[],
  tile: TileRef,
  ownerID: number,
): number {
  return foodHotspotAt(map, hotspots, tile, ownerID)
    ? FOOD_HOTSPOT_BONUS_PERCENT
    : 0;
}
