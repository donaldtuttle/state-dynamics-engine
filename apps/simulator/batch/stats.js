// Paired inference over seeds. This function is also serialized into the worker.
function createStats() {
  const keys = ["coherence", "confidence", "update", "drift", "entropy", "events", "distance"];
  const modes = ["recall", "off", "selfavg", "echo", "random", "least", "const", "negate"];
  const bootstrap = Object.freeze({
    resamples: 10000, level: 0.95, method: "paired percentile (type 7)",
    prng: "xoshiro128** (Weyl32 + fmix32 seeding)",
    sampling: "uint32 rejection, whole rows with replacement",
  });

  // Private generator with four distinct state words, including for seed zero.
  function randomIndex(seed, n) {
    function seedWord() {
      let z = seed = (seed + 0x9e3779b9) >>> 0;
      z = Math.imul(z ^ (z >>> 16), 0x85ebca6b);
      z = Math.imul(z ^ (z >>> 13), 0xc2b2ae35);
      return (z ^ (z >>> 16)) >>> 0;
    }
    let a = seedWord(), b = seedWord(), c = seedWord(), d = seedWord();
    const limit = 4294967296 - (4294967296 % n);
    return function draw() {
      for (;;) {
        const x = Math.imul(b, 5);
        const word = Math.imul((x << 7) | (x >>> 25), 9) >>> 0;
        const t = b << 9;
        c ^= a; d ^= b; b ^= c; a ^= d; c ^= t;
        d = (d << 11) | (d >>> 21);
        if (word < limit) return word % n;
      }
    };
  }

  // Exact binomial tails, normalized at the mode to avoid overflow at n=4096.
  function signP(n, positive) {
    const low = Math.min(positive, n - positive);
    const mode = Math.floor(n / 2);
    if (low === mode) return 1;
    let weight = 1, total = n % 2 ? 2 : 1, tail = 0;
    for (let k = mode; k > 0; k--) {
      weight *= k / (n - k + 1);
      total += 2 * weight;
      if (k - 1 <= low) tail += weight;
    }
    return Math.min(1, 2 * tail / total);
  }

  // P(|Z| >= z) = Q(1/2, z^2/2). Use the lower gamma series near zero
  // and the upper gamma continued fraction in the tail to avoid cancellation.
  function normalP(z) {
    const x = z * z / 2;
    const scale = Math.sqrt(x / Math.PI) * Math.exp(-x);
    if (x < 1.5) {
      let term = 2, sum = 2;
      for (let j = 1; j <= 64; j++) {
        term *= x / (j + 0.5);
        sum += term;
        if (term <= sum * Number.EPSILON) break;
      }
      return Math.max(0, 1 - scale * sum);
    }
    let den = x + 0.5 + 2 * 96;
    for (let j = 96; j > 0; j--) den = x + 0.5 + 2 * (j - 1) - j * (j - 0.5) / den;
    return scale / den;
  }

  // Omit exact zeros. Doubled midranks represent ties without rounding.
  function signedRank(values) {
    const sorted = values.filter(v => v !== 0).sort((x, y) => Math.abs(x) - Math.abs(y));
    const n = sorted.length;
    if (!n) return {
      n, statistic: values.length ? 0 : null, p: values.length ? 1 : null,
      method: values.length ? "all-zero" : "empty", positiveRank: 0, negativeRank: 0,
    };
    const ranks = [];
    let positiveRank = 0, negativeRank = 0, variance = 0;
    for (let i = 0; i < n;) {
      let end = i + 1;
      while (end < n && Math.abs(sorted[end]) === Math.abs(sorted[i])) end++;
      const twice = i + 1 + end;
      for (; i < end; i++) {
        ranks.push(twice);
        if (sorted[i] > 0) positiveRank += twice / 2;
        else negativeRank += twice / 2;
        variance += twice * twice / 16;
      }
    }
    const statistic = Math.min(positiveRank, negativeRank);
    const result = { n, statistic, positiveRank, negativeRank };
    if (n <= 50) {
      // Count all sign assignments by subset sums. At most 2^50 assignments.
      const limit = 2 * statistic, ways = new Float64Array(limit + 1);
      ways[0] = 1;
      for (const r of ranks) {
        for (let s = limit; s >= r; s--) ways[s] += ways[s - r];
      }
      let tail = 0;
      for (const count of ways) tail += count;
      return { ...result, method: "exact", p: Math.min(1, 2 * tail / 2 ** n) };
    }
    // Under independent random signs, Var(W+) = sum(midrank^2) / 4.
    const z = Math.max(0, n * (n + 1) / 4 - statistic - 0.5) / Math.sqrt(variance);
    return { ...result, method: "normal", z, variance, correction: 0.5, p: normalP(z) };
  }

  function finite(x) {
    return Number.isFinite(x) ? x : null;
  }

  function quantile(sorted, q) {
    const h = (sorted.length - 1) * q, i = Math.floor(h);
    const a = sorted[i], b = sorted[Math.ceil(h)], fraction = h - i;
    return a === b ? a : (1 - fraction) * a + fraction * b;
  }

  function describe(values) {
    const n = values.length;
    const sorted = values.slice().sort((a, b) => a - b);
    const min = sorted[0] ?? null, max = sorted[n - 1] ?? null;
    const scale = Math.max(Math.abs(min), Math.abs(max)) || 1;
    const scaled = Float64Array.from(values, v => v / scale);
    let positive = 0, negative = 0;
    for (const v of values) {
      if (v > 0) positive++;
      if (v < 0) negative++;
    }
    // Compensated mean and a two-pass sample SD on bounded values.
    let sum = 0, correction = 0;
    for (const v of scaled) {
      const next = sum + v;
      correction += Math.abs(sum) >= Math.abs(v) ? (sum - next) + v : (v - next) + sum;
      sum = next;
    }
    const center = n ? (sum + correction) / n : 0;
    let ss = 0;
    for (const v of scaled) ss += (v - center) ** 2;
    const spread = n > 1 ? Math.sqrt(ss / (n - 1)) : 0;
    const count = positive + negative;
    const sign = {
      n: count, statistic: n ? positive : null, p: n ? signP(count, positive) : null,
      method: count ? "exact" : n ? "all-zero" : "empty",
    };
    const summary = {
      n, mean: n ? finite(center * scale) : null, median: n ? quantile(sorted, 0.5) : null,
      sd: n > 1 ? finite(spread * scale) : null, min, max,
      negative, positive, zero: n - count, ci: [null, null],
      wilcoxon: signedRank(values), sign, dz: spread ? finite(center / spread) : null,
    };
    return { scaled, scale, summary };
  }

  function* benchmark(rows, bootstrapSeed) {
    if (!Number.isInteger(bootstrapSeed) || bootstrapSeed < 0 || bootstrapSeed > 0xffffffff) {
      throw new RangeError("Bootstrap seed must be an unsigned 32-bit integer.");
    }
    const n = rows.length;
    const hasControls = rows.some(row => row.controls != null);
    const hasPrediction = hasControls || rows.some(row => Object.hasOwn(row.delta, "prediction"));
    const columns = [];
    function column(label, get) {
      const data = describe(Array.from(rows, (row, i) => {
        const v = get(row);
        if (!Number.isFinite(v)) throw new TypeError("Invalid " + label + " delta at row " + i);
        return v === 0 ? 0 : v;
      }));
      if (n && data.summary.min === data.summary.max) {
        data.summary.ci = [data.summary.min, data.summary.max];
      } else {
        columns.push(data);
      }
      return data.summary;
    }
    const metrics = hasPrediction ? [...keys, "prediction"] : keys;
    const summary = Object.fromEntries(metrics.map(key => [key, column(key, row => row.delta[key])]));
    const result = { summary, controls: null };
    if (hasControls) {
      // Missing arms invalidate the paired sample. Never drop a seed for only
      // one contrast or infer the available modes from the first row.
      rows.forEach((row, i) => {
        for (const mode of modes) {
          const arm = row.controls?.[mode];
          if (!arm || !Number.isFinite(arm.coherence) || !Number.isFinite(arm.prediction)
              || typeof arm.hash !== "string" || !arm.hash) {
            throw new TypeError("Incomplete " + mode + " control at row " + i);
          }
          if (mode === "recall" && (arm.deltaCoherence !== 0 || arm.deltaPrediction !== 0)) {
            throw new TypeError("Nonzero recall baseline at row " + i);
          }
          if (mode === "off" && (arm.deltaCoherence !== row.delta.coherence || arm.deltaPrediction !== row.delta.prediction)) {
            throw new TypeError("Off control disagrees with the paired delta at row " + i);
          }
        }
      });
      result.controls = Object.fromEntries(modes.map(mode => [mode, mode === "off" ? {
        coherence: summary.coherence, prediction: summary.prediction,
      } : {
        coherence: column(mode + " coherence", row => row.controls[mode].deltaCoherence),
        prediction: column(mode + " prediction", row => row.controls[mode].deltaPrediction),
      }]));
    }
    if (!n) return result;
    const draw = randomIndex(bootstrapSeed, n);
    const resamples = columns.map(() => new Float64Array(bootstrap.resamples));
    const indices = new Uint32Array(n);
    for (let b = 0; b < bootstrap.resamples; b++) {
      // Reuse each draw across every metric and control in the same seed order.
      for (let i = 0; i < n; i++) indices[i] = draw();
      for (let j = 0; j < columns.length; j++) {
        const data = columns[j].scaled;
        let sum = 0;
        for (let i = 0; i < n; i++) sum += data[indices[i]];
        resamples[j][b] = sum / n;
      }
      if ((b + 1) % 50 === 0) yield (b + 1) / bootstrap.resamples;
    }
    columns.forEach(({ scale, summary }, j) => {
      const sorted = resamples[j].sort();
      summary.ci = [0.025, 0.975].map(q => finite(quantile(sorted, q) * scale));
    });
    return result;
  }

  function* summarize(rows, bootstrapSeed) {
    const { summary } = yield* benchmark(rows, bootstrapSeed);
    return summary;
  }
  return { summarize, benchmark, bootstrap };
}
