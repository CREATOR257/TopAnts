import type { SpeciesId } from "@openfront/engine-api/game/Colony";
import { UnitType } from "@openfront/engine-api/game/GameTypes";
import {
  isSpeciesStructure,
  SPECIALIST_STRUCTURES,
} from "@openfront/engine-lib/SpeciesStructures";
import { assetUrl } from "@openfront/shared/AssetUrls";

/** Shared by the original build menu, radial menu and compact build hotbar. */
export const speciesStructurePresentation = {
  [UnitType.AntBroodChamber]: {
    key: "ant_brood_chamber",
    icon: assetUrl("images/AntBroodChamberIcon.svg"),
  },
  [UnitType.TermiteBastion]: {
    key: "termite_bastion",
    icon: assetUrl("images/TermiteBastionIcon.svg"),
  },
  [UnitType.BeetleNursery]: {
    key: "beetle_nursery",
    icon: assetUrl("images/BeetleNurseryIcon.svg"),
  },
  [UnitType.SpiderWebNest]: {
    key: "spider_web_nest",
    icon: assetUrl("images/SpiderWebNestIcon.svg"),
  },
  [UnitType.ButterflyMigrationRoost]: {
    key: "butterfly_migration_roost",
    icon: assetUrl("images/ButterflyMigrationRoostIcon.svg"),
  },
} as const;

export function speciesCanBuildStructure(
  type: UnitType,
  species: SpeciesId | undefined,
): boolean {
  return (
    !isSpeciesStructure(type) ||
    SPECIALIST_STRUCTURES[type].speciesId === species
  );
}
