import { SpeciesId } from "@openfront/engine-api/game/Colony";
import { UnitType } from "@openfront/engine-api/game/GameTypes";

interface SpecialistStructureDefinition {
  readonly speciesId: SpeciesId;
  /** Nutrients, before the existing infinite-resource host setting. */
  readonly cost: number;
  readonly maxPerColony?: number;
  /** Repeatable local fortifications escalate per owned, built specialist. */
  readonly maxCost?: number;
  readonly range?: number;
  readonly reproductionPercent?: number;
  readonly migrationSpeedPercent?: number;
  /** Relative strength of the existing defence-post combat modifier. */
  readonly defenceStrength?: number;
}

/** Specialist effects never stack globally; local forts use the strongest coverage. */
export const SPECIALIST_STRUCTURES = {
  [UnitType.AntBroodChamber]: {
    speciesId: "ants",
    cost: 150_000,
    maxPerColony: 1,
    reproductionPercent: 10,
  },
  [UnitType.TermiteBastion]: {
    speciesId: "termites",
    cost: 150_000,
    range: 30,
    maxCost: 450_000,
    defenceStrength: 2,
  },
  [UnitType.BeetleNursery]: {
    speciesId: "beetles",
    cost: 150_000,
    maxPerColony: 1,
    reproductionPercent: 10,
  },
  [UnitType.SpiderWebNest]: {
    speciesId: "spiders",
    cost: 150_000,
    range: 30,
    maxCost: 450_000,
    defenceStrength: 1.5,
  },
  [UnitType.ButterflyMigrationRoost]: {
    speciesId: "butterflies",
    cost: 150_000,
    maxPerColony: 1,
    migrationSpeedPercent: 15,
  },
} as const satisfies Partial<Record<UnitType, SpecialistStructureDefinition>>;

export type SpeciesStructureType = keyof typeof SPECIALIST_STRUCTURES;

export function isSpeciesStructure(
  type: UnitType,
): type is SpeciesStructureType {
  return Object.prototype.hasOwnProperty.call(SPECIALIST_STRUCTURES, type);
}

export function speciesStructureFor(
  speciesId: SpeciesId,
): SpeciesStructureType {
  switch (speciesId) {
    case "ants":
      return UnitType.AntBroodChamber;
    case "termites":
      return UnitType.TermiteBastion;
    case "beetles":
      return UnitType.BeetleNursery;
    case "spiders":
      return UnitType.SpiderWebNest;
    case "butterflies":
      return UnitType.ButterflyMigrationRoost;
  }
}

export function specialistStructureDefinition(
  type: SpeciesStructureType,
): SpecialistStructureDefinition {
  return SPECIALIST_STRUCTURES[type];
}
