import { EVOLUTION_IDS, EvolutionId } from "@openfront/engine-api/game/Colony";
import { zPlayerRef } from "@openfront/engine-lib/snapshot/SnapshotType";
import { z } from "zod";
import { Execution, Game, Player } from "../game/Game";
import { execSnapshotType } from "../snapshot/ExecutionSnapshot";
import {
  ExecRecord,
  SnapshotReader,
  SnapshotWriter,
} from "../snapshot/SnapshotContext";

/** Research follows the same deterministic turn queue as attacks and builds. */
export class ResearchEvolutionExecution implements Execution {
  constructor(
    private player: Player,
    private evolution: EvolutionId,
  ) {}

  init(_game: Game, _ticks: number): void {
    this.player.researchEvolution(this.evolution);
  }

  tick(_ticks: number): void {}
  isActive(): boolean {
    return false;
  }
  activeDuringSpawnPhase(): boolean {
    return false;
  }

  snapshot(writer: SnapshotWriter): ExecRecord {
    return ResearchEvolutionExecutionSnapshot.write({
      player: writer.player(this.player),
      evolution: this.evolution,
    });
  }

  restoreSnapshot(state: ResearchEvolutionState, reader: SnapshotReader): void {
    this.player = reader.player(state.player);
    this.evolution = state.evolution;
  }
}

const ResearchEvolutionStateSchema = z.object({
  player: zPlayerRef(),
  evolution: z.enum(EVOLUTION_IDS),
});
type ResearchEvolutionState = z.infer<typeof ResearchEvolutionStateSchema>;

export const ResearchEvolutionExecutionSnapshot = execSnapshotType({
  name: "ResearchEvolution",
  version: 1,
  schema: ResearchEvolutionStateSchema,
  cls: () => ResearchEvolutionExecution,
});
