import { createSession, type PersistentStimulus, type SessionSnapshot, type SessionStep, type SimulationSession } from "./session.ts";

type Point = Omit<SessionSnapshot, "recentFrames" | "stateHistory"> & {
  frameWindow: number;
  stateWindow: number;
};

type Comparison = {
  coherence: number;
  update: number;
  projections: number;
  distance: number;
};

/** A read-only view of committed ticks. Retain one copy of each sample instead
 * of duplicating overlapping windows of diagnostics for every slider position. */
export class Timeline {
  private points: Point[] = [];
  private frames: SessionSnapshot["recentFrames"] = [];
  private samples: SessionSnapshot["stateHistory"] = [];
  private alternate?: SimulationSession;
  private mode?: PersistentStimulus;
  private comparisons: Comparison[] = [];
  firstDifference?: number;

  constructor(initial: SessionSnapshot) {
    this.record(initial);
  }

  record(snapshot: SessionSnapshot): void {
    const { recentFrames, stateHistory, ...rest } = snapshot;
    const point: Point = { ...rest, playing: false, frameWindow: recentFrames.length, stateWindow: stateHistory.length };
    const previous = this.points.at(-1);
    if (previous) {
      if (point.eventHistory.total === previous.eventHistory.total) point.eventHistory = previous.eventHistory;
      if (point.memorySummaries.at(-1)?.id === previous.memorySummaries.at(-1)?.id) {
        point.memorySummaries = previous.memorySummaries;
      }
    }
    if (snapshot.latestFrame) this.frames.push(snapshot.latestFrame);
    const sample = stateHistory.at(-1);
    if (sample) this.samples.push(sample);
    this.points.push(point);
    if (this.alternate) this.compare(point);
  }

  at(tick: number): SessionSnapshot {
    const { frameWindow, stateWindow, ...snapshot } = this.points[tick];
    return {
      ...snapshot,
      recentFrames: this.frames.slice(tick - frameWindow, tick),
      stateHistory: this.samples.slice(tick - stateWindow, tick),
    };
  }

  stimulusAt(tick: number): SessionStep["stimulus"] | undefined {
    if (!tick) return undefined;
    const point = this.points[tick];
    return point.pulseCount > this.points[tick - 1].pulseCount ? "pulse" : point.persistentStimulus;
  }

  get comparing(): boolean {
    return Boolean(this.alternate);
  }

  setComparing(enabled: boolean): void {
    this.alternate = undefined;
    this.comparisons = [];
    this.firstDifference = undefined;
    if (!enabled) return;
    const { runId, stateId, config, seedInput, maxTicks, eventHistory, persistentStimulus } = this.points[0];
    this.mode = persistentStimulus;
    this.alternate = createSession({
      runId, stateId, seed: seedInput, maxTicks, eventHistoryLimit: eventHistory.limit,
      config: { ...config, mechanisms: { ...config.mechanisms, memory: !config.mechanisms.memory } },
    });
    for (const point of this.points) this.compare(point);
  }

  comparisonAt(tick: number): Comparison | undefined {
    return this.comparisons[tick];
  }

  private compare(point: Point): void {
    const alternate = this.alternate;
    if (!alternate || !point.latestFrame) return;
    // Apply the actual mode even on a pulse tick, preserving subsequent inputs.
    if (point.persistentStimulus !== this.mode) {
      this.mode = point.persistentStimulus;
      alternate.setInputMode(this.mode);
    }
    if (this.stimulusAt(point.frameCount) === "pulse") alternate.queuePulse();
    const { currentState, frame, events } = alternate.step();
    const distance = Math.hypot(...currentState.latent.map((v, i) => v - point.currentState.latent[i]));
    if (this.firstDifference === undefined && distance > 0) this.firstDifference = frame.step;
    this.comparisons[point.frameCount] = {
      distance,
      coherence: frame.coherenceScore,
      update: frame.updateMagnitude,
      projections: (this.comparisons[point.frameCount - 1]?.projections ?? 0) + events.length,
    };
  }
}
