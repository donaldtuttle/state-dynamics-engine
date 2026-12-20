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

  const controls = ['selfavg', 'echo', 'random', 'least', 'const', 'negate'];
  const magnitude = v => Math.sqrt(v.reduce((s, x) => s + x * x, 0));
  const scaled = (v, k) => v.map(x => x * k);
  const errorOf = (prediction, raw) => magnitude(prediction.map((x,j) => x - raw[j]));

  // Read only the reference arm's injected vector. Retrieval depends on the
  // entering state and prior summaries, never on the current observation.
  function reference(api, state, context) {
    const rec = api.recall(state, context);
    if (!rec) return { vector: null, norm: 0 };
    const vector = scaled(rec.latent, 0.25 * rec.similarity);
    return { vector, norm: magnitude(vector) };
  }

  function controlLookup(key, api, seed, audit) {
    // The two extra RNGs have no access to the observer's random stream.
    const draw = api.mulberry32((seed ^ 0x5eed5eed) >>> 0);
    const fixed = api.mulberry32((seed ^ 0x00c0ffee) >>> 0);
    const direction = Array.from({length:12}, () => 2 * fixed() - 1);
    const unit = scaled(direction, 1 / magnitude(direction));
    let target;
    function retrieve(state, ctx) {
      const mesh = ctx.mesh ?? ctx.memorySummaries;
      const t = ctx.step;
      const fail = () => { throw Error('Unusable control direction at step ' + t + '.'); };
      if (!target || !Number.isFinite(target.norm)) fail();
      // When the reference has no recalled input, every injection is zero.
      if (!target.norm) { audit.matched++; return undefined; }
      let v;
      switch (key) {
        case 'selfavg': v = ctx.selfModel ?? ctx.smoothedState; break;
        case 'echo': v = state.latent; break;
        case 'random': v = mesh[Math.floor(draw() * mesh.length)]?.latent; break;
        case 'least': {
          let min = Infinity;
          for (const node of mesh) {
            const score = api.alignment(state.latent, node.latent);
            if (score < min) { min = score; v = node.latent; }
          }
          break;
        }
        case 'const': v = unit; break;
        case 'negate': v = scaled(target.vector, -1); break;
        default: fail();
      }
      const n = v && magnitude(v);
      if (!n || !Number.isFinite(n)) fail();
      const matched = scaled(v, target.norm / n);
      const residual = Math.abs(magnitude(matched) - target.norm);
      if (!(residual <= 16 * Number.EPSILON * target.norm)) fail();
      audit.maxNormError = Math.max(audit.maxNormError, residual);
      audit.matched++;
      // Native input formation multiplies by 0.25 * similarity. Power-of-two
      // scaling preserves the matched vector through this last multiplication.
      return { latent: scaled(matched, 4), similarity: 1 };
    }
    const controlled = api.controlled(retrieve);
    return (state, context, ref) => {
      target = ref;
      if (key !== 'random' && key !== 'least') {
        // No stored summary is read or written by the store-free arms.
        (context.mesh ?? context.memorySummaries).length = 0;
        if (context.config.mechanisms) context.config.mechanisms.summaries = false;
        else context.config.ablations.summarize = false;
      }
      return controlled(state, context);
    };
  }

  function arm(p, seed, control, audit) {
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

    const alternate = control && controlLookup(control, api, seed, audit);
    function tick(i, intervention, mode, ref) {
      if (intervention === 'recall') flags.memory = false;
      if (intervention === 'writes') flags[modern ? 'summaries' : 'summarize'] = false;
      const input = p.schedule[i];
      if (observer) context.extra = input.slice();
      else context.config.stimulus = intervention === 'input' && input !== 'pulse' ? mode : input;
      // Identity forecast made from the previous state, before the engine
      // sees this observation. Native input generation uses an independent
      // copy of its per-step RNG, without observer-dependent noise.
      const raw = observer ? input : api.stimulusVec(context.config.stimulus, i, context.config.D,
        api.mulberry32((context.seed ^ (i * 2654435761)) >>> 0));
      const prediction = errorOf(state.latent, raw);
      const result = ref ? alternate(state, context, ref) : step(state, context);
      state = modern ? result.nextState : result.psi_next;
      const f = result.frame;
      const metrics = {
        coherence: modern ? f.coherenceScore : f.rho,
        confidence: modern ? f.smoothingConfidence : f.reflexConf,
        update: modern ? f.updateMagnitude : f.gammaMag,
        drift: f.drift, entropy: f.entropy, events: result.events.length, distance: 0, prediction,
      };
      if (!Object.values(metrics).every(Number.isFinite) || !state.latent.every(Number.isFinite)) {
        throw Error('Non-finite output at step ' + i + '.');
      }
      return { metrics, latent: state.latent, basin: state.basinId };
    }
    return { tick, hash: () => hash(state), reference: () => reference(api, state, context) };
  }

  function totals() {
    return { coherence: 0, confidence: 0, update: 0, drift: 0, entropy: 0, events: 0, distance: 0, prediction: 0 };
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
    const benchmark = change === 'recall' && (p.config.ablations ?? p.config.mechanisms).memory;
    const audit = { matched: 0, active: 0, maxNormError: 0 };
    const extra = benchmark ? controls.map(key => ({
      key, observer: arm(p, seed, key, audit),
      coherence: 0, prediction: 0, deltaCoherence: 0, deltaPrediction: 0,
    })) : [];

    for (let i = 0; i < p.steps; i++) {
      const ref = benchmark && i > k ? base.reference() : null;
      if (ref?.norm) audit.active++;
      const x = base.tick(i), y = alt.tick(i, i > k ? change : null, mode);
      if (verified && base.hash() !== p.hashes[i + 1]) throw Error(hashError(i));
      if (i <= k && (base.hash() !== alt.hash() || x.basin !== y.basin ||
          x.latent.some((v, j) => v !== y.latent[j]) ||
          keys.some(key => x.metrics[key] !== y.metrics[key]))) {
        throw Error('Shared history differs at step ' + i + '.');
      }
      for (const row of extra) {
        const z = row.observer.tick(i, null, null, ref);
        if (i <= k && (row.observer.hash() !== base.hash() ||
            z.latent.some((v,j) => v !== x.latent[j]) || keys.some(q => z.metrics[q] !== x.metrics[q]))) {
          throw Error('Shared history differs at step ' + i + '.');
        }
        if (i >= a && i <= b) {
          row.coherence += z.metrics.coherence;
          row.prediction += z.metrics.prediction;
          row.deltaCoherence += z.metrics.coherence - x.metrics.coherence;
          row.deltaPrediction += z.metrics.prediction - x.metrics.prediction;
        }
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
      if ((i + 1) % (benchmark ? 16 : 128) === 0) yield;
    }
    const baselineEvents = baseline.events, interventionEvents = intervention.events;
    const n = b - a + 1;
    for (const key of keys) {
      baseline[key] /= n;
      intervention[key] /= n;
      delta[key] /= n;
    }
    let contrasts = null;
    if (benchmark) {
      if (audit.matched !== controls.length * (p.steps - k - 1)) throw Error('Missing control injection.');
      contrasts = {
        recall: {coherence:baseline.coherence, prediction:baseline.prediction,
          deltaCoherence:0, deltaPrediction:0, hash:base.hash()},
        off: {coherence:intervention.coherence, prediction:intervention.prediction,
          deltaCoherence:delta.coherence, deltaPrediction:delta.prediction, hash:alt.hash()},
      };
      for (const row of extra) contrasts[row.key] = {
        coherence:row.coherence/n, prediction:row.prediction/n, hash:row.observer.hash(),
        deltaCoherence:row.deltaCoherence/n, deltaPrediction:row.deltaPrediction/n,
      };
    }
    return {
      controls: contrasts, controlAudit: benchmark ? audit : null,
      seed, baseline, intervention, delta, baselineEvents, interventionEvents,
      baselineHash: base.hash(), interventionHash: alt.hash(), verified,
    };
  }

  return { prepare, pair, controls, normalizeSeed: s => v1.seedToInt(s) };
}
