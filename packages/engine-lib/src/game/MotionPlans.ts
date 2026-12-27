import { TileRef } from "@openfront/engine-api/game/GameMap";

export enum PackedMotionPlanKind {
  GridPathSet = 1,
  TrainRailPathSet = 2,
  ScaledGridPathSet = 3,
}

export interface GridPathPlan {
  kind: "grid";
  unitId: number;
  planId: number;
  startTick: number;
  ticksPerStep: number;
  /** Optional integer percentage and carried hundredths for insect migration. */
  speedPercent?: number;
  speedRemainder?: number;
  /**
   * TileRef path where `path[0]` is the unit tile at `startTick`.
   */
  path: readonly TileRef[] | Uint32Array;
}

export interface TrainRailPathPlan {
  kind: "train";
  engineUnitId: number;
  /**
   * TrainExecution `cars[]` order (tail engine + carriages).
   */
  carUnitIds: readonly number[] | Uint32Array;
  planId: number;
  startTick: number;
  speed: number;
  spacing: number;
  /**
   * Concatenated rail tile path across all segments, without de-duplicating at stations.
   */
  path: readonly TileRef[] | Uint32Array;
}

export type MotionPlanRecord = GridPathPlan | TrainRailPathPlan;

export function packMotionPlans(
  records: readonly MotionPlanRecord[],
): Uint32Array {
  let totalWords = 1;
  for (const record of records) {
    switch (record.kind) {
      case "grid": {
        const pathLen = (record.path.length >>> 0) as number;
        totalWords +=
          2 + 5 + (record.speedPercent === undefined ? 0 : 2) + pathLen;
        break;
      }
      case "train": {
        const carCount = (record.carUnitIds.length >>> 0) as number;
        const pathLen = (record.path.length >>> 0) as number;
        totalWords += 2 + 7 + carCount + pathLen;
        break;
      }
    }
  }

  const out = new Uint32Array(totalWords);
  out[0] = records.length >>> 0;

  let offset = 1;
  for (const record of records) {
    switch (record.kind) {
      case "grid": {
        const path = record.path as ArrayLike<number>;
        const pathLen = path.length >>> 0;
        const scaled = record.speedPercent !== undefined;
        const wordCount = 2 + 5 + (scaled ? 2 : 0) + pathLen;

        out[offset++] = scaled
          ? PackedMotionPlanKind.ScaledGridPathSet
          : PackedMotionPlanKind.GridPathSet;
        out[offset++] = wordCount >>> 0;
        out[offset++] = record.unitId >>> 0;
        out[offset++] = record.planId >>> 0;
        out[offset++] = record.startTick >>> 0;
        out[offset++] = record.ticksPerStep >>> 0;
        out[offset++] = pathLen >>> 0;
        if (scaled) {
          out[offset++] = record.speedPercent! >>> 0;
          out[offset++] = (record.speedRemainder ?? 0) >>> 0;
        }

        for (let i = 0; i < pathLen; i++) {
          out[offset++] = path[i] >>> 0;
        }
        break;
      }
      case "train": {
        const carUnitIds = record.carUnitIds as ArrayLike<number>;
        const carCount = carUnitIds.length >>> 0;

        const path = record.path as ArrayLike<number>;
        const pathLen = path.length >>> 0;

        const wordCount = 2 + 7 + carCount + pathLen;
        out[offset++] = PackedMotionPlanKind.TrainRailPathSet;
        out[offset++] = wordCount >>> 0;
        out[offset++] = record.engineUnitId >>> 0;
        out[offset++] = record.planId >>> 0;
        out[offset++] = record.startTick >>> 0;
        out[offset++] = record.speed >>> 0;
        out[offset++] = record.spacing >>> 0;
        out[offset++] = carCount >>> 0;
        out[offset++] = pathLen >>> 0;

        for (let i = 0; i < carCount; i++) {
          out[offset++] = carUnitIds[i] >>> 0;
        }
        for (let i = 0; i < pathLen; i++) {
          out[offset++] = path[i] >>> 0;
        }
        break;
      }
    }
  }

  if (offset !== out.length) {
    throw new Error(
      `packMotionPlans size mismatch: wrote ${offset}, expected ${out.length}`,
    );
  }
  return out;
}

export function unpackMotionPlans(packed: Uint32Array): MotionPlanRecord[] {
  if (packed.length < 1) {
    return [];
  }

  const recordCount = packed[0] >>> 0;
  const records: MotionPlanRecord[] = [];
  let offset = 1;

  for (let i = 0; i < recordCount && offset + 1 < packed.length; i++) {
    const kind = packed[offset] >>> 0;
    const wordCount = packed[offset + 1] >>> 0;

    if (wordCount < 2 || offset + wordCount > packed.length) {
      break;
    }

    switch (kind) {
      case PackedMotionPlanKind.GridPathSet:
      case PackedMotionPlanKind.ScaledGridPathSet: {
        if (wordCount < 2 + 5) {
          break;
        }
        const unitId = packed[offset + 2] >>> 0;
        const planId = packed[offset + 3] >>> 0;
        const startTick = packed[offset + 4] >>> 0;
        const ticksPerStep = packed[offset + 5] >>> 0;
        const pathLen = packed[offset + 6] >>> 0;

        const scaled = kind === PackedMotionPlanKind.ScaledGridPathSet;
        const expectedWordCount = 2 + 5 + (scaled ? 2 : 0) + pathLen;
        if (expectedWordCount !== wordCount) {
          break;
        }

        const speedPercent = scaled ? packed[offset + 7] >>> 0 : undefined;
        const speedRemainder = scaled ? packed[offset + 8] >>> 0 : undefined;
        if (scaled && (speedPercent === 0 || speedRemainder! >= 100)) break;
        const pathStart = offset + 7 + (scaled ? 2 : 0);
        const pathEnd = pathStart + pathLen;
        const path = packed.slice(pathStart, pathEnd);

        records.push({
          kind: "grid",
          unitId,
          planId,
          startTick,
          ticksPerStep,
          ...(scaled ? { speedPercent, speedRemainder } : {}),
          path,
        });
        break;
      }
      case PackedMotionPlanKind.TrainRailPathSet: {
        if (wordCount < 2 + 7) {
          break;
        }
        const engineUnitId = packed[offset + 2] >>> 0;
        const planId = packed[offset + 3] >>> 0;
        const startTick = packed[offset + 4] >>> 0;
        const speed = packed[offset + 5] >>> 0;
        const spacing = packed[offset + 6] >>> 0;
        const carCount = packed[offset + 7] >>> 0;
        const pathLen = packed[offset + 8] >>> 0;

        const expectedWordCount = 2 + 7 + carCount + pathLen;
        if (expectedWordCount !== wordCount) {
          break;
        }

        const carStart = offset + 9;
        const carEnd = carStart + carCount;
        const pathStart = carEnd;
        const pathEnd = pathStart + pathLen;
        const carUnitIds = packed.slice(carStart, carEnd);
        const path = packed.slice(pathStart, pathEnd);

        records.push({
          kind: "train",
          engineUnitId,
          carUnitIds,
          planId,
          startTick,
          speed,
          spacing,
          path,
        });
        break;
      }
      default:
        // Unknown kind: skip.
        break;
    }

    offset += wordCount;
  }

  return records;
}
