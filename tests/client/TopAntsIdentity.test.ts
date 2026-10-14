import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../src/client/TopAntsMode", () => ({
  isTopAntsOffline: () => true,
}));
vi.mock("../../src/client/CrazyGamesSDK", () => ({
  crazyGamesSDK: {
    isOnCrazyGames: () => false,
    getUsername: async () => null,
    addAuthListener: () => {},
  },
}));
vi.mock("../../src/client/SteamSDK", () => ({
  steamSDK: { isOnSteam: () => false, getUser: async () => null },
}));
vi.mock("../../src/client/ClanApi", () => ({
  checkClanTagOwnership: vi.fn(async () => ({
    tag: null,
    error: "username.tag_not_member",
  })),
}));

import { getUserMe } from "../../src/client/Api";
import { checkClanTagOwnership } from "../../src/client/ClanApi";
import { LangSelector } from "../../src/client/LangSelector";
import { UsernameInput } from "../../src/client/UsernameInput";

async function mountLanguage(): Promise<LangSelector> {
  const selector = new LangSelector();
  document.body.append(selector);
  await vi.waitFor(() => {
    expect(selector.translations?.["topants.title"]).toBe(
      "TopAnts: The Living Frontier",
    );
  });
  await selector.updateComplete;
  return selector;
}

async function mountUsername(): Promise<UsernameInput> {
  const input = new UsernameInput();
  document.body.append(input);
  await input.updateComplete;
  // The real getUserMe() resolves its offline result in a microtask.
  await Promise.resolve();
  await input.updateComplete;
  return input;
}

beforeEach(() => {
  localStorage.clear();
  document.body.replaceChildren();
  // Match the real index.html: its generic translation attribute must not
  // overwrite the insect title with the upstream main.title afterwards.
  document.head.querySelectorAll("title").forEach((title) => title.remove());
  const title = document.createElement("title");
  title.dataset.i18n = "main.title";
  title.textContent = "OpenFront (ALPHA)";
  document.head.append(title);
  vi.spyOn(navigator, "language", "get").mockReturnValue("de-DE");
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => {
      throw new Error("Network unavailable");
    }),
  );
  vi.mocked(checkClanTagOwnership).mockClear();
});

afterEach(() => {
  document.body.replaceChildren();
  document.head.querySelectorAll("title").forEach((title) => title.remove());
  localStorage.clear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("TopAnts offline identity", () => {
  it("uses insect English despite saved and browser German without changing the saved preference", async () => {
    localStorage.setItem("lang", "de");
    const selector = await mountLanguage();

    expect(selector.currentLang).toBe("en");
    expect(selector.translateText("unit_type.city")).toBe("Colony Nest");
    expect(document.title).toBe("TopAnts: The Living Frontier");
    expect(selector.querySelector("button")).toBeNull();
    expect(selector.textContent?.trim()).toBe("");
    expect(localStorage.getItem("lang")).toBe("de");
    expect(fetch).not.toHaveBeenCalled();
  });

  it("ignores language-selection events that could restore human terminology", async () => {
    localStorage.setItem("lang", "de");
    const selector = await mountLanguage();
    window.dispatchEvent(
      new CustomEvent("language-selected", { detail: { lang: "de" } }),
    );
    await Promise.resolve();
    await selector.updateComplete;

    expect(selector.currentLang).toBe("en");
    expect(selector.translateText("unit_type.city")).toBe("Colony Nest");
    expect(document.title).toBe("TopAnts: The Living Frontier");
    expect(localStorage.getItem("lang")).toBe("de");
    expect(fetch).not.toHaveBeenCalled();
  });

  it("offers an editable colony name with no account or clan controls and no ownership requests", async () => {
    await mountLanguage();
    localStorage.setItem("username", "Ant Colony");
    localStorage.setItem("clanTag", "ALLY");
    localStorage.setItem("useVerifiedName", "true");
    const username = await mountUsername();
    const field = username.querySelector<HTMLInputElement>("input");

    expect(field).not.toBeNull();
    expect(field?.value).toBe("Ant Colony");
    expect(field?.disabled).toBe(false);
    expect(username.querySelector("button")).toBeNull();
    expect(username.querySelector("#clan-tag-button")).toBeNull();
    expect(username.getClanTag()).toBeNull();
    expect(username.canPlay()).toBe(true);
    expect(localStorage.getItem("clanTag")).toBe("ALLY");
    expect(await getUserMe()).toBe(false);
    expect(checkClanTagOwnership).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();

    field!.value = "New Colony";
    field!.dispatchEvent(new Event("input"));
    await username.updateComplete;
    expect(username.getUsername()).toBe("New Colony");
    expect(username.canPlay()).toBe(true);
    expect(localStorage.getItem("username")).toBe("New Colony");
    expect(localStorage.getItem("clanTag")).toBe("ALLY");
    expect(checkClanTagOwnership).not.toHaveBeenCalled();
  });

  it("does not let a malformed saved clan tag block an offline match", async () => {
    await mountLanguage();
    localStorage.setItem("username", "Ant Colony");
    localStorage.setItem("clanTag", "!");
    const username = await mountUsername();

    expect(username.getUsername()).toBe("Ant Colony");
    expect(username.getClanTag()).toBeNull();
    expect(username.canPlay()).toBe(true);
    expect(username.validationError).toBe("");
    expect(localStorage.getItem("clanTag")).toBe("!");
    expect(username.querySelector("#username-validation-error")).toBeNull();
    expect(checkClanTagOwnership).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
  });
});
