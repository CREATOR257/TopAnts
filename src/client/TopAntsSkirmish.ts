import { GameMapType } from "@openfront/engine-api/game/GameTypes";

// Original maps verified to allow a complete land-only skirmish. Add a map
// after checking its land connectivity; migration is a later milestone.
export const topAntsSkirmishMaps: readonly GameMapType[] = [GameMapType.TheBox];
export const topAntsDefaultMap = GameMapType.TheBox;
