import {
  ColonyModifiers,
  ColonyState,
  EVOLUTION_IDS,
  EvolutionId,
  RESEARCHABLE_EVOLUTION_IDS,
  SPECIES_IDS,
  SpeciesId,
} from "@openfront/engine-api/game/Colony";
import { UnitType } from "@openfront/engine-api/game/GameTypes";
import {
  isSpeciesStructure,
  specialistStructureDefinition,
} from "./SpeciesStructures";

export const DEFAULT_COLONY_MODIFIERS: ColonyModifiers = Object.freeze({
  reproduction: 1,
  capacity: 1,
  attackerLoss: 1,
  fortification: 1,
  defenceResistance: 1,
  neutralExpansionCost: 1,
  openGroundAttackCost: 1,
  migrationSpeed: 1,
  reproductionNutrientCost: 0,
});

interface SpeciesDefinition {
  readonly name: string;
  readonly nestName: string;
  readonly description: string;
  readonly implemented: boolean;
  readonly modifiers: ColonyModifiers;
}

export const SPECIES: Readonly<Record<SpeciesId, SpeciesDefinition>> = {
  ants: {
    name: "Ants",
    nestName: "Ant Nest",
    description:
      "20% faster reproduction, but 10% lighter territorial defence.",
    implemented: true,
    modifiers: {
      ...DEFAULT_COLONY_MODIFIERS,
      reproduction: 1.2,
      capacity: 1.05,
      defenceResistance: 0.9,
    },
  },
  termites: {
    name: "Termites",
    nestName: "Termite Mound",
    description:
      "Double-strength specialist bastions, but 15% slower neutral expansion.",
    implemented: true,
    modifiers: { ...DEFAULT_COLONY_MODIFIERS, neutralExpansionCost: 1 / 0.85 },
  },
  spiders: {
    name: "Spiders",
    nestName: "Nesting Grounds",
    description: "Strong local web defence; open-ground attacks cost 15% more.",
    implemented: true,
    modifiers: { ...DEFAULT_COLONY_MODIFIERS, openGroundAttackCost: 1.15 },
  },
  beetles: {
    name: "Beetles",
    nestName: "Burrow",
    description:
      "20% fewer attack casualties, but reproduction costs one nutrient per five insects.",
    implemented: true,
    modifiers: {
      ...DEFAULT_COLONY_MODIFIERS,
      attackerLoss: 0.8,
      reproductionNutrientCost: 0.2,
    },
  },
  butterflies: {
    name: "Butterflies",
    nestName: "Breeding Grounds",
    description:
      "40% faster sea migration, but 15% lighter territorial defence.",
    implemented: true,
    modifiers: {
      ...DEFAULT_COLONY_MODIFIERS,
      migrationSpeed: 1.4,
      defenceResistance: 0.85,
    },
  },
};

interface EvolutionDefinition {
  readonly id: EvolutionId;
  readonly name: string;
  readonly category: "Population" | "Offence" | "Defence";
  readonly description: string;
  readonly benefit: string;
  /** Every level costs baseCost times the level being purchased. */
  readonly baseCost: bigint;
  readonly species: readonly SpeciesId[];
  /** Positive changes add per level; reductions have diminishing returns. */
  readonly effects: Readonly<Partial<Record<keyof ColonyModifiers, number>>>;
  readonly prerequisite?: {
    readonly evolution: EvolutionId;
    readonly level: number;
  };
}

