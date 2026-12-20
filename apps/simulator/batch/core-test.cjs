'use strict';
// node core-test.cjs path/to/recall.html path/to/v2/engine.js path/to/checks
// Generate inputs in memory from pinned code only. Never read user recordings.
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const { Script } = require('node:vm');
const assert = require('node:assert/strict');
const { test } = require('node:test');
const sources = require('./sources.cjs');
const [recallPath, v2Path, checks] = process.argv.slice(2);
const read = file => readFileSync(file, 'utf8');
const golden = JSON.parse(read(resolve(checks, 'golden.json')));
const anchor = JSON.parse(read(resolve(checks, 'meter.json')));
const recall = read(recallPath), current = read(v2Path);
const body = sources(recall, current);
const src = read(resolve(__dirname, 'core.js')).replace('/*__ENGINES__*/', () => body);
const load = js => new Script('(() => {\n' + js + '\n})()').runInThisContext();
const { prepare, pair, normalizeSeed } = load(src + '\nreturn createCore();');
const { v1, v2, meter } = load(body + '\nreturn {v1,v2,meter};');
const disk = x => JSON.parse(JSON.stringify(x));
const normal = { intervention: 'recall', k: 11, a: 12, b: 63 };

function run(p, seed = p.seed, plan = normal) {
  const it = pair(p, seed, plan);
  let next = it.next(), yields = 0;
  while (!next.done) {
    yields++;
    next = it.next();
  }
  assert.equal(yields, Math.floor(p.steps / (next.value.controls ? 16 : 128)));
  return next.value;
}

test("native seed normalization preserves string and numeric semantics", () => {
  assert.equal(normalizeSeed("0x51e1d"), 50505052);
  assert.equal(normalizeSeed("0X51e1d"), 50505052);
  assert.equal(normalizeSeed(0), 0);
  assert.equal(normalizeSeed("0"), 48);
});

test('source pins and standalone ASCII wrapper', () => {
  assert.throws(() => sources(recall + ' ', current), /Pinned source mismatch/);
  assert.throws(() => sources(recall, current + ' '), /Pinned source mismatch/);
  assert.doesNotMatch(src, /[^\x00-\x7f]|<\/script|\b(?:document|fetch|XMLHttpRequest|localStorage)\b/i);
});

