import { ColonyState } from "@openfront/engine-api/game/Colony";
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
  translateText: (key: string) => key,
}));

let menu: EvolutionMenu | undefined;

afterEach(() => {
  menu?.close();
  menu?.remove();
  menu = undefined;
});

async function setup() {
  let colony: ColonyState = { species: "ants", evolutions: {} };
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
  it("uses live prerequisites, costs and species restrictions and relays research once", async () => {
    const ctx = await setup();
    expect(ctx.menu.isOpen()).toBe(true);
    expect(ctx.uiState.evolutionOpen).toBe(true);
    expect(researchButton("brood").disabled).toBe(false);
    expect(researchButton("capacity").disabled).toBe(true);
    expect(researchButton("chambers").disabled).toBe(true);
    researchButton("brood").click();
    researchButton("brood").click();
    expect(ctx.intents.map((intent) => intent.evolution)).toEqual(["brood"]);
    ctx.colony({ species: "ants", evolutions: { brood: 1 } });
    ctx.menu.tick();
    await ctx.menu.updateComplete;
    expect(researchButton("capacity").disabled).toBe(false);
    ctx.nutrients(149_999n);
    ctx.menu.tick();
    await ctx.menu.updateComplete;
    expect(researchButton("capacity").disabled).toBe(true);
    expect(researchButton("brood").disabled).toBe(true);
    ctx.colony({ species: "ants", evolutions: { brood: 2, swarm: 1 } });
    ctx.menu.tick();
    await ctx.menu.updateComplete;
    expect(researchButton("brood").textContent).toContain(
      "evolution.researched",
    );
    expect(researchButton("swarm").disabled).toBe(true);
  });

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
