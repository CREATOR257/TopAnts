import { UnitType } from "@openfront/engine-api/game/GameTypes";
import { translateText } from "../Utils";
import type { PlayerView } from "../view";

export function structureName(
  type: UnitType,
  player: PlayerView | null | undefined,
  fallbackKey: string,
): string {
  const colony = player?.colonyState?.();
  return type === UnitType.City && colony
    ? translateText(`species.${colony.species}.nest_name`)
    : translateText(fallbackKey);
}
