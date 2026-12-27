import { UnitType } from "@openfront/engine-api/game/GameTypes";
import { EventBus } from "@openfront/shared/EventBus";
import { afterEach, describe, expect, it } from "vitest";
import { InputHandler, ZoomEvent } from "../../src/client/InputHandler";
import { UIState } from "../../src/client/UIState";
import { UserSettings } from "../../src/client/UserSettings";
import { GameView } from "../../src/client/view";

let handler: InputHandler | undefined;
let canvas: HTMLElement | undefined;
afterEach(() => {
  handler?.destroy();
  canvas?.remove();
  localStorage.clear();
});

function setup() {
  localStorage.clear();
  canvas = document.createElement("div");
  document.body.append(canvas);
  const uiState: UIState = {
    attackRatio: 0.2,
    ghostStructure: null,
    rocketDirectionUp: true,
    upgradeMultiplier: 1,
  };
  const eventBus = new EventBus();
  const zooms: ZoomEvent[] = [];
  eventBus.on(ZoomEvent, (event) => zooms.push(event));
  const game = {
    inSpawnPhase: () => false,
    myPlayer: () => ({ isAlive: () => true }),
    config: () => ({
      isUnitDisabled: (type: UnitType) =>
        ![
          UnitType.City,
          UnitType.DefensePost,
          UnitType.Factory,
          UnitType.Train,
          UnitType.TransportShip,
        ].includes(type),
    }),
  } as unknown as GameView;
  handler = new InputHandler(game, uiState, canvas, eventBus);
  handler.initialize();
  return { uiState, zooms, canvas, keys: new UserSettings().keybinds(false) };
}

function press(binding: string) {
  const shifted = binding.startsWith("Shift+");
  const code = shifted ? binding.slice(6) : binding;
  window.dispatchEvent(
    new KeyboardEvent("keydown", { code, shiftKey: shifted }),
  );
  window.dispatchEvent(new KeyboardEvent("keyup", { code, shiftKey: shifted }));
}

describe("TopAnts input boundaries", () => {
  it("keeps original nest and fortification shortcuts and refuses disabled weapon ghosts", () => {
    const ctx = setup();
    press(ctx.keys.buildWarship);
    expect(ctx.uiState.ghostStructure).toBeNull();
    press(ctx.keys.buildMissileSilo);
    expect(ctx.uiState.ghostStructure).toBeNull();
    press(ctx.keys.buildCity);
    expect(ctx.uiState.ghostStructure).toBe(UnitType.City);
    press(ctx.keys.buildFactory);
    expect(ctx.uiState.ghostStructure).toBe(UnitType.Factory);
    press(ctx.keys.buildDefensePost);
    expect(ctx.uiState.ghostStructure).toBe(UnitType.DefensePost);
  });

  it("blocks building and map zoom while Evolution is open and restores them on close", () => {
    const ctx = setup();
    ctx.uiState.evolutionOpen = true;
    press(ctx.keys.buildCity);
    ctx.canvas.dispatchEvent(
      new WheelEvent("wheel", { deltaY: 100, bubbles: true, cancelable: true }),
    );
    expect(ctx.uiState.ghostStructure).toBeNull();
    expect(ctx.zooms).toHaveLength(0);
    ctx.uiState.evolutionOpen = false;
    press(ctx.keys.buildCity);
    ctx.canvas.dispatchEvent(
      new WheelEvent("wheel", { deltaY: 100, bubbles: true, cancelable: true }),
    );
    expect(ctx.uiState.ghostStructure).toBe(UnitType.City);
    expect(ctx.zooms).toHaveLength(1);
  });
});
