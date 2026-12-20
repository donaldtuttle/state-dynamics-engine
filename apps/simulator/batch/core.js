// Paired observer runs. Only the three pinned engines perform transitions.
// The build injects the same scoped source in the page and its local worker.
function createCore() {
  'use strict';
  /*__ENGINES__*/

  const modes = ['quiet', 'align', 'disrupt', 'periodic', 'basin'];
  const inRange = (n, lo, hi) => Number.isInteger(n) && n >= lo && n <= hi;
  const hashError = i => 'Recorded baseline hash mismatch at ' +
    (i < 0 ? 'the initial state (step -1).' : 'step ' + i + '.');

  function prepareMeter(input, runIndex) {
    let session;
    try {
      session = meter.readMeter(input === null ? meter.syntheticMeter() : input);
    } catch (e) {
      // JSON parser errors may quote the text of an embedded Meter row.
      const bad = /^(?:Missing recorded row|Inconsistent Meter trace) at step (\d+)/.exec(e.message);
      throw Error(bad ? 'Invalid Meter trace at step ' + bad[1] + '.' :
        'Expected a native v1 or v2 session, a Meter recording or a lossless Meter trace.');
    }
    const { runs, seed } = session;
    if (runIndex === undefined) runIndex = runs.findIndex(r => r.rows.length);
    if (!inRange(runIndex, 0, runs.length - 1) || !runs[runIndex].rows.length) {
      throw Error('Select a nonempty Meter run.');
    }
    const rows = runs[runIndex].rows;
    try {
      // Verify probabilities, token encoding, fixed input, every frame and
      // every latent vector using the original observer before dropping text.
      meter.replay(rows);
    } catch (e) {
      const bad = /^(Invalid token data|Inconsistent probabilities|Replay mismatch) at step (\d+)/.exec(e.message);
      throw Error(bad ? bad[1] + ' at step ' + bad[2] + '.' : 'Invalid Meter recording.');
    }
    return {
      kind: 'meter', steps: rows.length, seed, config: meter.initCtx('local', seed).config,
      runIndex, runCount: runs.length, runId: 'local', stateId: 'token',
      schedule: rows.map(r => r.stimulus.slice()), hashes: null,
      sourceHashError: null, sourceHashErrorStep: null,
    };
  }

  function verifySession(data, kind) {
    if (kind === 'v1') {
      v1.restoreSession(data);
    } else if (v2.replay(data).classification !== 'EXACT REPLAY') {
      throw Error('Read-only v2 sessions are ineligible for batch runs.');
    }
  }

  function checkSource(data, kind) {
    try {
      verifySession(data, kind);
      return null;
    } catch {
      // Diagnose hash-only damage without accepting it as a valid baseline.
      // The original chain stays untouched. A second verification must pass
      // with *only* the diagnostic chain and snapshot hash set by a fresh run.
      const legacy = kind === 'v1';
      const key = legacy ? 'psiHash' : 'stateHash';
      const { runId, psiId, stateId, seedInput, config, stimulusSchedule, frameCount, hashes } = data;
      if (!inRange(frameCount, 0, 16384) || !Array.isArray(hashes) || hashes.length !== frameCount + 1 ||
          !Array.isArray(stimulusSchedule) || stimulusSchedule.length !== frameCount ||
          !stimulusSchedule.every(x => x === 'pulse' || modes.includes(x))) {
        throw Error('Invalid native session timeline.');
      }
      const session = (legacy ? v1 : v2).createSession({
        runId, psiId, stateId, seed: seedInput, config, maxTicks: data.maxTicks,
      });
      const expected = [session.snapshot()[key]];
      let mode = config.stimulus;
      for (const input of stimulusSchedule) {
        if (input === 'pulse') session.queuePulse();
        else if (input !== mode) {
          if (legacy) session.setFluxMode(input);
          else session.setInputMode(input);
          mode = input;
        }
        expected.push(session.step()[key]);
      }
      const mismatch = expected.findIndex((h, i) => h !== hashes[i]);
      const final = expected.at(-1);
      if (mismatch < 0 && final === data[key]) throw Error('Native session replay failed.');
      verifySession({ ...data, hashes: expected, [key]: final }, kind);
      return mismatch < 0 ? frameCount - 1 : mismatch - 1;
    }
  }

  function prepare(input, length, runIndex) {
    const kind = input?.schemaVersion === 'qoft-simulator-session/v1' ? 'v1' :
      input?.schemaVersion === 'state-dynamics-session/v2' ? 'v2' : null;
    if (!kind) return prepareMeter(input, runIndex);
    let sourceHashErrorStep;
    try {
      sourceHashErrorStep = checkSource(input, kind);
    } catch {
      throw Error('Exact native ' + kind + ' replay required. Check the session and originating browser.');
    }
    const recorded = input.frameCount > 0;
    if (!recorded && !inRange(length, 1, input.maxTicks)) {
      throw Error('An unstarted session needs a positive run length within its tick limit.');
    }
    const steps = recorded ? input.frameCount : length;
    const schedule = recorded ? input.stimulusSchedule.slice() : Array(steps).fill(input.persistentStimulus);
    if (!recorded && input.pulsePending) schedule[0] = 'pulse';
    const flags = kind === 'v1' ? 'ablations' : 'mechanisms';
    const config = { ...input.config, [flags]: { ...input.config[flags] } };
    return {
      kind, steps, seed: input.seed, config, schedule, runId: input.runId,
      stateId: kind === 'v1' ? input.psiId : input.stateId,
      hashes: recorded ? input.hashes.map(h => typeof h === 'string' && /^[0-9a-f]{8}$/.test(h) ? h : null) : null,
      sourceHashErrorStep, sourceHashError: sourceHashErrorStep === null ? null : hashError(sourceHashErrorStep),
    };
  }

  function arm(p, seed) {
    const modern = p.kind === 'v2';
    const observer = p.kind === 'meter';
    const api = modern ? v2 : observer ? meter : v1;
    const context = (modern ? api.createContext : api.initCtx)(p.runId, seed, p.config);
    let state = (modern ? api.createInitialState : api.initPsi)(p.stateId, context.seed, context.config.D);
    if (modern) api.initializeSmoothedState(state, context);
    else api.warmStartSelfModel(state, context);
    const flags = modern ? context.config.mechanisms : context.config.ablations;
    const step = modern ? api.stepSimulation : api.xiStep;
    const hash = modern ? api.hashState : api.hashPsi;

    function tick(i, intervention, mode) {
      if (intervention === 'recall') flags.memory = false;
      if (intervention === 'writes') flags[modern ? 'summaries' : 'summarize'] = false;
      const input = p.schedule[i];
      if (observer) context.extra = input.slice();
      else context.config.stimulus = intervention === 'input' && input !== 'pulse' ? mode : input;
      const result = step(state, context);
      state = modern ? result.nextState : result.psi_next;
      const f = result.frame;
      const metrics = {
        coherence: modern ? f.coherenceScore : f.rho,
        confidence: modern ? f.smoothingConfidence : f.reflexConf,
        update: modern ? f.updateMagnitude : f.gammaMag,
        drift: f.drift, entropy: f.entropy, events: result.events.length, distance: 0,
      };
      if (!Object.values(metrics).every(Number.isFinite) || !state.latent.every(Number.isFinite)) {
        throw Error('Non-finite output at step ' + i + '.');
      }
      return { metrics, latent: state.latent, basin: state.basinId };
    }
    return { tick, hash: () => hash(state) };
  }

  function totals() {
    return { coherence: 0, confidence: 0, update: 0, drift: 0, entropy: 0, events: 0, distance: 0 };
  }

  function* pair(p, seed, plan) {
    const { k, a, b, intervention: change, mode } = plan;
    if (!inRange(seed, 0, 0xffffffff)) throw Error('Use an unsigned 32-bit seed.');
    if (!inRange(k, -1, p.steps - 2) || !inRange(a, 0, p.steps - 1) || !inRange(b, a, p.steps - 1)) {
      throw Error('Invalid intervention step or measurement window.');
    }
    if (!['recall', 'writes', 'input'].includes(change)) throw Error('Unknown intervention.');
    if (change === 'input' && p.kind === 'meter') throw Error('Meter token inputs must remain fixed.');
    if (change === 'input' && !modes.includes(mode)) throw Error('Choose a persistent input mode.');
    if (seed === p.seed && p.sourceHashError) throw Error(p.sourceHashError);
    const verified = seed === p.seed && p.hashes !== null;
    const base = arm(p, seed), alt = arm(p, seed);
    if (base.hash() !== alt.hash()) throw Error('Initial states differ.');
    if (verified && base.hash() !== p.hashes[0]) throw Error(hashError(-1));
    const baseline = totals(), intervention = totals(), delta = totals();
    const keys = Object.keys(delta);

    for (let i = 0; i < p.steps; i++) {
      const x = base.tick(i), y = alt.tick(i, i > k ? change : null, mode);
      if (verified && base.hash() !== p.hashes[i + 1]) throw Error(hashError(i));
      if (i <= k && (base.hash() !== alt.hash() || x.basin !== y.basin ||
          x.latent.some((v, j) => v !== y.latent[j]) ||
          keys.some(key => x.metrics[key] !== y.metrics[key]))) {
        throw Error('Shared history differs at step ' + i + '.');
      }
      if (i >= a && i <= b) {
        let squared = 0;
        for (let j = 0; j < x.latent.length; j++) {
          const d = y.latent[j] - x.latent[j];
          squared += d * d;
        }
        y.metrics.distance = Math.sqrt(squared);
        for (const key of keys) {
          baseline[key] += x.metrics[key];
          intervention[key] += y.metrics[key];
          delta[key] += y.metrics[key] - x.metrics[key];
        }
      }
      if ((i + 1) % 128 === 0) yield;
    }
    const baselineEvents = baseline.events, interventionEvents = intervention.events;
    const n = b - a + 1;
    for (const key of keys) {
      baseline[key] /= n;
      intervention[key] /= n;
      delta[key] /= n;
    }
    return {
      seed, baseline, intervention, delta, baselineEvents, interventionEvents,
      baselineHash: base.hash(), interventionHash: alt.hash(), verified,
    };
  }

  return { prepare, pair, normalizeSeed: s => v1.seedToInt(s) };
}
