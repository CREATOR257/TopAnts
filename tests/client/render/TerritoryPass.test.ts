import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TerritoryPass } from "../../../src/client/render/gl/passes/TerritoryPass";
import { createRenderSettings } from "../../../src/client/render/gl/RenderSettings";
import {
  DEFENSE_BIT,
  OWNERSHIP_TRANSITION_BIT,
} from "../../../src/client/render/gl/utils/TileCodec";

const scatter = vi.hoisted(() => ({ patches: [] as number[][] }));
vi.mock("../../../src/client/render/gl/utils/GlUtils", () => ({
  createProgram: () => ({}),
  createMapQuad: () => ({}),
  shaderSrc: (source: string) => source,
}));
vi.mock("../../../src/client/render/gl/passes/TileScatterPass", () => ({
  TileScatterPass: class {
    count = 0;
    push(x: number, y: number, state: number) {
      scatter.patches.push([x, y, state]);
      this.count++;
    }
    clear() {
      this.count = 0;
    }
    flush() {
      this.count = 0;
    }
    dispose() {}
  },
}));

function setup() {
  const gl = new Proxy(
    {},
    {
      get: (_, name) => (name === "getUniformLocation" ? () => ({}) : vi.fn()),
    },
  ) as WebGL2RenderingContext;
  const settings = createRenderSettings();
  settings.tileDrip.bucketCount = 1;
  const texture = {} as WebGLTexture;
  const pass = new TerritoryPass(
    gl,
    3,
    2,
    texture,
    texture,
    texture,
    texture,
    texture,
    texture,
    texture,
    settings,
  );
  const tiles = new Uint16Array([1, 1, 0, 0, 0, 0]);
  pass.setLiveRef(tiles);
  pass.flushTileTexture();
  return { pass, tiles, gl };
}

describe("territory transition upload integration", () => {
  beforeEach(() => {
    scatter.patches.length = 0;
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("updates authoritative borders immediately and removes the display flag at 100ms", () => {
    const { pass, tiles } = setup();
    const border = vi.fn();
    pass.setBorderPatchConsumer(border);
    vi.spyOn(performance, "now").mockReturnValue(1000);
    tiles[0] = 2;
    pass.applyLiveDelta(tiles, [0]);
    pass.drainDripBucket();
    expect(border).toHaveBeenCalledWith(0, 0, 1, 2);
    expect(scatter.patches[scatter.patches.length - 1]).toEqual([
      0,
      0,
      2 | OWNERSHIP_TRANSITION_BIT,
    ]);
    vi.spyOn(performance, "now").mockReturnValue(1100);
    pass.drainDripBucket();
    expect(scatter.patches[scatter.patches.length - 1]).toEqual([0, 0, 2]);
    expect(border).toHaveBeenCalledTimes(1);
  });

  it("never animates initial state, complete state replacements, or spawn updates", () => {
    const { pass, tiles, gl } = setup();
    tiles[0] = 2;
    pass.applyLiveDelta(tiles, [0]);
    pass.flushAllDripBuckets();
    expect(scatter.patches[scatter.patches.length - 1]).toEqual([0, 0, 2]);
    tiles[0] = 3;
    pass.applyLiveDelta(tiles, [0]);
    pass.drainDripBucket();
    pass.setLiveRef(tiles);
    pass.draw(new Float32Array(9));
    expect(gl.drawArraysInstanced).not.toHaveBeenCalled();
  });

  it("keeps a running blend through defense changes without leaking the flag to source tiles", () => {
    const { pass, tiles } = setup();
    vi.spyOn(performance, "now").mockReturnValue(0);
    tiles[0] = 2;
    pass.applyLiveDelta(tiles, [0]);
    pass.drainDripBucket();
    vi.spyOn(performance, "now").mockReturnValue(60);
    tiles[0] = 2 | DEFENSE_BIT;
    pass.applyLiveDelta(tiles, [0]);
    pass.drainDripBucket();
    expect(tiles[0]).toBe(2 | DEFENSE_BIT);
    expect(scatter.patches[scatter.patches.length - 1]).toEqual([
      0,
      0,
      2 | DEFENSE_BIT | OWNERSHIP_TRANSITION_BIT,
    ]);
    vi.spyOn(performance, "now").mockReturnValue(100);
    pass.drainDripBucket();
    expect(scatter.patches[scatter.patches.length - 1]).toEqual([
      0,
      0,
      2 | DEFENSE_BIT,
    ]);
  });
});
