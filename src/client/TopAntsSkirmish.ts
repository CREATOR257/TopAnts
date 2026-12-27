import { GameMapType, maps } from "@openfront/engine-api/game/GameTypes";

// Keep the original map catalogue and loader for offline skirmishes.
export const topAntsSkirmishMaps: readonly GameMapType[] = maps.map(
  (map) => map.type,
);
export const topAntsDefaultMap = GameMapType.World;
