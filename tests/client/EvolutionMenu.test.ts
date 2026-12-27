import { ColonyState, SPECIES_IDS } from "@openfront/engine-api/game/Colony";
import { EventBus } from "@openfront/shared/EventBus";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  EvolutionMenu,
  ShowEvolutionMenuEvent,
} from "../../src/client/hud/layers/EvolutionMenu";
import { ResearchEvolutionIntentEvent } from "../../src/client/Transport";
import { UIState } from "../../src/client/UIState";
import { GameView } from "../../src/client/view";

vi.mock("../../src/client/Utils", () => ({
  translateText: (key: string, values?: { level?: number }) =>
    key === "evolution.level" ? `Level ${values?.level}` : key,
}));

let menu: EvolutionMenu | undefined;

afterEach(() => {
  menu?.close();
  menu?.remove();
  menu = undefined;
});

async function setup(species: ColonyState["species"] = "ants") {
  let colony: ColonyState = { species, evolutions: {} };
  let nutrients = 500_000n;
  let alive = true;
  const eventBus = new EventBus();
  const intents: ResearchEvolutionIntentEvent[] = [];
  eventBus.on(ResearchEvolutionIntentEvent, (intent) => intents.push(intent));
  const player = {
    colonyState: () => colony,
    gold: () => nutrients,
    isAlive: () => alive,
  };
  const uiState: UIState = {
    attackRatio: 0.2,
    ghostStructure: null,
    rocketDirectionUp: true,
    upgradeMultiplier: 1,
  };
  menu = document.createElement("evolution-menu") as EvolutionMenu;
  menu.game = {
    myPlayer: () => player,
    inSpawnPhase: () => false,
  } as unknown as GameView;
  menu.eventBus = eventBus;
  menu.uiState = uiState;
  document.body.append(menu);
  menu.init();
  await menu.updateComplete;
  eventBus.emit(new ShowEvolutionMenuEvent());
  await menu.updateComplete;
  return {
    menu,
    uiState,
    intents,
    eventBus,
    colony: (value: ColonyState) => {
      colony = value;
    },
    nutrients: (value: bigint) => {
      nutrients = value;
    },
    alive: (value: boolean) => {
      alive = value;
    },
  };
}

function researchButton(id: string): HTMLButtonElement {
  return menu!.querySelector(`button[data-research="${id}"]`)!;
}

describe("Evolution menu", () => {
  it.each(SPECIES_IDS)(
    "shows exactly three repeatable upgrades for %s and relays research once",
    async (species) => {
      const ctx = await setup(species);
      expect(ctx.menu.isOpen()).toBe(true);
      expect(ctx.uiState.evolutionOpen).toBe(true);
      expect(researchButton("brood").disabled).toBe(false);
      expect(
        Array.from(ctx.menu.querySelectorAll("[data-evolution]")).map((row) =>
          row.getAttribute("data-evolution"),
        ),
      ).toEqual(["chambers", "swarm", "brood"]);
      expect(ctx.menu.querySelector('[data-research="capacity"]')).toBeNull();
      expect(researchButton("chambers").disabled).toBe(false);
      expect(researchButton("swarm").disabled).toBe(false);
      researchButton("brood").click();
      researchButton("brood").click();
      expect(ctx.intents.map((intent) => intent.evolution)).toEqual(["brood"]);
      ctx.colony({ species, evolutions: { brood: 1 } });
      ctx.menu.tick();
      await ctx.menu.updateComplete;
      expect(researchButton("chambers").disabled).toBe(false);
      ctx.nutrients(149_999n);
      ctx.menu.tick();
      await ctx.menu.updateComplete;
      expect(researchButton("chambers").disabled).toBe(true);
      expect(researchButton("brood").disabled).toBe(true);
      ctx.colony({ species, evolutions: { brood: 2, swarm: 1 } });
      ctx.menu.tick();
      await ctx.menu.updateComplete;
      expect(researchButton("brood").textContent).toContain(
        "evolution.research",
      );
      expect(researchButton("brood").textContent).toContain("300K");
      expect(researchButton("swarm").disabled).toBe(true);
      ctx.nutrients(10_000_000n);
      ctx.colony({
        species,
        evolutions: { brood: 20, swarm: 10, chambers: 10 },
      });
      ctx.menu.tick();
      await ctx.menu.updateComplete;
      expect(researchButton("brood").disabled).toBe(false);
      expect(researchButton("swarm").disabled).toBe(false);
      expect(researchButton("chambers").disabled).toBe(false);
      expect(
        ctx.menu.querySelector('[data-evolution="brood"]')?.textContent,
      ).toContain("Level 20");
      expect(researchButton("brood").textContent).toContain("2.10M");
      expect(ctx.menu.textContent).not.toContain("evolution.researched");
    },
  );

  it("releases gameplay input on Escape and closes when the colony dies", async () => {
    const ctx = await setup();
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    await ctx.menu.updateComplete;
    expect(ctx.menu.isOpen()).toBe(false);
    expect(ctx.uiState.evolutionOpen).toBe(false);
    ctx.eventBus.emit(new ShowEvolutionMenuEvent());
    await ctx.menu.updateComplete;
    ctx.alive(false);
    ctx.menu.tick();
    expect(ctx.menu.isOpen()).toBe(false);
    expect(ctx.uiState.evolutionOpen).toBe(false);
  });
});