for (const [kind, api] of Object.entries({ v1, v2 })) {
  const g = golden[kind];
  const create = extra => api.createSession({ seed: g.seed, config: { stimulus: g.stimulus }, ...extra });
  const session = create();
  session.stepMany(g.frames);
  const data = disk(session.exportData());
  const hash = kind === 'v1' ? 'psiHash' : 'stateHash';
  const flags = kind === 'v1' ? 'ablations' : 'mechanisms';
  const writes = kind === 'v1' ? 'summarize' : 'summaries';

  test(kind + ' entire recorded chain, independent intervention and event counts', () => {
    assert.deepEqual(data.hashes, g.hashes);
    const p = structuredClone(prepare(data));
    assert.equal(p.kind, kind);
    assert.equal(p.seed, 50505052);
    assert.deepEqual(p.hashes, g.hashes);
    assert.equal(p.sourceHashError, null);
    assert.deepEqual(p.config, data.config);
    const plan = { ...normal, k: -1, a: 0, b: p.steps - 1 };
    for (const intervention of ['recall', 'writes']) {
      const r = run(p, p.seed, { ...plan, intervention });
      const altered = create({ config: { ...p.config, [flags]: {
        ...p.config[flags], [intervention === 'recall' ? 'memory' : writes]: false,
      } } });
      altered.stepMany(p.steps);
      const x = altered.exportData();
      assert.equal(r.baselineHash, g.hashes.at(-1));
      if (intervention === 'recall') {
        assert.equal(r.controlAudit.matched, p.steps * 6);
        assert.ok(r.controlAudit.active > 0 && r.controlAudit.active < p.steps);
        assert.ok(r.controlAudit.maxNormError <= 1e-14);
        assert.equal(r.controls.recall.hash, r.baselineHash);
        assert.equal(r.controls.off.hash, r.interventionHash);
      } else assert.equal(r.controls, null);
      assert.equal(r.interventionHash, x[hash]);
      assert.equal(r.verified, true);
      assert.equal(r.baselineEvents, data.eventHistory.total);
      assert.equal(r.interventionEvents, x.eventHistory.total);
      assert.equal(r.baseline.events, r.baselineEvents / p.steps);
      assert.equal(r.intervention.events, r.interventionEvents / p.steps);
      assert.equal(r.baseline.distance, 0);
      assert.ok(r.delta.distance > 0);
      assert.equal(r.delta.distance, r.intervention.distance);
      for (const key in r.delta) {
        assert.ok(Math.abs(r.intervention[key] - r.baseline[key] - r.delta[key]) < 1e-13);
      }
    }
    const other = create({ seed: 0 });
    other.stepMany(g.frames);
    const changed = run(p, 0);
    assert.equal(changed.baselineHash, other.exportData()[hash]);
    assert.equal(changed.verified, false);
    assert.deepEqual(data, disk(session.exportData()));
  });

  test(kind + ' preserves pulses, shared history and pending control of an unstarted session', () => {
    function mixed(change) {
      const s = create();
      s.stepMany(25);
      if (kind === 'v1') s.setFluxMode(change ? 'basin' : 'align');
      else s.setInputMode(change ? 'basin' : 'align');
      s.queuePulse();
      s.stepMany(29);
      s.queuePulse();
      s.stepMany(216);
      return disk(s.exportData());
    }
    const p = prepare(mixed(false));
    const plan = { intervention: 'input', mode: 'basin', k: 24, a: 0, b: 25 };
    const fork = run(p, p.seed, plan);
    assert.equal(fork.interventionHash, mixed(true)[hash]);
    assert.ok(Object.values(fork.delta).every(x => x === 0));
    assert.ok(run(p, p.seed, { ...plan, a: 26, b: 26 }).delta.distance > 0);

    const s = create();
    s.queuePulse();
    assert.throws(() => prepare(s.exportData()), /length/);
    const fresh = prepare(s.exportData(), 100);
    assert.equal(fresh.schedule[0], 'pulse');
    s.stepMany(100);
    const simulated = run(fresh);
    assert.equal(simulated.verified, false);
    assert.equal(simulated.baselineHash, s.exportData()[hash]);
  });

  test(kind + ' skips only the seed with a broken hash and rejects other damage', () => {
    for (const i of [-1, 0, 33, g.frames - 1, g.frames]) {
      const broken = disk(data);
      if (i === g.frames) broken[hash] = 'ffffffff';
      else broken.hashes[i + 1] = 'ffffffff';
      const p = prepare(broken);
      const step = Math.min(i, g.frames - 1);
      assert.equal(p.sourceHashErrorStep, step);
      assert.throws(() => run(p), new RegExp('step ' + step + '\\b'));
      assert.equal(run(p, 11).verified, false);
      broken.frames[25].entropy = 0;
      assert.throws(() => prepare(broken), /replay/);
    }
    for (const change of [
      s => { s.frames[25].entropy += 1e-15; },
      s => { s.provenance.engineGitBlob = 'invalid'; },
      s => { s.stimulusSchedule.pop(); },
      s => { s.config.D = 13; },
    ]) {
      const bad = disk(data);
      change(bad);
      assert.throws(() => prepare(bad), /replay/);
    }
    const bad = prepare(data);
    bad.hashes[18] = 'ffffffff';
    assert.throws(() => run(bad), /step 17/);
  });
}

