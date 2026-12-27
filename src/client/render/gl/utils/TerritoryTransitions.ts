/** Sparse, render-only ownership blends. Initial map uploads never enter this cache. */
interface OwnershipBlend {
  from: Map<number, number>;
  to: number;
  startedAt: number;
}

/** Instance layout: tile x/y, owner, owner weight, later owners' total weight. */
export const TERRITORY_TRANSITION_STRIDE = 5;

export class TerritoryTransitions {
  private readonly active = new Map<number, OwnershipBlend>();
  private instances = new Float32Array(1024 * TERRITORY_TRANSITION_STRIDE);

  constructor(private readonly durationMs: number) {}

  get size(): number {
    return this.active.size;
  }

  has(ref: number): boolean {
    return this.active.has(ref);
  }

  clear(): void {
    this.active.clear();
  }

  remove(ref: number): void {
    this.active.delete(ref);
  }

  /** A recapture starts from the current visual mixture, including neutral land. */
  change(ref: number, previousOwner: number, owner: number, now: number): void {
    if (previousOwner === owner || this.durationMs <= 0) return;
    const previous = this.active.get(ref);
    const from = previous
      ? this.weights(previous, now)
      : new Map([[previousOwner, 1]]);
    this.active.set(ref, { from, to: owner, startedAt: now });
  }

  /** Only active changed tiles are visited; callers restore their normal tile fill. */
  expire(now: number, complete: (ref: number) => void): void {
    for (const [ref, blend] of this.active) {
      if (now - blend.startedAt < this.durationMs) continue;
      this.active.delete(ref);
      complete(ref);
    }
  }

  /**
   * Pack weighted layers for a single instanced draw. Neutral contributes terrain
   * rather than a coloured layer. The shader corrects alpha for subsequent layers
   * so the result is the linear colour blend over the untouched terrain beneath.
   */
  pack(now: number, mapWidth: number): Float32Array {
    let offset = 0;
    for (const [ref, blend] of this.active) {
      const progress = this.progress(blend, now);
      let remaining = 0;
      for (const [owner, weight] of blend.from) {
        if (owner !== 0) remaining += weight * (1 - progress);
      }
      if (blend.to !== 0) remaining += progress;
      for (const [owner, fromWeight] of blend.from) {
        const weight =
          fromWeight * (1 - progress) + (owner === blend.to ? progress : 0);
        if (owner === 0 || weight <= Number.EPSILON) continue;
        remaining = Math.max(0, remaining - weight);
        offset = this.append(offset, ref, mapWidth, owner, weight, remaining);
      }
      if (blend.to !== 0 && !blend.from.has(blend.to) && progress > 0) {
        offset = this.append(offset, ref, mapWidth, blend.to, progress, 0);
      }
    }
    return this.instances.subarray(0, offset);
  }

  private append(
    offset: number,
    ref: number,
    mapWidth: number,
    owner: number,
    weight: number,
    later: number,
  ): number {
    if (offset + TERRITORY_TRANSITION_STRIDE > this.instances.length) {
      const grown = new Float32Array(this.instances.length * 2);
      grown.set(this.instances);
      this.instances = grown;
    }
    this.instances[offset++] = ref % mapWidth;
    this.instances[offset++] = Math.floor(ref / mapWidth);
    this.instances[offset++] = owner;
    this.instances[offset++] = weight;
    this.instances[offset++] = later;
    return offset;
  }

  private progress(blend: OwnershipBlend, now: number): number {
    return Math.min(1, Math.max(0, (now - blend.startedAt) / this.durationMs));
  }

  private weights(blend: OwnershipBlend, now: number): Map<number, number> {
    const progress = this.progress(blend, now);
    const owners = new Map<number, number>();
    for (const [owner, weight] of blend.from) {
      const remaining = weight * (1 - progress);
      if (remaining > Number.EPSILON) owners.set(owner, remaining);
    }
    if (progress > 0) {
      owners.set(blend.to, (owners.get(blend.to) ?? 0) + progress);
    }
    return owners;
  }
}
