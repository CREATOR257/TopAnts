import { UnitType } from "@openfront/engine-api/game/GameTypes";
import {
  FOOD_HOTSPOT_BONUS_PERCENT,
  FOOD_HOTSPOT_RADIUS,
  FoodHotspot,
} from "@openfront/engine-lib/FoodHotspots";
import { EventBus } from "@openfront/shared/EventBus";
import { Controller } from "../Controller";
import {
  foodHotspotsFor,
  hoveredFoodHotspot,
} from "../FoodHotspotPresentation";
import {
  CloseViewEvent,
  TouchEvent as MapTouchEvent,
  MouseMoveEvent,
} from "../InputHandler";
import { MapRenderer } from "../render/gl";
import { TransformHandler } from "../TransformHandler";
import { UIState } from "../UIState";
import { translateText } from "../Utils";
import { GameView } from "../view";

/** Map objectives consume existing pointer events without intercepting attacks or construction. */
export class FoodHotspotController implements Controller {
  private patches: readonly FoodHotspot[] = [];
  private pointer: { x: number; y: number } | null = null;
  private tooltip: HTMLDivElement | null = null;
  private tooltipTitle: HTMLElement | null = null;
  private tooltipOwner: HTMLElement | null = null;
  private tooltipBenefit: HTMLElement | null = null;
  private focusID: number | null = null;
  private showRanges = false;

  constructor(
    private readonly game: GameView,
    private readonly eventBus: EventBus,
    private readonly transform: TransformHandler,
    private readonly view: MapRenderer,
    private readonly uiState: UIState,
    private readonly input: HTMLElement,
  ) {}

  init(): void {
    if (!this.game.config().gameConfig().topAnts) return;
    this.patches = foodHotspotsFor(this.game);
    this.view.updateFoodHotspots(
      this.patches.map((patch) => ({
        id: patch.id,
        x: this.game.x(patch.tile),
        y: this.game.y(patch.tile),
        kind: patch.kind,
      })),
    );
    document.getElementById("topants-food-tooltip")?.remove();
    this.tooltip = document.createElement("div");
    this.tooltip.id = "topants-food-tooltip";
    this.tooltip.setAttribute("role", "tooltip");
    this.tooltip.style.cssText =
      "position:fixed;display:none;pointer-events:none;z-index:9998;max-width:260px;padding:8px 10px;border:1px solid rgba(255,255,255,.2);border-radius:8px;background:rgba(20,24,32,.96);box-shadow:0 4px 16px rgba(0,0,0,.35);color:#fff;font-family:inherit;font-size:12px;line-height:1.45;";
    this.tooltipTitle = document.createElement("strong");
    this.tooltipOwner = document.createElement("div");
    this.tooltipOwner.style.color = "#cbd5e1";
    this.tooltipBenefit = document.createElement("div");
    this.tooltipBenefit.style.color = "#fde68a";
    this.tooltip.append(
      this.tooltipTitle,
      this.tooltipOwner,
      this.tooltipBenefit,
    );
    // The input overlay is removed when a match stops, so its tooltip leaves too.
    this.input.append(this.tooltip);
    const onPointer = (event: MouseMoveEvent | MapTouchEvent) => {
      this.pointer = { x: event.x, y: event.y };
      this.refresh();
    };
    this.eventBus.on(MouseMoveEvent, onPointer);
    this.eventBus.on(MapTouchEvent, onPointer);
    this.eventBus.on(CloseViewEvent, () => {
      this.pointer = null;
      this.refresh();
    });
    this.input.addEventListener("pointerleave", () => {
      this.pointer = null;
      this.refresh();
    });
  }

  tick(): void {
    this.refresh();
  }

  getTickIntervalMs(): number {
    return 100;
  }

  private refresh(): void {
    if (!this.tooltip) return;
    const building = this.uiState.ghostStructure === UnitType.Factory;
    let patch: FoodHotspot | undefined;
    const pointer = this.pointer;
    const hidden = this.uiState.evolutionOpen;
    const target = pointer && document.elementFromPoint?.(pointer.x, pointer.y);
    const overMap = !target || this.input.contains(target);
    if (pointer && !hidden && overMap) {
      const cell = this.transform.screenToWorldCoordinates(
        pointer.x,
        pointer.y,
      );
      if (this.game.isValidCoord(cell.x, cell.y)) {
        patch = hoveredFoodHotspot(
          this.game,
          this.patches,
          cell.x,
          cell.y,
          this.transform.scale,
        );
      }
    }
    const focusID = patch?.id ?? null;
    const showRanges = building && !hidden;
    if (focusID !== this.focusID || showRanges !== this.showRanges) {
      this.focusID = focusID;
      this.showRanges = showRanges;
      this.view.setFoodHotspotFocus(focusID, showRanges);
    }
    if (!patch || !pointer) {
      this.tooltip.style.display = "none";
      return;
    }
    const ownerID = this.game.ownerID(patch.tile);
    const owner = ownerID === 0 ? null : this.game.playerBySmallID(ownerID);
    this.tooltipTitle!.textContent = translateText(
      `food_hotspot.${patch.kind}`,
    );
    this.tooltipOwner!.textContent =
      owner === null || !owner.isPlayer()
        ? translateText("food_hotspot.unclaimed")
        : translateText("food_hotspot.controlled_by", {
            colony: owner.displayName(),
          });
    this.tooltipBenefit!.textContent = translateText("food_hotspot.benefit", {
      percent: FOOD_HOTSPOT_BONUS_PERCENT,
      radius: FOOD_HOTSPOT_RADIUS,
    });
    this.tooltip.style.display = "block";
    this.tooltip.style.left = `${Math.max(8, Math.min(pointer.x + 14, window.innerWidth - 280))}px`;
    this.tooltip.style.top = `${Math.max(8, Math.min(pointer.y + 16, window.innerHeight - this.tooltip.offsetHeight - 8))}px`;
  }
}
