// Run with: node stats.test.cjs
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const source = fs.readFileSync(path.join(__dirname, "stats.js"), "utf8");
const createStats = Function('"use strict";' + source + ';return createStats;')();
const { summarize, benchmark, bootstrap } = createStats();
const keys = ["coherence", "confidence", "update", "drift", "entropy", "events", "distance"];
assert.equal(bootstrap.resamples, 10000);
assert.equal(bootstrap.level, 0.95);

function close(x, target, tolerance = 2e-12) {
  assert.ok(Number.isFinite(x) && Math.abs(x - target) <= tolerance * Math.max(1e-250, Math.abs(target)),
    "Expected " + x + " to match " + target);
}
function pair(x, target) {
  assert.equal(x.length, 2);
  target.forEach((t, i) => close(x[i], t));
}
function finish(generator, n) {
  let result, steps = 0;
  while (!(result = generator.next()).done) {
    assert.equal(result.value, ++steps / 200);
  }
  assert.equal(steps, n ? 200 : 0);
  JSON.stringify(result.value, (_, v) => {
    if (typeof v === "number") assert.ok(Number.isFinite(v));
    return v;
  });
  return result.value;
}
function run(rows, seed = 0) {
  const summary = finish(summarize(rows, seed), rows.length);
  assert.deepEqual(Object.keys(summary), keys);
  return summary;
}
function single(values) {
  const rows = values.map(v => ({ delta: Object.fromEntries(keys.map(k => [k, v])) }));
  return run(rows).coherence;
}

// Independently enumerated all 2^m sign assignments with tied midranks.
// Input order is delta vector, nonzero n, W+, W-, signed-rank p, sign p.
for (const [d, m, wPos, wNeg, p, pSign] of [
  [[0, 1, -1, 2, 2, 3, -3, 3, 0], 7, 20.5, 7.5, 0.34375, 0.453125],
  [[1, -1, -2, -2, -3, 4, -5, 0, 0], 7, 7.5, 20.5, 0.3125, 0.453125],
  [[0, 1, 1, 2, 2, 3, -1, 4, -2, 5], 9, 38, 7, 0.08203125, 0.1796875],
  [[1, 1, 1, 1, -10], 5, 10, 5, 0.75, 0.375],
  [[0, 3, 3, 3, 3, 3], 5, 15, 0, 0.0625, 0.0625],
  [[1, -1], 2, 1.5, 1.5, 1, 1],
]) {
  const s = single(d);
  assert.equal(s.n, d.length);
  assert.equal(s.zero, d.length - m);
  assert.equal(s.negative, d.filter(v => v < 0).length);
  assert.equal(s.positive, d.filter(v => v > 0).length);
  assert.equal(s.wilcoxon.method, "exact");
  assert.equal(s.wilcoxon.n, m);
  assert.equal(s.wilcoxon.positiveRank, wPos);
  assert.equal(s.wilcoxon.negativeRank, wNeg);
  assert.equal(s.wilcoxon.statistic, Math.min(wPos, wNeg));
  close(s.wilcoxon.p, p);
  assert.equal(s.sign.n, m);
  assert.equal(s.sign.statistic, s.positive);
  close(s.sign.p, pSign);
}

// Independent Python xoshiro128** implementation and NumPy linear quantiles,
// 10,000 draws of 19 whole paired rows. Rows have unequal baseline values,
// anticorrelated and shifted deltas, integer count changes and tiny distances.
const base = [1400,340,968,404,1605,810,130,1084,702,808,1110,720,335,639,810,920,876,934,950];
const changes = [-17,5,22,-4,0,7,46,-8,13,-11,0,9,32,-6,1,6,4,-12,75];
const rows = Object.freeze(base.map((a, i) => {
  const b = a + changes[i];
  const delta = Object.freeze({
    coherence: b - a, confidence: a - b, update: 2 * (b - a) + 3, drift: a,
    entropy: b, events: (i % 3) - 1, distance: (b - a) / 1024,
  });
  return Object.freeze({ delta });
}));
const s = run(rows, 0x1234abcd);
assert.deepEqual(s, run(rows, 0x1234abcd));
close(s.coherence.mean, 8.526315789473685);
close(s.coherence.sd, 22.254508709354536);
close(s.coherence.dz, 0.38312756757868593);
assert.equal(s.coherence.median, 4);
assert.equal(s.coherence.min, -17);
assert.equal(s.coherence.max, 75);
pair(s.coherence.ci, [-0.3684210526315789, 19.05263157894737]);
pair(s.confidence.ci, [-19.05263157894737, 0.3684210526315789]);
pair(s.update.ci, [2.263157894736842, 41.10526315789474]);
pair(s.drift.ci, [663.0999999999999, 977.1618421052631]);
pair(s.entropy.ci, [674.2618421052632, 983.7368421052631]);
pair(s.events.ci, [-0.42105263157894735, 0.3157894736842105]);
pair(s.distance.ci, [-0.0003597861842105263, 0.01860608552631579]);
pair(run(rows, 0).coherence.ci, [-0.3157894736842105, 19]);
pair(run(rows, 0xffffffff).coherence.ci, [-0.10526315789473684, 18.842105263157894]);
assert.throws(() => run(rows, -1), RangeError);
assert.throws(() => run(rows, 4294967296), RangeError);
assert.throws(() => run([{ delta: { coherence: NaN } }]), TypeError);

