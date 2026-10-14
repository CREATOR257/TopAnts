import {
  ColonyModifiers,
  ColonyState,
  EVOLUTION_IDS,
  EvolutionId,
  SpeciesId,
} from "@openfront/engine-api/game/Colony";

export const DEFAULT_COLONY_MODIFIERS: ColonyModifiers = Object.freeze({
  reproduction: 1,
  capacity: 1,
  attackerLoss: 1,
  fortification: 1,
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
    description: "Rapid reproduction and large colony populations.",
    implemented: true,
    modifiers: {
      ...DEFAULT_COLONY_MODIFIERS,
      reproduction: 1.1,
      capacity: 1.05,
    },
  },
  termites: {
    name: "Termites",
    nestName: "Termite Mound",
    description: "Strong colony fortifications.",
    implemented: true,
    modifiers: { ...DEFAULT_COLONY_MODIFIERS, fortification: 1.15 },
  },
  spiders: {
    name: "Spiders",
    nestName: "Nesting Grounds",
    description: "Forest adaptations and ambush evolutions are planned.",
    implemented: false,
    modifiers: DEFAULT_COLONY_MODIFIERS,
  },
  beetles: {
    name: "Beetles",
    nestName: "Burrow",
    description: "Armour and frontline durability are planned.",
    implemented: false,
    modifiers: DEFAULT_COLONY_MODIFIERS,
  },
  butterflies: {
    name: "Butterflies",
    nestName: "Breeding Grounds",
    description: "Long-distance migration and coastal adaptations are planned.",
    implemented: false,
    modifiers: DEFAULT_COLONY_MODIFIERS,
  },
};

interface EvolutionDefinition {
  readonly id: EvolutionId;
  readonly name: string;
  readonly category: "Population" | "Offence" | "Defence";
  readonly description: string;
  readonly benefit: string;
  readonly costs: readonly bigint[];
  readonly species: readonly SpeciesId[];
  /** Fractional change to the existing multiplier, per researched level. */
  readonly effects: Readonly<Partial<Record<keyof ColonyModifiers, number>>>;
  readonly prerequisite?: {
    readonly evolution: EvolutionId;
    readonly level: number;
  };
}

export const EVOLUTIONS: Readonly<Record<EvolutionId, EvolutionDefinition>> = {
  brood: {
    id: "brood",
    name: "Reproductive brood",
    category: "Population",
    description: "Improve the colony's reproduction rate.",
    benefit: "+10% reproduction per level",
    costs: [100_000n, 200_000n],
    species: ["ants", "termites"],
    effects: { reproduction: 0.1 },
  },
  capacity: {
    id: "capacity",
    name: "Colony capacity",
    category: "Population",
    description: "Expand the population supported by territory and nests.",
    benefit: "+10% population capacity",
    costs: [150_000n],
    species: ["ants", "termites"],
    effects: { capacity: 0.1 },
    prerequisite: { evolution: "brood", level: 1 },
  },
  swarm: {
    id: "swarm",
    name: "Swarm coordination",
    category: "Offence",
    description: "Coordinate territorial attacks to reduce colony losses.",
    benefit: "10% fewer casualties attacking enemy territory",
    costs: [150_000n],
    species: ["ants"],
    effects: { attackerLoss: -0.1 },
  },
  chambers: {
    id: "chambers",
    name: "Reinforced chambers",
    category: "Defence",
    description: "Strengthen the defensive effect of colony fortifications.",
    benefit: "+15% fortification effectiveness",
    costs: [150_000n],
    species: ["termites"],
    effects: { fortification: 0.15 },
  },
};

/** Recomputed on research or restore, never for each conquered tile. */
export function computeColonyModifiers(
  state: ColonyState | null,
): ColonyModifiers {
  if (state === null) return DEFAULT_COLONY_MODIFIERS;
  const modifiers = { ...SPECIES[state.species].modifiers };
  for (const id of EVOLUTION_IDS) {
    const level = state.evolutions[id] ?? 0;
    if (level === 0) continue;
    for (const key of Object.keys(
      EVOLUTIONS[id].effects,
    ) as (keyof ColonyModifiers)[]) {
      modifiers[key] *= 1 + EVOLUTIONS[id].effects[key]! * level;
    }
  }
  return Object.freeze(modifiers);
}

export type EvolutionUnavailableReason =
  | "no_colony"
  | "species"
  | "max_level"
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
  const cost = definition.costs[level] ?? null;
  let reason: EvolutionUnavailableReason | null = null;
  if (state === null) reason = "no_colony";
  else if (!definition.species.includes(state.species)) reason = "species";
  else if (cost === null) reason = "max_level";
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
