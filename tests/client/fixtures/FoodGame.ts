import { TileRef } from "@openfront/engine-api/game/GameMap";
import { GameMapSize, GameMapType } from "@openfront/engine-api/game/GameTypes";
import { GameView } from "../../../src/client/view";

export function foodGame(topAnts = true): {
  game: GameView;
  owners: Map<number, number>;
} {
  const owners = new Map<number, number>();
  const game = {
    config: () => ({
      gameConfig: () => ({
        topAnts,
        gameMap: GameMapType.TheBox,
        gameMapSize: GameMapSize.Normal,
      }),
    }),
    width: () => 512,
    height: () => 512,
    numLandTiles: () => 512 * 512,
    ref: (x: number, y: number) => (y * 512 + x) as TileRef,
    x: (tile: TileRef) => tile % 512,
    y: (tile: TileRef) => Math.floor(tile / 512),
    isLand: () => true,
    isImpassable: () => false,
    ownerID: (tile: TileRef) => owners.get(tile) ?? 0,
    myPlayer: () => ({ smallID: () => 1 }),
    isValidCoord: (x: number, y: number) =>
      x >= 0 && y >= 0 && x < 512 && y < 512,
    playerBySmallID: () => ({
      isPlayer: () => true,
      displayName: () => "Black Ant Kingdom",
    }),
    gameOver: () => false,
  } as unknown as GameView;
  return { game, owners };
}
