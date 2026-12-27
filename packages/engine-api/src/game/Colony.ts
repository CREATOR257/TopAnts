import { z } from "zod";

export const SPECIES_IDS = [
  "ants",
  "termites",
  "spiders",
  "beetles",
  "butterflies",
] as const;
export type SpeciesId = (typeof SPECIES_IDS)[number];

export const EVOLUTION_IDS = [
  "brood",
  "capacity",
  "swarm",
  "chambers",
] as const;
export type EvolutionId = (typeof EVOLUTION_IDS)[number];
/** Capacity stays in saved state, but only these three can be researched. */
export const RESEARCHABLE_EVOLUTION_IDS = [
  "chambers",
  "swarm",
  "brood",
] as const;
export type EvolutionLevels = Readonly<Partial<Record<EvolutionId, number>>>;

export interface ColonyState {
  readonly species: SpeciesId;
  readonly evolutions: EvolutionLevels;
}

export interface ColonyModifiers {
  readonly reproduction: number;
  readonly capacity: number;
  readonly attackerLoss: number;
  readonly fortification: number;
  readonly defenceResistance: number;
  /** Neutral-land conquest cost; larger values expand more slowly. */
  readonly neutralExpansionCost: number;
  /** Enemy-tile attack cost and casualties outside an owned web's coverage. */
  readonly openGroundAttackCost: number;
  /** Fixed-point sea movement rate, relative to the original transport. */
  readonly migrationSpeed: number;
  /** Automatic nutrient cost per newly reproduced insect. */
  readonly reproductionNutrientCost: number;
}

export const ColonyStateSchema = z.object({
  species: z.enum(SPECIES_IDS),
  evolutions: z.object({
    brood: z.number().int().min(0).optional(),
    capacity: z.number().int().min(0).optional(),
    swarm: z.number().int().min(0).optional(),
    chambers: z.number().int().min(0).optional(),
  }),
});