export const EVOLUTIONS: Readonly<Record<EvolutionId, EvolutionDefinition>> = {
  brood: {
    id: "brood",
    name: "Reproduction",
    category: "Population",
    description: "Improve the colony's reproduction rate.",
    benefit: "+10% reproduction per level",
    baseCost: 100_000n,
    species: SPECIES_IDS,
    effects: { reproduction: 0.1 },
  },
  // Retained to apply existing saves faithfully; no longer sold or displayed.
  capacity: {
    id: "capacity",
    name: "Colony capacity",
    category: "Population",
    description: "Expand the population supported by territory and nests.",
    benefit: "+10% population capacity per level",
    baseCost: 150_000n,
    species: ["ants", "termites"],
    effects: { capacity: 0.1 },
    prerequisite: { evolution: "brood", level: 1 },
  },
  swarm: {
    id: "swarm",
    name: "Attack",
    category: "Offence",
    description: "Coordinate territorial attacks to reduce colony losses.",
    benefit: "Fewer attack casualties each level, with diminishing returns",
    baseCost: 150_000n,
    species: SPECIES_IDS,
    effects: { attackerLoss: -0.1 },
  },
  chambers: {
    id: "chambers",
    name: "Defence",
    category: "Defence",
    description: "Increase the colony's resistance to territorial attacks.",
    benefit: "Enemy attacks face +10% resistance per level",
    baseCost: 150_000n,
    species: SPECIES_IDS,
    effects: { defenceResistance: 0.1 },
  },
};

/** Recomputed on research or restore, never for each conquered tile. */
export function computeColonyModifiers(
  state: ColonyState | null,
  completedSpecialists: readonly UnitType[] = [],
): ColonyModifiers {
  if (state === null) return DEFAULT_COLONY_MODIFIERS;
  const modifiers = { ...SPECIES[state.species].modifiers };
  let reproductionPercent = 0;
  let migrationSpeedPercent = 0;
  for (const type of completedSpecialists) {
    if (!isSpeciesStructure(type)) continue;
    const specialist = specialistStructureDefinition(type);
    reproductionPercent = Math.max(
      reproductionPercent,
      specialist.reproductionPercent ?? 0,
    );
    migrationSpeedPercent = Math.max(
      migrationSpeedPercent,
      specialist.migrationSpeedPercent ?? 0,
    );
  }
  modifiers.reproduction *= 1 + reproductionPercent / 100;
  modifiers.migrationSpeed *= 1 + migrationSpeedPercent / 100;
  for (const id of EVOLUTION_IDS) {
    const level = state.evolutions[id] ?? 0;
    if (level === 0) continue;
    for (const key of Object.keys(
      EVOLUTIONS[id].effects,
    ) as (keyof ColonyModifiers)[]) {
      const effect = EVOLUTIONS[id].effects[key]!;
      // Reductions approach zero without ever granting free attacks. The first
      // level preserves its original effect, with diminishing gains thereafter.
      modifiers[key] *=
        effect < 0
          ? (1 + effect) / (1 - effect * (level - 1))
          : 1 + effect * level;
    }
  }
  return Object.freeze(modifiers);
}

export type EvolutionUnavailableReason =
  | "no_colony"
  | "species"
  | "retired"
  | "numeric_limit"
  | "prerequisite"
  | "funds";

export function evolutionResearchStatus(
  state: ColonyState | null,
  id: EvolutionId,
  gold: bigint,
): {
  available: boolean;
  reason: EvolutionUnavailableReason | null;
  cost: bigint | null;
  level: number;
} {
  const definition = EVOLUTIONS[id];
  const level = state?.evolutions[id] ?? 0;
  const cost =
    Number.isSafeInteger(level) && level >= 0
      ? definition.baseCost * (BigInt(level) + 1n)
      : null;
  let reason: EvolutionUnavailableReason | null = null;
  if (state === null) reason = "no_colony";
  else if (!definition.species.includes(state.species)) reason = "species";
  else if (!RESEARCHABLE_EVOLUTION_IDS.some((active) => active === id))
    reason = "retired";
  // This is the storage representation boundary, not a designed research cap.
  // Reject before a purchase can create a level that snapshots cannot retain.
  else if (cost === null || !Number.isSafeInteger(level + 1))
    reason = "numeric_limit";
  else if (
    definition.prerequisite &&
    (state.evolutions[definition.prerequisite.evolution] ?? 0) <
      definition.prerequisite.level
  )
    reason = "prerequisite";
  else if (gold < cost) reason = "funds";
  return { available: reason === null, reason, cost, level };
}

export function canResearchEvolution(
  state: ColonyState | null,
  id: EvolutionId,
  gold: bigint,
): boolean {
  return evolutionResearchStatus(state, id, gold).available;
}