const empty = single([]);
assert.deepEqual(empty.ci, [null, null]);
assert.equal(empty.mean, null);
assert.equal(empty.sign.p, null);
assert.equal(empty.wilcoxon.p, null);
const zero = single([0, -0, 0]);
assert.equal(zero.sd, 0);
assert.equal(zero.dz, null);
assert.deepEqual(zero.ci, [0, 0]);
assert.equal(zero.sign.p, 1);
assert.equal(zero.wilcoxon.p, 1);
assert.equal(zero.wilcoxon.method, "all-zero");
const one = single([-4]);
assert.equal(one.sd, null);
assert.equal(one.dz, null);
assert.equal(one.wilcoxon.p, 1);
assert.deepEqual(one.ci, [-4, -4]);
const constant = single([7, 7, 7, 7]);
assert.equal(constant.sd, 0);
assert.equal(constant.dz, null);
assert.deepEqual(constant.ci, [7, 7]);
assert.equal(single([1, 2, 3, 10]).median, 2.5);

// SciPy reference values, zero_method="wilcox", method="asymptotic",
// correction=True, two-sided binomtest(m_positive, m_nonzero, p=0.5).
const tied = single([[0,6],[1,40],[-1,24],[2,21],[-2,27],[5,20],[-5,12]]
  .flatMap(([v, n]) => Array(n).fill(v)));
assert.equal(tied.wilcoxon.method, "normal");
assert.equal(tied.wilcoxon.statistic, 4711.5);
assert.equal(tied.wilcoxon.variance, 242985);
close(tied.wilcoxon.p, 0.30274642463653084);
close(tied.sign.p, 0.15633984208003965);
const boundary = single(Array(50).fill(1));
assert.equal(boundary.wilcoxon.method, "exact");
close(boundary.wilcoxon.p, 2 ** -49);
const above = single(Array(51).fill(1));
assert.equal(above.wilcoxon.method, "normal");
close(above.wilcoxon.p, 9.605615680787308e-13);
close(above.sign.p, 2 ** -50);
const maxSize = single(Array.from({ length: 4096 }, (_, i) => i % 37 < 13 ? -1 : 1));
close(maxSize.wilcoxon.p, 1.0132471719598818e-79);
close(maxSize.sign.p, 9.28827550545802e-81);

// Adding a metric or changing arm insertion order cannot move the sequence of
// bootstrap draws. Verify every contrast against the single-pair API above.
const modes = ["recall", "off", "selfavg", "echo", "random", "least", "const", "negate"];
const seed = 0x1234abcd;
const compare = input => finish(benchmark(input, seed), input.length);
assert.deepEqual(compare(rows), { summary: s, controls: null });
assert.deepEqual(compare([]), { summary: run([]), controls: null });
const expanded = rows.map(({ delta }) => ({ delta: { ...delta, prediction: delta.confidence } }));
const expected = { ...s, prediction: s.confidence };
assert.deepEqual(compare(expanded), { summary: expected, controls: null });
assert.deepEqual(finish(summarize(expanded, seed), expanded.length), expected);
const withArms = expanded.map(({ delta }, i) => {
  const arms = modes.map((name, m) => {
    const deltaCoherence = m === 0 ? 0 : m === 1 ? delta.coherence : (m - 3) * delta.events - i;
    const deltaPrediction = m === 0 ? 0 : m === 1 ? delta.prediction : changes[(i + m) % changes.length];
    return [name, { coherence: 50 + deltaCoherence, prediction: 200 + deltaPrediction,
      deltaCoherence, deltaPrediction, hash: "arm-" + m + "-" + i }];
  });
  return { delta, controls: Object.fromEntries(arms) };
});
const complete = compare(withArms);
assert.deepEqual(complete.summary, expected);
assert.deepEqual(finish(summarize(withArms, seed), withArms.length), expected);
assert.deepEqual(Object.keys(complete.controls), modes);
assert.deepEqual(complete.controls.off, { coherence: expected.coherence, prediction: expected.prediction });
assert.equal(complete.controls.recall.coherence.zero, expanded.length);
assert.deepEqual(complete.controls.recall.prediction.ci, [0, 0]);
for (const mode of modes) {
  const isolated = run(withArms.map(({ controls }, i) => ({ delta: {
    ...rows[i].delta, coherence: controls[mode].deltaCoherence, confidence: controls[mode].deltaPrediction,
  } })), seed);
  assert.deepEqual(complete.controls[mode], { coherence: isolated.coherence, prediction: isolated.confidence });
}
assert.deepEqual(compare(withArms.map(({ delta, controls }) => ({
  delta, controls: Object.fromEntries(Object.entries(controls).reverse()),
}))), complete);
assert.throws(() => compare([rows[0], expanded[1]]), /prediction/);
assert.throws(() => compare([expanded[0], withArms[1]]), /control/);
assert.throws(() => compare([withArms[0], expanded[1]]), /control/);
const bad = (name, patch) => {
  const { delta, controls } = withArms[0];
  return [{ delta, controls: { ...controls, [name]: patch ? { ...controls[name], ...patch } : null } }];
};
assert.throws(() => compare(bad("least")), /least/);
assert.throws(() => compare(bad("selfavg", { prediction: NaN })), /selfavg/);
assert.throws(() => compare(bad("echo", { deltaCoherence: Infinity })), /echo/);
assert.throws(() => compare(bad("random", { deltaPrediction: undefined })), /random/);
assert.throws(() => compare(bad("recall", { deltaPrediction: 1 })), /recall/);
assert.throws(() => compare(bad("off", { deltaCoherence: 123 })), /Off/);
console.log("PASS paired statistics, 8 controls, bootstrap, exact and approximate tests, edge cases and 4096 seeds");
