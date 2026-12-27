import { SPECIES_IDS } from "@openfront/engine-api/game/Colony";
import { UnitType } from "@openfront/engine-api/game/GameTypes";
import { speciesStructureFor } from "@openfront/engine-lib/SpeciesStructures";
import { EventBus } from "@openfront/shared/EventBus";
import { describe, expect, it } from "vitest";
import "../../src/client/hud/layers/BuildMenu";
import type { BuildMenu } from "../../src/client/hud/layers/BuildMenu";
import "../../src/client/hud/layers/UnitDisplay";
import type { UnitDisplay } from "../../src/client/hud/layers/UnitDisplay";
import { speciesStructurePresentation } from "../../src/client/hud/SpeciesStructurePresentation";
import {
  ALL_UNIT_TYPES,
  STRUCTURE_ATLAS_ORDER,
  STRUCTURE_TYPES,
} from "../../src/client/render/types";

const sharedStructures = [
  UnitType.City,
  UnitType.DefensePost,
  UnitType.Factory,
];

describe("species specialist build controls", () => {
  for (const species of SPECIES_IDS) {
    it(`${species} retains shared structures and sees only its own specialist`, async () => {
      const specialist = speciesStructureFor(species);
      const customTypes = SPECIES_IDS.map(speciesStructureFor);
      const allowed = [...sharedStructures, ...customTypes];
      const player = {
        colonyState: () => ({ species, evolutions: {} }),
        buildables: async () =>
          allowed.map((type) => ({
            type,
            cost: 150_000n,
            canBuild: true,
            canUpgrade: false,
          })),
        totalUnitLevels: () => 0,
        units: () => [],
        gold: () => 1_000_000n,
        isAlive: () => true,
      };
      const game = {
        myPlayer: () => player,
        inSpawnPhase: () => false,
        config: () => ({
          isUnitDisabled: (type: UnitType) => !allowed.includes(type),
          gameConfig: () => ({ topAnts: false }),
        }),
      } as any;
      const menu = document.createElement("build-menu") as BuildMenu;
      menu.game = game;
      menu.eventBus = new EventBus();
      document.body.append(menu);
      try {
        menu.showMenu(1);
        await Promise.resolve();
        await menu.updateComplete;
        const icons = Array.from(menu.shadowRoot!.querySelectorAll("img")).map(
          (image) => image.getAttribute("src"),
        );
        expect(icons).toContain(speciesStructurePresentation[specialist].icon);
        for (const other of customTypes.filter((type) => type !== specialist)) {
          expect(icons).not.toContain(speciesStructurePresentation[other].icon);
        }
        expect(menu.shadowRoot!.querySelectorAll(".build-button")).toHaveLength(
          4,
        );
        const display = document.createElement("unit-display") as UnitDisplay;
        display.game = game;
        display.uiState = { ghostStructure: null } as any;
        display.eventBus = new EventBus();
        document.body.append(display);
        try {
          await display.updateComplete;
          const button = display
            .querySelector(
              `img[src="${speciesStructurePresentation[specialist].icon}"]`,
            )!
            .closest(".cursor-pointer") as HTMLElement;
          expect(button).not.toBeNull();
          button.click();
          expect(display.uiState.ghostStructure).toBe(specialist);
        } finally {
          display.remove();
        }
      } finally {
        menu.remove();
      }
    });
  }

  it("classifies specialist updates as structures in live and replay render headers", () => {
    expect(STRUCTURE_ATLAS_ORDER.slice(0, 6)).toEqual([
      UnitType.City,
      UnitType.Port,
      UnitType.Factory,
      UnitType.DefensePost,
      UnitType.SAMLauncher,
      UnitType.MissileSilo,
    ]);
    for (const species of SPECIES_IDS) {
      const type = speciesStructureFor(species);
      expect(STRUCTURE_TYPES.has(type)).toBe(true);
      expect(ALL_UNIT_TYPES).toContain(type);
      expect(STRUCTURE_ATLAS_ORDER).toContain(type);
    }
    expect(new Set(ALL_UNIT_TYPES).size).toBe(ALL_UNIT_TYPES.length);
  });
});
