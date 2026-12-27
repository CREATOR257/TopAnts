import { TileRef } from "@openfront/engine-api/game/GameMap";
import { UnitType } from "@openfront/engine-api/game/GameTypes";
import { UnitLike } from "@openfront/engine-api/game/ReadViews";
import { SPECIALIST_STRUCTURES } from "@openfront/engine-lib/SpeciesStructures";
import type { Game, Player } from "./Game";

const BASTIONS = [UnitType.TermiteBastion];
const WEBS = [UnitType.SpiderWebNest];
const NO_SPECIALIST_DEFENCE = Object.freeze({ strength: 0, hasWebNest: false });
type OwnedGroundPredicate = (unit: UnitLike) => boolean;
const ownedGroundPredicates = new WeakMap<
  Game,
  WeakMap<Player, OwnedGroundPredicate>
>();

function ownedGroundPredicate(
  game: Game,
  player: Player,
): OwnedGroundPredicate {
  let players = ownedGroundPredicates.get(game);
  if (!players) {
    players = new WeakMap();
    ownedGroundPredicates.set(game, players);
  }
  let predicate = players.get(player);
  if (!predicate) {
    predicate = (unit) => game.ownerID(unit.tile()) === player.smallID();
    players.set(player, predicate);
  }
  return predicate;
}

/** Strongest local defence only: overlapping fortifications never multiply. */
export function speciesFortificationAt(
  game: Game,
  tile: TileRef,
  player: Player,
): { strength: number; hasWebNest: boolean } {
  if (!game.config().gameConfig().topAnts) return NO_SPECIALIST_DEFENCE;
  const hasWebs = player.unitCount(UnitType.SpiderWebNest) > 0;
  const hasBastions = player.unitCount(UnitType.TermiteBastion) > 0;
  if (!hasWebs && !hasBastions) return NO_SPECIALIST_DEFENCE;
  const bastion = SPECIALIST_STRUCTURES[UnitType.TermiteBastion];
  const web = SPECIALIST_STRUCTURES[UnitType.SpiderWebNest];
  const ownedGround = ownedGroundPredicate(game, player);
  const hasWebNest =
    hasWebs &&
    game.anyUnitNearby(tile, web.range, WEBS, ownedGround, player.id());
  const strength =
    hasBastions &&
    game.anyUnitNearby(tile, bastion.range, BASTIONS, ownedGround, player.id())
      ? bastion.defenceStrength
      : hasWebNest
        ? web.defenceStrength
        : 0;
  return { strength, hasWebNest };
}