test('fixed-token Meter anchor across all 256 independent observer seeds', () => {
  const p = structuredClone(prepare(null));
  assert.equal(p.kind, 'meter');
  assert.equal(p.steps, 160);
  const [a,b] = anchor.window;
  const plan = { intervention: 'recall', k: anchor.recallOffAfterStep, a, b };
  const deltas = [], rows = [];
  for (let seed = anchor.observerSeeds[0]; seed <= anchor.observerSeeds[1]; seed++) {
    const r = run(p, seed, plan);
    assert.equal(r.verified, false);
    rows.push(r);
    deltas.push(r.delta.coherence);
  }
  checkBenchmark(rows, [-0.045181973, -0.000017477, -0.000100109, 0.000010162, -0.000009734, -0.047177192, -0.093359172],
    {off:-0.014873764, const:-0.015366849});
  assert.equal(deltas.length, anchor.nSeeds);
  assert.equal(deltas.filter(d => d < 0).length, anchor.negative);
  assert.equal((deltas.reduce((a,b) => a + b) / deltas.length).toFixed(6), anchor.meanDelta6);
});

test('Meter multi-run selection, private text removal and lossless trace validation', () => {
  const d = meter.syntheticMeter();
  const { runs, ...session } = d, { rows, ...runMeta } = runs[0];
  const trace = {
    schema: 'blackbox.trace.v1', params: { meter: { session, run: runMeta } },
    ticks: rows.map((r,t) => ({
      t, latent: r.latent, rho: r.frame.rho, stable: r.frame.stable,
      detail: { token: r.token, logp: r.logp, P_Conf: r.frame.reflexConf, recordedRow: JSON.stringify(r) },
    })),
  };
  const p = prepare(trace);
  assert.deepEqual(p, prepare(d));
  assert.equal(run(p).verified, false);
  assert.ok(run(p, 0, { ...normal, intervention: 'writes' }).delta.distance > 0);
  assert.throws(() => run(p, 0, { ...normal, intervention: 'input', mode: 'align' }), /fixed/);
  const serialized = JSON.stringify({ p, result: run(p) });
  assert.doesNotMatch(serialized, /prompt|recordedRow|logp|Synthetic demo|artificial example/i);
  runs.unshift({ rows: [] });
  assert.equal(prepare(d).runIndex, 1);
  assert.equal(prepare(d, undefined, 1).runCount, 2);
  for (const index of [-1, 0, 1.5, 2]) assert.throws(() => prepare(d, undefined, index), /nonempty/);
  trace.ticks[7].detail.recordedRow = 'PRIVATE SENTINEL';
  assert.throws(() => prepare(trace), e => !e.message.includes('PRIVATE SENTINEL'));
  rows[23].stimulus[0] += 0.1;
  assert.throws(() => prepare(d), /step 23/);
});

test('rejects an invalid seed, intervention, measurement range or input mode', () => {
  const p = prepare(null);
  for (const seed of [-1, 1.25, 0x100000000, '0']) assert.throws(() => run(p, seed), /seed/);
  for (const patch of [
    { k: -2 }, { k: 159 }, { a: -1 }, { a: 20, b: 19 }, { b: 160 }, { intervention: 'new' },
  ]) assert.throws(() => run(p, 0, { ...normal, ...patch }));
  const fresh = prepare(v2.createSession().exportData(), 64);
  assert.throws(() => run(fresh, 0, { ...normal, intervention: 'input', mode: 'pulse' }), /mode/);
});

