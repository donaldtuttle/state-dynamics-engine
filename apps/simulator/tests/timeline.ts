// Run from the repository root with node --experimental-strip-types apps/simulator/tests/timeline.ts
import { createSession, PERSISTENT_STIMULI, type SessionSnapshot } from "../src/session.ts";
import { Timeline } from "../src/timeline.ts";

function assert(condition: boolean, message: string): void {
  if (!condition) throw new Error(message);
}

function checkRun(seed: string, memory: boolean, summaries: boolean, mixed: boolean): void {
  const config = mixed ? { noiseAmplitude: 0.09, projectionThreshold: 0.53, summaryInterval: 6 } : {};
  const options = { seed, eventHistoryLimit: 3 };
  const source = createSession({ ...options, config: { ...config, mechanisms: { memory, summaries } } });
  const control = createSession({ ...options, config: { ...config, mechanisms: { memory: !memory, summaries } } });
  const timeline = new Timeline(source.snapshot());
  const snapshots = new Map<number, SessionSnapshot>([[0, source.snapshot()]]);
  const expected = [];
  let first: number | undefined;
  timeline.setComparing(true);
  for (let step = 0; step < (mixed ? 510 : 38); step++) {
    if (mixed && step % 7 === 0) {
      const mode = PERSISTENT_STIMULI[step % PERSISTENT_STIMULI.length];
      source.setInputMode(mode);
      control.setInputMode(mode);
    }
    if (mixed && step % 14 === 0) {
      source.queuePulse();
      control.queuePulse();
    }
    const original = source.step();
    const replay = control.step();
    const tick = step + 1;
    const snapshot = source.snapshot();
    if (step % 37 === 0 || tick === 256 || tick === 257) snapshots.set(tick, snapshot);
    timeline.record(snapshot);
    const distance = Math.hypot(...replay.currentState.latent.map((v, i) => v - original.currentState.latent[i]));
    if (distance > 0 && first === undefined) first = step;
    const comparison = {
      distance,
      coherence: replay.frame.coherenceScore,
      update: replay.frame.updateMagnitude,
      projections: control.snapshot().eventHistory.total,
    };
    expected.push(comparison);
    assert(timeline.stimulusAt(tick) === original.stimulus, `Incorrect stimulus at tick ${tick}`);
    assert(JSON.stringify(timeline.comparisonAt(tick)) === JSON.stringify(comparison), `Live comparison at tick ${tick}`);
  }

  const before = JSON.stringify(source.exportData());
  for (const [tick, snapshot] of [...snapshots].reverse()) {
    const reviewed = timeline.at(tick);
    for (const key of Object.keys(snapshot) as (keyof SessionSnapshot)[]) {
      assert(JSON.stringify(reviewed[key]) === JSON.stringify(snapshot[key]), `Historical ${key} at tick ${tick}`);
    }
  }
  if (!mixed) assert(first === 13, "Default divergence is step 13, tick 14");
  if (!summaries) assert(first === undefined, "Recall has no effect without summaries");
  assert(timeline.firstDifference === first, "First divergence must match the independent run");
  timeline.setComparing(false);
  assert(timeline.firstDifference === undefined && !timeline.comparisonAt(1), "Clear comparison");
  timeline.setComparing(true);
  expected.forEach((comparison, index) => {
    const tick = index + 1;
    assert(JSON.stringify(timeline.comparisonAt(tick)) === JSON.stringify(comparison), `Replay at tick ${tick}`);
  });
  assert(JSON.stringify(source.exportData()) === before, "History and comparison must preserve the original export");
  console.log(`ok - ${seed}, memory ${memory}, summaries ${summaries}, ${expected.length} ticks`);
}

checkRun("0x51e1d", true, true, false);
checkRun("mixed-recall-on", true, true, true);
checkRun("mixed-recall-off", false, true, true);
checkRun("mixed-no-summaries", true, false, true);
