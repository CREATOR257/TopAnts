import { describe, expect, it } from "vitest";
import { TerritoryTransitions } from "../../../src/client/render/gl/utils/TerritoryTransitions";

/** Composite the packed layers with the same alpha rule as the territory shader. */
function composite(layers: Float32Array, alpha = 0.588): number[] {
  let color = [0.2, 0.3, 0.4]; // terrain remains visible beneath translucent territory
  const palette: Record<number, number[]> = {
    1: [1, 0, 0],
    2: [0, 0, 1],
    3: [0, 1, 0],
  };
  for (let i = 0; i < layers.length; i += 5) {
    const opacity =
      (alpha * layers[i + 3]) / Math.max(0.000001, 1 - alpha * layers[i + 4]);
    color = color.map(
      (channel, j) =>
        channel * (1 - opacity) + palette[layers[i + 2]][j] * opacity,
    );
  }
  return color;
}

function expectColor(actual: number[], expected: number[]): void {
  for (let i = 0; i < 3; i++) expect(actual[i]).toBeCloseTo(expected[i], 6);
}

describe("territorial ownership colour transitions", () => {
  it("blends player colours over exactly 100ms without darkening the terrain", () => {
    const transitions = new TerritoryTransitions(100);
    transitions.change(12, 1, 2, 1000);
    expectColor(
      composite(transitions.pack(1000, 10)),
      [0.6704, 0.1236, 0.1648],
    );
    expectColor(
      composite(transitions.pack(1050, 10)),
      [0.3764, 0.1236, 0.4588],
    );
    expectColor(
      composite(transitions.pack(1100, 10)),
      [0.0824, 0.1236, 0.7528],
    );
    const complete: number[] = [];
    transitions.expire(1099, (ref) => complete.push(ref));
    expect(complete).toEqual([]);
    transitions.expire(1100, (ref) => complete.push(ref));
    expect(complete).toEqual([12]);
    expect(transitions.pack(1100, 10)).toHaveLength(0);
  });

  it("smoothly fades from neutral terrain and back to neutral terrain", () => {
    const capture = new TerritoryTransitions(100);
    capture.change(12, 0, 1, 0);
    expect(capture.pack(0, 10)).toHaveLength(0);
    expectColor(composite(capture.pack(50, 10)), [0.4352, 0.2118, 0.2824]);
    const retreat = new TerritoryTransitions(100);
    retreat.change(12, 1, 0, 0);
    expectColor(
      composite(retreat.pack(50, 10)),
      composite(capture.pack(50, 10)),
    );
    expect(retreat.pack(100, 10)).toHaveLength(0);
  });

  it("continues from the displayed mixture on repeated recaptures", () => {
    const transitions = new TerritoryTransitions(100);
    transitions.change(12, 1, 2, 0);
    const before = composite(transitions.pack(40, 10));
    transitions.change(12, 2, 3, 40);
    expectColor(composite(transitions.pack(40, 10)), before);
    const middle = composite(transitions.pack(90, 10));
    const green = [0.0824, 0.7116, 0.1648];
    expectColor(
      middle,
      before.map((channel, i) => (channel + green[i]) / 2),
    );
    transitions.change(12, 3, 0, 90);
    expectColor(composite(transitions.pack(90, 10)), middle);
    expectColor(
      composite(transitions.pack(140, 10)),
      middle.map((channel, i) => (channel + [0.2, 0.3, 0.4][i]) / 2),
    );
  });

  it("does not restart a colour blend when only tile flags change", () => {
    const transitions = new TerritoryTransitions(100);
    transitions.change(12, 1, 2, 0);
    transitions.change(12, 2, 2, 75);
    transitions.expire(100, () => {});
    expect(transitions.size).toBe(0);
  });

  it("stores and packs changed tiles only, independent of map dimensions", () => {
    const transitions = new TerritoryTransitions(100);
    transitions.change(8000 * 7000 + 123, 1, 2, 0);
    expect(transitions.size).toBe(1);
    const layers = transitions.pack(50, 8000);
    expect(layers).toHaveLength(10);
    expect(Array.from(layers.slice(0, 2))).toEqual([123, 7000]);
    transitions.clear();
    expect(transitions.size).toBe(0);
    expect(transitions.pack(50, 8000)).toHaveLength(0);
  });

  it("can disable transitions without allocating tile state", () => {
    const transitions = new TerritoryTransitions(0);
    transitions.change(12, 1, 2, 0);
    expect(transitions.size).toBe(0);
  });
});
