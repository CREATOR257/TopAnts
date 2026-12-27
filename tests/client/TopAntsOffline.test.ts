import { SPECIES_IDS } from "@openfront/engine-api/game/Colony";
import {
  Difficulty,
  GameMapSize,
  GameMapType,
  GameMode,
  GameType,
  maps,
} from "@openfront/engine-api/game/GameTypes";
import type { GameStartInfo } from "@openfront/engine-api/Schemas";
import { EventBus } from "@openfront/shared/EventBus";
import type { ServerMessage } from "@openfront/shared/WireSchemas";
import { render } from "lit";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("../../src/client/TopAntsMode", () => ({
  isTopAntsOffline: () => true,
}));
vi.mock("../../src/client/SingleplayerHeartbeat", () => ({
  startSingleplayerHeartbeat: vi.fn(),
}));
vi.mock("../../src/client/CrazyGamesSDK", () => ({
  crazyGamesSDK: {
    isOnCrazyGames: () => false,
    requestMidgameAd: vi.fn(async () => {}),
  },
}));

import { getNews, getStreams, getUserMe } from "../../src/client/Api";
import { getAuthHeader, userAuth } from "../../src/client/Auth";
import { SteamWishlist } from "../../src/client/components/SteamWishlist";
import {
  getPlayerCosmetics,
  getPlayerCosmeticsRefs,
} from "../../src/client/Cosmetics";
import { crazyGamesSDK } from "../../src/client/CrazyGamesSDK";
import { LocalServer } from "../../src/client/LocalServer";
import { startSingleplayerHeartbeat } from "../../src/client/SingleplayerHeartbeat";
import "../../src/client/SinglePlayerModal";
import { topAntsSkirmishMaps } from "../../src/client/TopAntsSkirmish";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("TopAnts offline runtime", () => {
  it("does not create a Steam browsing context when the original promo component mounts", async () => {
    const widget = document.createElement("steam-wishlist") as SteamWishlist;
    document.body.append(widget);
    try {
      await widget.updateComplete;
      expect(widget.querySelector("iframe")).toBeNull();
      expect(widget.textContent?.trim()).toBe("");
    } finally {
      widget.remove();
    }
  });

  it("resolves local identity and presentation with no account or catalog request", async () => {
    const fetch = vi.fn(() => Promise.reject(new Error("Network unavailable")));
    vi.stubGlobal("fetch", fetch);
    expect(await userAuth()).toBe(false);
    expect(await getAuthHeader()).toBe("");
    expect(await getUserMe()).toBe(false);
    expect(await getPlayerCosmeticsRefs()).toEqual({});
    expect(await getPlayerCosmetics()).toEqual({});
    expect(await getNews()).toEqual([]);
    expect((await getStreams()).live).toEqual([]);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("starts one human with the original World map, bot count and manifest nations offline", async () => {
    const fetch = vi.fn(() => Promise.reject(new Error("Network unavailable")));
    vi.stubGlobal("fetch", fetch);
    const modal = document.createElement("single-player-modal") as any;
    modal.mapLoader = {
      getMapData: () => ({
        manifest: async () => ({ nations: Array(150).fill({}) }),
      }),
    };
    await modal.loadNationCount();
    const events: any[] = [];
    modal.addEventListener("join-lobby", (event: Event) =>
      events.push((event as CustomEvent).detail),
    );
    await modal.startGame();
    expect(events).toHaveLength(1);
    expect(events[0].source).toBe("singleplayer");
    expect(events[0].gameStartInfo.players).toHaveLength(1);
    expect(events[0].gameStartInfo.config).toMatchObject({
      topAnts: true,
      topAntsSpecies: "ants",
      gameType: GameType.Singleplayer,
      gameMap: GameMapType.World,
      gameMode: GameMode.FFA,
      nations: "default",
      bots: 400,
      infiniteGold: false,
      infiniteTroops: false,
    });
    expect(crazyGamesSDK.requestMidgameAd).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
  });

  it("lets every insect species start through the same offline match setup", async () => {
    for (const species of SPECIES_IDS) {
      const modal = document.createElement("single-player-modal") as any;
      const container = document.createElement("div");
      render(modal.renderSpeciesSelector(), container);
      const select = container.querySelector("select")!;
      expect(Array.from(select.options).map((option) => option.value)).toEqual(
        SPECIES_IDS,
      );
      select.value = species;
      select.dispatchEvent(new Event("change"));
      expect(modal.selectedSpecies).toBe(species);
      const events: any[] = [];
      modal.addEventListener("join-lobby", (event: Event) =>
        events.push((event as CustomEvent).detail),
      );
      await modal.startGame();
      expect(events[0].gameStartInfo.config.topAntsSpecies).toBe(species);
      expect(events[0].gameStartInfo.players).toHaveLength(1);
    }
  });

  it("retains every original map and the selected bot, nation, difficulty and compact-map settings", async () => {
    expect(topAntsSkirmishMaps).toEqual(maps.map((map) => map.type));
    const fetch = vi.fn(() => Promise.reject(new Error("Network unavailable")));
    vi.stubGlobal("fetch", fetch);
    const modal = document.createElement("single-player-modal") as any;
    const events: any[] = [];
    modal.addEventListener("join-lobby", (event: Event) =>
      events.push((event as CustomEvent).detail),
    );
    modal.selectedMap = GameMapType.ArchipelagoSea;
    modal.bots = 38;
    modal.nations = 8;
    modal.defaultNationCount = 50;
    modal.selectedDifficulty = Difficulty.Hard;
    modal.compactMap = true;
    modal.overtime = true;
    modal.overtimeStartMinutes = 25;
    await modal.startGame();
    expect(events[0].gameStartInfo.config).toMatchObject({
      topAnts: true,
      gameMap: GameMapType.ArchipelagoSea,
      gameMapSize: GameMapSize.Compact,
      difficulty: Difficulty.Hard,
      nations: 8,
      bots: 38,
      waterNukes: false,
      doomsdayClock: { enabled: false },
      overtime: { enabled: true, startMinutes: 25 },
    });
    expect(fetch).not.toHaveBeenCalled();
  });

  it("shows working original bot and nation sliders alongside difficulty and compact-map controls", async () => {
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    );
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: true,
        json: async () => ({ name: "Map", nations: [] }),
      })),
    );
    const modal = document.createElement("single-player-modal") as any;
    modal.defaultNationCount = 150;
    modal.nations = 150;
    const container = document.createElement("div");
    document.body.append(container);
    try {
      render(modal.renderBody(), container);
      const settings = container.querySelector("game-config-settings") as any;
      await settings.updateComplete;
      const bots = settings.querySelector(
        'fluent-slider[labelKey="game_settings.bots"]',
      ) as any;
      const nations = settings.querySelector(
        'fluent-slider[labelKey="game_settings.nations"]',
      ) as any;
      expect(bots.value).toBe(400);
      expect(nations.value).toBe(150);
      bots.dispatchEvent(
        new CustomEvent("value-changed", { detail: { value: 80 } }),
      );
      nations.dispatchEvent(
        new CustomEvent("value-changed", { detail: { value: 12 } }),
      );
      expect(modal.bots).toBe(80);
      expect(modal.nations).toBe(12);
      const text = settings.textContent;
      expect(text).toContain("difficulty.medium");
      expect(text).toContain("game_settings.compact_map");
      expect(text).not.toContain("game_settings.water_nukes");
      expect(text).not.toContain("game_settings.doomsday_clock");
    } finally {
      container.remove();
    }
  });

  it("relays attacks as stamped local turns and ends without heartbeat or archival", async () => {
    vi.useFakeTimers();
    const fetch = vi.fn(() => Promise.reject(new Error("Network unavailable")));
    vi.stubGlobal("fetch", fetch);
    const clientID = "ant12345";
    const start = {
      gameID: "game1234",
      lobbyCreatedAt: Date.now(),
      players: [{ clientID, username: "Ant Colony", clanTag: null }],
      config: { topAnts: true, gameType: GameType.Singleplayer },
    } as GameStartInfo;
    const messages: ServerMessage[] = [];
    const server = new LocalServer(
      {
        gameStartInfo: start,
        gameID: start.gameID,
        playerName: "Ant Colony",
      } as any,
      false,
      new EventBus(),
    );
    server.updateCallback(
      () => {},
      (message) => messages.push(message),
    );
    try {
      server.start();
      server.onMessage({
        type: "intent",
        intent: { type: "attack", targetID: null, troops: 100 },
      });
      await vi.advanceTimersByTimeAsync(150);
      const turn = messages.find((m) => m.type === "turn");
      expect(turn?.type === "turn" && turn.turn.intents).toEqual([
        { type: "attack", targetID: null, troops: 100, clientID },
      ]);
      server.onMessage({
        type: "winner",
        winner: ["player", clientID],
        allPlayersStats: {},
      });
    } finally {
      server.endGame();
    }
    expect(startSingleplayerHeartbeat).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });
});
