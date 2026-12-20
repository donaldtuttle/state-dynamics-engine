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
  assert.equal(yields, Math.floor(p.steps / 128));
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
  const deltas = [];
  for (let seed = anchor.observerSeeds[0]; seed <= anchor.observerSeeds[1]; seed++) {
    const r = run(p, seed, plan);
    assert.equal(r.verified, false);
    deltas.push(r.delta.coherence);
  }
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
