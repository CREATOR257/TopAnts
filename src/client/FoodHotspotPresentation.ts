import { TileRef } from "@openfront/engine-api/game/GameMap";
import {
  FOOD_HOTSPOT_BONUS_PERCENT,
  FoodHotspot,
  foodHotspotAt,
  generateFoodHotspots,
} from "@openfront/engine-lib/FoodHotspots";
import type { GameView } from "./view";

const patchesByGame = new WeakMap<GameView, readonly FoodHotspot[]>();
const NO_PATCHES: readonly FoodHotspot[] = Object.freeze([]);

/** Shared deterministic objectives, generated once for each client game view. */
export function foodHotspotsFor(game: GameView): readonly FoodHotspot[] {
  const config = game.config().gameConfig();
  if (!config.topAnts) return NO_PATCHES;
  let patches = patchesByGame.get(game);
  if (!patches) {
    patches = generateFoodHotspots(
      game,
      `${config.gameMap}:${config.gameMapSize}`,
    );
    patchesByGame.set(game, patches);
  }
  return patches;
}

/** Screen-sized hit area follows the marker while preserving original map input. */
export function hoveredFoodHotspot(
  game: GameView,
  patches: readonly FoodHotspot[],
  x: number,
  y: number,
  scale: number,
): FoodHotspot | undefined {
  const radius = Math.max(4, 8 / Math.max(0.01, scale));
  let nearest: FoodHotspot | undefined;
  let distance = radius * radius;
  for (const patch of patches) {
    const dx = x - game.x(patch.tile) - 0.5;
    const dy = y - game.y(patch.tile) - 0.5;
    const d2 = dx * dx + dy * dy;
    if (
      d2 < distance ||
      (d2 === distance && (!nearest || patch.id < nearest.id))
    ) {
      nearest = patch;
      distance = d2;
    }
  }
  return nearest;
}

/** The same range and centre-ownership rule the engine uses for chamber income. */
export function foodHotspotPlacement(
  game: GameView,
  tile: TileRef,
):
  | {
      patch: FoodHotspot;
      bonusPercent: number;
    }
  | undefined {
  const patch = foodHotspotAt(game, foodHotspotsFor(game), tile);
  if (!patch) return;
  const owner = game.myPlayer()?.smallID();
  return {
    patch,
    bonusPercent:
      owner !== undefined && game.ownerID(patch.tile) === owner
        ? FOOD_HOTSPOT_BONUS_PERCENT
        : 0,
  };
}
