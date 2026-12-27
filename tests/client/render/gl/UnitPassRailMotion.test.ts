import { UnitType } from "@openfront/engine-api/game/GameTypes";
import { afterEach, describe, expect, it, vi } from "vitest";
import { writeRailPosition } from "../../../../src/client/render/frame/RailMotion";
import { UnitPass } from "../../../../src/client/render/gl/passes/UnitPass";
import { unitStateFromUpdate } from "../../../../src/client/view/EntityState";
import { makeUnitUpdate } from "../../../util/viewStubs";

function harness() {
  const bytes = new ArrayBuffer(256);
  const groundBuf = {
    float32: new Float32Array(bytes),
    uint8: new Uint8Array(bytes),
    buffer: {},
    ensureCapacity: vi.fn(),
  };
  const pass = Object.create(UnitPass.prototype) as UnitPass;
  const bufferSubData = vi.fn();
  Object.assign(pass, {
    mapW: 10,
    gl: { ARRAY_BUFFER: 0x8892, bindBuffer: vi.fn(), bufferSubData },
    typeToAtlasCol: new Map(),
    groundBuf,
    missileBuf: { float32: new Float32Array(16) },
    smoothSegs: [],
    groundSmoothPaths: [],
    lastGameTick: -1,
    lastUnitsUpdateMs: 0,
    tickIntervalMs: 100,
    groundSmoothingDurationMs: 100,
    groundSmoothingActive: false,
    localPlayerID: 0,
  });
  const train = unitStateFromUpdate(
    makeUnitUpdate({ id: 1, unitType: UnitType.Train, pos: 11 }),
  );
  train.lastPos = 0;
  train.movementPath = [0, 1, 11];
  const units = new Map([[1, train]]);
  let now = 1000;
  vi.spyOn(performance, "now").mockImplementation(() => now);
  const sample = (at: number) => {
    now = at;
    (
      pass as unknown as { applyGroundSmoothing(): void }
    ).applyGroundSmoothing();
    return [...groundBuf.float32.slice(0, 2)];
  };
  const update = (tick: number, at: number) => {
    now = at;
    pass.updateUnits(units, tick);
  };
  return { train, groundBuf, bufferSubData, sample, update };
}

afterEach(() => vi.restoreAllMocks());

describe("rail transport interpolation", () => {
  it("follows each rail segment through a bend rather than cutting the corner", () => {
    const h = harness();
    h.update(0, 1000);
    h.update(1, 1100);
    expect(h.sample(1100)).toEqual([0, 0]);
    expect(h.sample(1125)).toEqual([0.5, 0]);
    expect(h.sample(1150)).toEqual([1, 0]);
    expect(h.sample(1175)).toEqual([1, 0.5]);
    expect(h.sample(1200)).toEqual([1, 1]);
    expect(h.train.pos).toBe(11);
    expect(h.train.lastPos).toBe(0);
  });

  it("uses actual tick cadence at fast and slow game speeds", () => {
    const h = harness();
    h.update(0, 1000);
    h.update(1, 1050); // 2x speed: finish the path in 50ms.
    expect(h.sample(1075)).toEqual([1, 0]);
    expect(h.sample(1100)).toEqual([1, 1]);
    h.update(2, 1250); // 0.5x speed: finish in 200ms.
    expect(h.sample(1350)).toEqual([1, 0]);
    expect(h.sample(1450)).toEqual([1, 1]);
  });

  it("settles at its simulation position during a pause and resumes normally", () => {
    const h = harness();
    h.update(0, 1000);
    h.update(1, 1100);
    expect(h.sample(5000)).toEqual([1, 1]);
    h.update(2, 5100);
    expect(h.sample(5150)).toEqual([1, 0]);
    expect(h.sample(5200)).toEqual([1, 1]);
  });

  it("does not animate across catch-up jumps or backwards replay seeks", () => {
    const h = harness();
    h.update(0, 1000);
    h.update(20, 1100);
    expect(h.sample(1125)).toEqual([1, 1]);
    h.update(5, 1200);
    expect(h.sample(1225)).toEqual([1, 1]);
  });

  it("does not restart interpolation when the same tick is uploaded again", () => {
    const h = harness();
    h.update(0, 1000);
    h.update(1, 1100);
    h.update(1, 1140);
    expect(h.sample(1150)).toEqual([1, 0]);
  });

  it("leaves stopped transports still and hides inactive ones immediately", () => {
    const h = harness();
    h.update(0, 1000);
    h.train.movementPath = [];
    h.update(1, 1100);
    h.bufferSubData.mockClear();
    expect(h.sample(1150)).toEqual([1, 1]);
    expect(h.bufferSubData).not.toHaveBeenCalled();
    h.train.isActive = false;
    h.update(2, 1200);
    h.bufferSubData.mockClear();
    h.sample(1250);
    expect(h.bufferSubData).not.toHaveBeenCalled();
  });

  it("smooths older replay endpoint records and preserves packed sprite metadata", () => {
    const h = harness();
    h.train.movementPath = undefined;
    h.update(0, 1000);
    h.update(1, 1100);
    const packed = h.groundBuf.float32.slice(2, 4);
    expect(h.sample(1150)).toEqual([0.5, 0.5]);
    expect(h.groundBuf.float32.slice(2, 4)).toEqual(packed);
  });

  it("writes separate instances without touching other transports", () => {
    const f32 = new Float32Array([99, 99, 2, 3, 0, 0, 4, 5]);
    writeRailPosition(f32, 4, [20, 21, 31], 10, 0.5);
    expect([...f32]).toEqual([99, 99, 2, 3, 1, 2, 4, 5]);
    writeRailPosition(f32, 4, [20, 21, 31], 10, 2);
    expect([...f32.slice(4, 6)]).toEqual([1, 3]);
  });
});
