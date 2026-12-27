import { UnitType } from "@openfront/engine-api/game/GameTypes";
import { zRef } from "@openfront/engine-lib/snapshot/SnapshotType";
import { z } from "zod";
import { chamberFoodBonusPercent } from "../game/FoodEconomy";
import { Execution, Game, Unit } from "../game/Game";
import { execSnapshotType } from "../snapshot/ExecutionSnapshot";
import type {
  ExecRecord,
  SnapshotReader,
  SnapshotWriter,
} from "../snapshot/SnapshotContext";
import { TrainStationExecution } from "./TrainStationExecution";

export class FactoryExecution implements Execution {
  private active: boolean = true;
  private game: Game;
  private stationCreated = false;

  constructor(private factory: Unit) {}

  init(mg: Game, ticks: number): void {
    this.game = mg;
  }

  tick(ticks: number): void {
    if (!this.stationCreated) {
      this.createStation();
      this.stationCreated = true;
    }
    if (!this.factory.isActive()) {
      this.active = false;
      return;
    }
    // Original routes and carrier spawning handle delivery income separately.
    // A global one-second cadence needs no additional snapshot or RNG state.
    if (ticks % 10 === 0 && !this.factory.isUnderConstruction()) {
      const owner = this.factory.owner();
      if (owner.isAlive() && this.game.owner(this.factory.tile()) === owner) {
        const baseGold = this.game
          .config()
          .factoryGoldPerSecond(this.factory.level(), owner);
        const bonus = chamberFoodBonusPercent(this.game, this.factory);
        const gold = baseGold + (baseGold * BigInt(bonus)) / 100n;
        if (gold > 0n) {
          owner.addGold(gold);
          this.game.stats().goldWork(owner, gold);
        }
      }
    }
  }

  isActive(): boolean {
    return this.active;
  }

  activeDuringSpawnPhase(): boolean {
    return false;
  }

  private createStation(): void {
    const structures = this.game.nearbyUnits(
      this.factory.tile()!,
      this.game.config().trainStationMaxRange(),
      [UnitType.City, UnitType.Port, UnitType.Factory],
    );

    this.game.addExecution(new TrainStationExecution(this.factory, true));
    for (const { unit } of structures) {
      if (!unit.hasTrainStation()) {
        this.game.addExecution(new TrainStationExecution(unit));
      }
    }
  }

  snapshot(w: SnapshotWriter): ExecRecord {
    return FactoryExecutionSnapshot.write({
      active: this.active,
      initialized: this.game !== undefined,
      stationCreated: this.stationCreated,
      factory: w.unit(this.factory),
    });
  }

  restoreSnapshot(s: FactoryState, r: SnapshotReader): void {
    this.active = s.active;
    if (s.initialized) this.game = r.game;
    this.stationCreated = s.stationCreated;
    this.factory = r.unit(s.factory);
  }
}

const FactoryStateSchema = z.object({
  active: z.boolean(),
  initialized: z.boolean(),
  stationCreated: z.boolean(),
  factory: zRef(),
});
type FactoryState = z.infer<typeof FactoryStateSchema>;

export const FactoryExecutionSnapshot = execSnapshotType({
  name: "Factory",
  version: 1,
  schema: FactoryStateSchema,
  cls: () => FactoryExecution,
});
