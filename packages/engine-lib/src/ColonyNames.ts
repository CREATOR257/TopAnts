import { SPECIES_IDS, SpeciesId } from "@openfront/engine-api/game/Colony";
import { PseudoRandom } from "./PseudoRandom";
import { simpleHash } from "./Util";

export const COLONY_NAME_PREFIXES: Readonly<
  Record<SpeciesId, readonly string[]>
> = {
  ants: [
    "Black Ant",
    "Red Ant",
    "Fire Ant",
    "Leafcutter Ant",
    "Carpenter Ant",
    "Army Ant",
    "Weaver Ant",
    "Ant",
  ],
  termites: [
    "Ivory Termite",
    "Sand Termite",
    "Amber Termite",
    "Mound Termite",
    "Pale Termite",
    "Termite",
  ],
  spiders: [
    "Orb Spider",
    "Jumping Spider",
    "Wolf Spider",
    "Velvet Spider",
    "Garden Spider",
    "Spider",
  ],
  beetles: [
    "Stag Beetle",
    "Blue Beetle",
    "Copper Beetle",
    "Rhino Beetle",
    "Jewel Beetle",
    "Beetle",
  ],
  butterflies: [
    "Blue Butterfly",
    "Monarch Butterfly",
    "Glasswing Butterfly",
    "Golden Butterfly",
    "White Butterfly",
    "Butterfly",
  ],
};
export const COLONY_NAME_SUFFIXES = [
  "Enclave",
  "Mob",
  "Kingdom",
  "Colony",
  "Swarm",
  "Nest",
  "Brood",
  "Court",
  "Clan",
  "Realm",
  "Haven",
  "Throng",
] as const;

export interface ColonyIdentity {
  readonly name: string;
  readonly species: SpeciesId;
}

/** Presentation has its own seeded stream: never consume simulation randomness. */
export function colonyIdentity(
  originalName: string,
  ordinal: number,
): ColonyIdentity {
  const random = new PseudoRandom(
    simpleHash(`TopAnts:${originalName}:${ordinal}`),
  );
  const species = SPECIES_IDS[random.nextInt(0, SPECIES_IDS.length)];
  const prefixes = COLONY_NAME_PREFIXES[species];
  const prefix = prefixes[random.nextInt(0, prefixes.length)];
  const suffix =
    COLONY_NAME_SUFFIXES[random.nextInt(0, COLONY_NAME_SUFFIXES.length)];
  return { name: `${prefix} ${suffix}`, species };
}

/** Reserve a readable name for this match, numbering only actual collisions. */
export function uniqueColonyIdentity(
  originalName: string,
  ordinal: number,
  usedNames: Set<string>,
): ColonyIdentity {
  const identity = colonyIdentity(originalName, ordinal);
  let name = identity.name;
  let number = 2;
  while (usedNames.has(name)) name = `${identity.name} ${number++}`;
  usedNames.add(name);
  return { ...identity, name };
}
