import {
  FoodHotspot,
  foodHotspotBonusPercent,
  generateFoodHotspots,
} from "@openfront/engine-lib/FoodHotspots";
import { Game, Unit } from "./Game";

const fields = new WeakMap<Game, readonly FoodHotspot[]>();

export function foodHotspots(game: Game): readonly FoodHotspot[] {
  let hotspots = fields.get(game);
  if (!hotspots) {
    const config = game.config().gameConfig();
    hotspots = generateFoodHotspots(
      game,
      `${config.gameMap}:${config.gameMapSize}`,
    );
    fields.set(game, hotspots);
  }
  return hotspots;
}

export function chamberFoodBonusPercent(game: Game, chamber: Unit): number {
  if (!game.config().gameConfig().topAnts) return 0;
  return foodHotspotBonusPercent(
    game,
    foodHotspots(game),
    chamber.tile(),
    chamber.owner().smallID(),
  );
}
