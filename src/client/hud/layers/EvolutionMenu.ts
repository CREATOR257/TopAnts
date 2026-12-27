import {
  EvolutionId,
  RESEARCHABLE_EVOLUTION_IDS,
} from "@openfront/engine-api/game/Colony";
import {
  EVOLUTIONS,
  evolutionResearchStatus,
} from "@openfront/engine-lib/ColonyDefinitions";
import { renderNumber } from "@openfront/engine-lib/Format";
import { EventBus } from "@openfront/shared/EventBus";
import { html } from "lit";
import { customElement, state } from "lit/decorators.js";
import { BaseModal } from "../../components/BaseModal";
import { Controller } from "../../Controller";
import { CloseViewEvent } from "../../InputHandler";
import { ResearchEvolutionIntentEvent } from "../../Transport";
import { UIState } from "../../UIState";
import { translateText } from "../../Utils";
import { GameView } from "../../view";
import { goldCoinIcon } from "../HotbarIcons";

export class ShowEvolutionMenuEvent {}

@customElement("evolution-menu")
export class EvolutionMenu extends BaseModal implements Controller {
  public game: GameView;
  public eventBus: EventBus;
  public uiState: UIState;

  @state() private pending: {
    id: EvolutionId;
    level: number;
    since: number;
  } | null = null;

  init(): void {
    this.eventBus.on(ShowEvolutionMenuEvent, () => {
      const player = this.game.myPlayer();
      if (
        player?.isAlive() &&
        player.colonyState?.() &&
        !this.game.inSpawnPhase()
      ) {
        this.eventBus.emit(new CloseViewEvent());
        this.open();
      }
    });
  }

  getTickIntervalMs(): number {
    return 250;
  }

  tick(): void {
    if (!this.isOpen()) return;
    const player = this.game.myPlayer();
    if (!player?.isAlive()) {
      this.close();
      return;
    }
    if (
      this.pending &&
      ((player.colonyState?.()?.evolutions[this.pending.id] ?? 0) >
        this.pending.level ||
        performance.now() - this.pending.since > 2000)
    )
      this.pending = null;
    this.requestUpdate();
  }

  protected modalConfig() {
    return {
      title: translateText("evolution.title"),
      hideHeader: false,
      hideCloseButton: false,
      maxWidth: "560px",
    };
  }

  protected onOpen(): void {
    this.uiState.evolutionOpen = true;
    this.uiState.ghostStructure = null;
    this.requestUpdate();
  }

  protected onClose(): void {
    this.uiState.evolutionOpen = false;
    this.pending = null;
  }

  disconnectedCallback(): void {
    if (this.uiState) this.uiState.evolutionOpen = false;
    super.disconnectedCallback();
  }

  private research(id: EvolutionId): void {
    const player = this.game.myPlayer();
    if (!player || this.pending || !player.isAlive()) return;
    const status = evolutionResearchStatus(
      player.colonyState?.() ?? null,
      id,
      player.gold(),
    );
    if (!status.available) return;
    this.pending = { id, level: status.level, since: performance.now() };
    this.eventBus.emit(new ResearchEvolutionIntentEvent(id));
  }

  protected renderBody() {
    const player = this.game?.myPlayer();
    const colony = player?.colonyState?.() ?? null;
    if (!colony) return html``;
    return html`
      <div class="p-4 text-white space-y-3">
        <div class="flex items-center justify-between gap-3 text-sm">
          <span class="text-gray-300"
            >${translateText(`species.${colony.species}.name`)}</span
          >
          <span class="flex items-center gap-1.5 tabular-nums text-yellow-300">
            <img src=${goldCoinIcon} alt="" width="18" height="18" />
            ${renderNumber(player?.gold() ?? 0n)}
            ${translateText("player_panel.gold")}
          </span>
        </div>
        <div class="text-xs space-y-1">
          <p class="text-emerald-300">
            ${translateText(`species.${colony.species}.strength`)}
          </p>
          <p class="text-amber-200">
            ${translateText(`species.${colony.species}.weakness`)}
          </p>
        </div>
        ${RESEARCHABLE_EVOLUTION_IDS.map((id) => {
          const definition = EVOLUTIONS[id];
          const status = evolutionResearchStatus(
            colony,
            id,
            player?.gold() ?? 0n,
          );
          const pending = this.pending?.id === id;
          const prerequisite = definition.prerequisite;
          const restriction =
            status.reason === "species"
              ? translateText("evolution.species_only", {
                  species: definition.species
                    .map((species) => translateText(`species.${species}.name`))
                    .join(", "),
                })
              : status.reason === "prerequisite" && prerequisite
                ? translateText("evolution.requires", {
                    upgrade: translateText(
                      `evolution.upgrades.${prerequisite.evolution}.name`,
                    ),
                    level: prerequisite.level,
                  })
                : status.reason
                  ? translateText(`evolution.status.${status.reason}`)
                  : "";
          return html`
            <div
              class="flex flex-col sm:flex-row sm:items-center gap-3 p-3 bg-gray-800/80 border border-gray-600 rounded-lg"
              data-evolution=${id}
            >
              <div class="flex-1 min-w-0">
                <div class="flex items-baseline justify-between gap-2">
                  <span class="font-bold text-sm"
                    >${translateText(`evolution.upgrades.${id}.name`)}</span
                  >
                  <span class="text-xs text-gray-400 whitespace-nowrap"
                    >${translateText("evolution.level", {
                      level: status.level,
                    })}</span
                  >
                </div>
                <p class="text-xs text-aquarius mt-1">
                  ${translateText(`evolution.upgrades.${id}.benefit`)}
                </p>
                <p class="text-xs text-gray-400 mt-1">
                  ${restriction ||
                  translateText(`evolution.upgrades.${id}.description`)}
                </p>
              </div>
              <button
                type="button"
                class="shrink-0 rounded-md border border-gray-500 px-3 py-2 text-xs font-bold bg-gray-700 hover:bg-gray-600 disabled:opacity-50 disabled:cursor-not-allowed min-w-[108px]"
                ?disabled=${!status.available || this.pending !== null}
                @click=${() => this.research(id)}
                data-research=${id}
              >
                ${pending
                  ? translateText("evolution.researching")
                  : translateText("evolution.research")}
                ${status.cost !== null
                  ? html`<span
                      class="flex justify-center items-center gap-1 mt-1 text-yellow-300 tabular-nums"
                      ><img
                        src=${goldCoinIcon}
                        alt=""
                        width="12"
                        height="12"
                      />${renderNumber(status.cost)}</span
                    >`
                  : ""}
              </button>
            </div>
          `;
        })}
      </div>
    `;
  }
}