// Reference values independently obtained with a separate injection harness
// using the same fixed synthetic sequence. One number per paired seed.
function checkBenchmark(rows, means, tracking) {
  const order = ['off','selfavg','echo','random','least','const','negate'];
  const stats = load(read(resolve(__dirname,'stats.js')) + '\nreturn createStats();');
  const it = stats.benchmark(rows, anchor.bootstrapSeed);
  let out;
  do { out = it.next(); } while (!out.done);
  const arms = out.value.controls;
  for (const row of rows) {
    assert.equal(row.controlAudit.active, 41);
    assert.equal(row.controlAudit.matched, 246);
    assert.ok(row.controlAudit.maxNormError < 1e-14);
    assert.equal(row.controls.recall.deltaCoherence, 0);
    assert.equal(row.controls.off.deltaPrediction, row.delta.prediction);
  }
  for (const [i,key] of order.entries()) {
    const {coherence, prediction} = arms[key];
    assert.ok(Math.abs(coherence.mean - means[i]) < 1e-9, key);
    assert.equal(coherence.n, 256);
    assert.equal(prediction.n, 256);
    if (Object.hasOwn(tracking, key)) {
      assert.ok(Math.abs(prediction.mean - tracking[key]) < 1e-9, key + ' tracking delta');
      assert.equal(prediction.negative, 256);
    }
    console.log(key, 'mean, interval, negatives', coherence.mean, coherence.ci, coherence.negative,
      'input-tracking error change', prediction.mean, prediction.ci, prediction.negative);
  }
  assert.equal(arms.off.coherence.negative, 256);
  assert.ok(Math.abs(arms.selfavg.coherence.mean) < 0.0002);
  assert.ok(Math.abs(arms.echo.coherence.mean) < 0.0002);
  assert.ok(Math.abs(arms.const.coherence.mean - arms.off.coherence.mean) < 0.003);
}

test('independent Mulberry32 seed list with matched strengths', () => {
  const next = meter.mulberry32(0x20261220);
  const seeds = Array.from({length:256}, () => Math.floor(next() * 4294967296) >>> 0);
  assert.equal(new Set(seeds).size, 256);
  const p = prepare(null);
  const rows = seeds.map(seed => run(p, seed, {intervention:'recall', k:118, a:119, b:159}));
  // A zero vector needs no history. Its error is the clean input norm.
  const mean = xs => xs.reduce((a,b) => a+b, 0) / xs.length;
  const zero = mean(p.schedule.slice(119).map(x => Math.hypot(...x)));
  assert.equal(zero.toFixed(6), '0.938668');
  for (const [key, expected] of [['recall','1.147409'],['off','1.132504'],['const','1.132662']]) {
    const error = mean(rows.map(row => row.controls[key].prediction));
    assert.equal(error.toFixed(6), expected);
    assert.ok(zero < error);
  }
  checkBenchmark(rows, [-0.045282815,-0.000019308,-0.000101980,0.000013688,0.000009163,-0.045493686,-0.093906320],
    {off:-0.014905583, const:-0.014747495});
});

test('input-tracking error uses the incoming state and raw stimulus before noise and intervention', () => {
  const p = prepare(null), seed = 120202;
  const ctx = meter.initCtx('local', seed);
  let state = meter.initPsi('token', seed);
  meter.warmStartSelfModel(state, ctx);
  for (let i = 0; i < 119; i++) {
    ctx.extra = p.schedule[i].slice();
    state = meter.xiStep(state, ctx).psi_next;
  }
  const expected = Math.hypot(...p.schedule[119].map((v,j) => state.latent[j] - v));
  const first = run(p, seed, {intervention:'recall', k:118, a:119, b:119});
  for (const arm of Object.values(first.controls)) {
    assert.equal(arm.deltaPrediction, 0);
    assert.ok(Math.abs(arm.prediction - expected) < 1e-14);
  }
  const second = run(p, seed, {intervention:'recall', k:118, a:120, b:120});
  assert.notEqual(second.delta.prediction, 0);
  const short = run({...p,steps:8}, seed, {intervention:'recall', k:-1, a:0, b:7});
  assert.equal(short.controlAudit.active, 0);
  for (const arm of Object.values(short.controls)) {
    assert.equal(arm.deltaCoherence, 0);
    assert.equal(arm.deltaPrediction, 0);
  }
  p.config.ablations.memory = false;
  assert.equal(run(p, seed).controls, null);
});
