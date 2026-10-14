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
}

export const ColonyStateSchema = z.object({
  species: z.enum(SPECIES_IDS),
  evolutions: z.object({
    brood: z.number().int().min(0).max(2).optional(),
    capacity: z.number().int().min(0).max(1).optional(),
    swarm: z.number().int().min(0).max(1).optional(),
    chambers: z.number().int().min(0).max(1).optional(),
  }),
});
