import { UnitType } from "@openfront/engine-api/game/GameTypes";
import { EventBus } from "@openfront/shared/EventBus";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FoodHotspotController } from "../../src/client/controllers/FoodHotspotController";
import { foodHotspotsFor } from "../../src/client/FoodHotspotPresentation";
import "../../src/client/hud/layers/BuildMenu";
import type { BuildMenu } from "../../src/client/hud/layers/BuildMenu";
import {
  CloseViewEvent,
  TouchEvent as MapTouchEvent,
  MouseMoveEvent,
} from "../../src/client/InputHandler";
import { MapRenderer } from "../../src/client/render/gl";
import { TransformHandler } from "../../src/client/TransformHandler";
import { UIState } from "../../src/client/UIState";
import { PlayerView } from "../../src/client/view";
import { foodGame } from "./fixtures/FoodGame";

vi.mock("../../src/client/Utils", () => ({
  translateText: (key: string, values?: Record<string, string | number>) =>
    `${key} ${JSON.stringify(values ?? {})}`,
}));

afterEach(() => {
  document.body.innerHTML = "";
  vi.restoreAllMocks();
});

describe("food objective map controller", () => {
  it("uploads markers once, keeps ranges contextual and refreshes ownership on ticks", () => {
    const { game, owners } = foodGame();
    const patch = foodHotspotsFor(game)[0];
    const bus = new EventBus();
    const view = { updateFoodHotspots: vi.fn(), setFoodHotspotFocus: vi.fn() };
    const transform = {
      scale: 1,
      screenToWorldCoordinates: (x: number, y: number) => ({ x, y }),
    } as TransformHandler;
    const ui: UIState = {
      ghostStructure: null,
      attackRatio: 20,
      rocketDirectionUp: true,
      upgradeMultiplier: 1,
    };
    const input = document.createElement("div");
    document.body.append(input);
    const controller = new FoodHotspotController(
      game,
      bus,
      transform,
      view as unknown as MapRenderer,
      ui,
      input,
    );
    controller.init();
    expect(view.updateFoodHotspots).toHaveBeenCalledTimes(1);
    expect(view.setFoodHotspotFocus).not.toHaveBeenCalled();
    bus.emit(new MouseMoveEvent(game.x(patch.tile), game.y(patch.tile)));
    expect(view.setFoodHotspotFocus).toHaveBeenLastCalledWith(patch.id, false);
    const tooltip = document.getElementById("topants-food-tooltip")!;
    expect(tooltip.style.pointerEvents).toBe("none");
    expect(tooltip.textContent).toContain("food_hotspot.unclaimed");
    owners.set(patch.tile, 1);
    controller.tick();
    expect(tooltip.textContent).toContain("Black Ant Kingdom");
    ui.ghostStructure = UnitType.Factory;
    controller.tick();
    expect(view.setFoodHotspotFocus).toHaveBeenLastCalledWith(patch.id, true);
    ui.evolutionOpen = true;
    controller.tick();
    expect(view.setFoodHotspotFocus).toHaveBeenLastCalledWith(null, false);
    expect(tooltip.style.display).toBe("none");
    expect(view.updateFoodHotspots).toHaveBeenCalledTimes(1);
  });

  it("hides hover details when the pointer leaves the game map", () => {
    const { game } = foodGame();
    const patch = foodHotspotsFor(game)[0];
    const bus = new EventBus();
    const view = { updateFoodHotspots: vi.fn(), setFoodHotspotFocus: vi.fn() };
    const input = document.createElement("div");
    document.body.append(input);
    const transform = {
      scale: 1,
      screenToWorldCoordinates: (x: number, y: number) => ({ x, y }),
    } as TransformHandler;
    const ui = { ghostStructure: null } as UIState;
    const controller = new FoodHotspotController(
      game,
      bus,
      transform,
      view as unknown as MapRenderer,
      ui,
      input,
    );
    controller.init();
    bus.emit(new MouseMoveEvent(game.x(patch.tile), game.y(patch.tile)));
    input.dispatchEvent(new Event("pointerleave"));
    expect(document.getElementById("topants-food-tooltip")!.style.display).toBe(
      "none",
    );
    expect(view.setFoodHotspotFocus).toHaveBeenLastCalledWith(null, false);
    bus.emit(new MapTouchEvent(game.x(patch.tile), game.y(patch.tile)));
    expect(document.getElementById("topants-food-tooltip")!.style.display).toBe(
      "block",
    );
    bus.emit(new CloseViewEvent());
    expect(document.getElementById("topants-food-tooltip")!.style.display).toBe(
      "none",
    );
    bus.emit(new MouseMoveEvent(game.x(patch.tile), game.y(patch.tile)));
    input.remove();
    expect(document.getElementById("topants-food-tooltip")).toBeNull();
  });

  it("updates the original chamber build card when control of nearby food changes", async () => {
    const { game, owners } = foodGame();
    const patch = foodHotspotsFor(game)[0];
    const player = {
      smallID: () => 1,
      totalUnitLevels: () => 0,
    } as unknown as PlayerView;
    vi.spyOn(game, "myPlayer").mockReturnValue(player);
    const menu = document.createElement("build-menu") as BuildMenu;
    menu.game = game;
    Object.assign(menu, { clickedTile: patch.tile });
    menu.playerBuildables = [
      {
        type: UnitType.Factory,
        canBuild: patch.tile,
        canUpgrade: false,
        cost: 1n,
        overlappingRailroads: [],
        ghostRailPaths: [],
      },
    ];
    document.body.append(menu);
    await menu.updateComplete;
    expect(menu.shadowRoot!.textContent).toContain(
      "food_hotspot.build_capture",
    );
    owners.set(patch.tile, 1);
    menu.requestUpdate();
    await menu.updateComplete;
    expect(menu.shadowRoot!.textContent).toContain("food_hotspot.build_bonus");
    expect(menu.shadowRoot!.textContent).not.toContain(
      "food_hotspot.build_capture",
    );
  });
});
