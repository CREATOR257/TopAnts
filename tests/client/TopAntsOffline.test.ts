import {
  GameMapType,
  GameMode,
  GameType,
} from "@openfront/engine-api/game/GameTypes";
import type { GameStartInfo } from "@openfront/engine-api/Schemas";
import { EventBus } from "@openfront/shared/EventBus";
import type { ServerMessage } from "@openfront/shared/WireSchemas";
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

  it("starts exactly one human against one AI through the existing singleplayer event", async () => {
    const fetch = vi.fn(() => Promise.reject(new Error("Network unavailable")));
    vi.stubGlobal("fetch", fetch);
    const modal = document.createElement("single-player-modal") as any;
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
      gameType: GameType.Singleplayer,
      gameMap: GameMapType.TheBox,
      gameMode: GameMode.FFA,
      nations: 1,
      bots: 0,
      infiniteGold: false,
      infiniteTroops: false,
    });
    expect(crazyGamesSDK.requestMidgameAd).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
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
