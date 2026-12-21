# Batch Experiments 1.1.1

## Changelog

Version 1.1.1 clarifies what the tracking score measures. The calculation and export keys (prediction and deltaPrediction) are unchanged. The browser matrix now also runs on pushes to main. For manifests from 1.1.0 use the [original build](https://github.com/donaldtuttle/state-dynamics-engine/tree/1779c6c3bdc7b52b279c05876bb7854bdfb67ce2/apps/simulator).

Version 1.1 adds six direction controls to the recall pair, input-tracking error, per-control intervals and counts, and a norm audit. All eight arms appear together when the source has recall enabled. The CSV retains one row per seed. Manifests record the control rules and compare all summaries, norm checks and the CSV digest on rerun. A manifest requires its originating build. Use the original build for a 1.0 manifest.

The Lab and Recall comparison use one offline module. Open Batch, choose the current Lab (including an unstarted configuration), a native export, a Meter recording or the synthetic Meter demo. Choose a primary metric before starting. Every other outcome is exploratory. Reopening the Lab after advancing it takes a fresh snapshot. Results are held in memory only.

For a reproducible example, select the synthetic demo, coherence, seeds 0 through 255, recall off after step 118, steps 119 through 159, and bootstrap seed 20261220. The mean change is -0.045182 with all 256 differences negative. These seeds vary one observer of one fixed sequence. They give no estimate of variation across prompts or models.

| Lab | 390 px | 1440 px |
| --- | --- | --- |
| Setup | [Mobile](screens/lab-setup-390x844.png) | [Desktop](screens/lab-setup-1440x950.png) |
| Results | [Mobile](screens/lab-results-390x844.png) | [Desktop](screens/lab-results-1440x950.png) |
| Controls | [Mobile](screens/lab-controls-390x844.png) | [Desktop](screens/lab-controls-1440x950.png) |
| Distribution | [Mobile](screens/lab-distribution-390x844.png) | [Desktop](screens/lab-distribution-1440x950.png) |

## What would challenge the memory explanation?

If a store-free direction recovers most of the coherence gain, internal alignment alone provides little support for the value of retrieving a particular summary. Test a separate target before claiming predictive utility. Inspect the effect and its uncertainty for each control. No equivalence threshold is assumed.

**Internal coherence** measures state-input alignment and steering, with contributions from input strength, update magnitude and prior coherence. The input includes recall. Coherence alone establishes neither useful memory nor correctness.

**Input-tracking error (identity forecast)** treats the entering 12D state as a guess for the current raw input. We measure their Euclidean distance before adding noise or recall and before updating the state. Lower means a closer match. With identical inputs, the first post-cutoff error is shared. After a cutoff at 118 the arms can first differ at 120. Meter uses a fixed token-derived input. A native input fork changes the target itself.

Self-steering can raise coherence while increasing tracking error. With the 256 seeds drawn by Mulberry32 from 0x20261220, turning recall off changed mean tracking error by -0.014906. An unrelated fixed direction matched to the Recall ON norm changed it by -0.014747. Both reduced error for all 256 seeds. This similarity depends on the seeds and sequence.

On those same steps, a constant zero vector scores 0.938668 mean error, below Recall ON (1.147409), OFF (1.132504) and fixed direction (1.132662). Zero uses no history. A smaller state can reduce this distance even when it supplies no useful forecast. Neither score establishes whether stored content helps on an independent task. That requires a separate outcome, such as forecasting a held-out continuation of a repeating sequence against a memory-free baseline.

The [seven MEMORY-FORECAST studies](https://github.com/donaldtuttle/R12-app/tree/main/docs/memory-forecast) followed up with held-out synthetic tasks on the R12 v1 external-input adapter. They found no practical forecast gain in the first two tasks. A separate reader could use information in the stored records. The [exploratory MF-6 code review and analysis](https://github.com/donaldtuttle/R12-app/tree/main/docs/memory-forecast/exploratory) shows which records the native lookup actually selected. The results do not evaluate the Lab v2 path.

## Matched controls

The normal ON and OFF runs follow the original step function. Each additional arm has its own causal state and shares the exact prefix through k. At each later step, ON supplies the reference vector (0.25 times similarity times the recalled summary). Only its length is shared with directional controls, except for the explicitly reversed reference. This design tests direction conditional on ON strength. It does not establish that the same magnitude schedule can be produced without a store.

| Arm | Direction after the cutoff |
| --- | --- |
| Recall ON | Original best qualifying summary |
| Recall OFF | No injection |
| Running average (selfavg) | Updated self-model or smoothed state, no store |
| State echo (echo) | Entering latent, no store |
| Random memory (random) | Uniform pick from the arm's current summaries, Mulberry32 seeded with observer seed XOR 0x5eed5eed |
| Least similar (least) | Lowest alignment to the entering state in the arm's summaries, first on ties |
| Fixed direction (const) | One normalized 12-vector of independent 2u-1 coordinates per seed, Mulberry32 with seed XOR 0x00c0ffee |
| Reversed memory (negate) | Negative of the actual ON vector at this step |

For each of the six controls, scale the direction by the ON norm divided by its own norm. A zero ON vector yields no injection anywhere. The audit counts all six comparisons per post-cutoff step and reports nonzero reference steps and maximum absolute norm residual. A missing or zero direction at positive reference strength excludes the paired seed. No nonzero reference steps means no directional test. Sources with recall disabled cannot provide an ON reference.

The build scopes a verbatim copy of the pinned step function to a supplied retrieval function for the six controls only. The original input routine still applies its factor of 0.25. Passing the matched vector multiplied by four at unit similarity preserves the intended injection. Additional random streams are isolated from engine RNG. Rows include absolute arm means, changes from ON, final hashes and norm diagnostics. Only the chosen OFF minus ON outcome is primary.

## Design

- Specify distinct seeds as a list, inclusive integer range or master seed and count. Named hexadecimal strings follow native seed conversion. Master draws increment a separate uint32 by 0x9e3779b9 then apply fmix32. The limit is 4096 seeds.
- Baseline and intervention share the seed and inputs through step k. Choose -1 for a change from initialization. Recall and summary writes can be switched off independently. A native input fork changes persistent input from k+1 and preserves scheduled pulses. Meter has fixed token inputs. It never generates text.
- Each seed contributes one mean of intervention minus baseline over inclusive [a,b], default k+1 through the end. Paired steps within a seed are autocorrelated. Events are per-step rates with counts also in CSV. Distance is mean Euclidean separation in 12 dimensions from the paired baseline. It is nonnegative by construction, so its sign is descriptive. The other outcomes are coherence, smoothing confidence, update magnitude, drift and entropy.
- The summary gives seed counts, signs, mean, median, sample SD, extrema and paired effect size (mean divided by sample SD). Undefined statistics are unavailable. The 95% interval uses 10000 seeded whole-seed bootstrap samples with replacement and type 7 percentiles. All outcomes share the same draws. The generator is xoshiro128** with unbiased index selection.
- Two-sided sign and Wilcoxon signed-rank tests drop exact zeros. The sign test uses binomial tails. Wilcoxon uses midranks, exact signed sums through 50 nonzero pairs and a tie-aware normal approximation with continuity correction above 50. Interpreting signed ranks requires symmetric differences. No multiple-testing adjustment is applied.
- Native baseline validation checks the original hash sequence for the matching seed, reports the first mismatch, and excludes damaged rows. Double-check the exclusions before interpreting results. Other seeds have no reference hashes. Meter rows must replay through the original observer before pairing.
- Up to four local workers share requests. If a browser blocks workers, execution yields between short chunks on the main thread. Cancel and resume keep completed seed rows in this tab. Incomplete work may be recomputed. Reordering worker completion cannot change row order.

## Reproduce and audit

State hashes format latent components, coherence and input strength or energy with toFixed(6). A matching diagnostic hash need not imply identical full-precision fields. See the [state hash specification](../../../docs/TRACE_FORMAT.md#state-hash). Across browsers the same state hashes can coexist with last-bit differences in computed metrics. Use the recorded browser build to reproduce exact summaries and CSV bytes. The app flags discrepancies and never rounds raw rows to force a match.

Save both CSV and the JSON manifest. For a private source, select the same file bytes, run and length first. For the current Lab, keep its original session export. The demo is built in. Load the manifest and run again with the same build. The app compares summaries, exclusions, verified counts and the SHA-256 of the CSV. Browser and timestamp are descriptive. No raw recording, probabilities or token text enter either export. Treat the resulting numerical summaries and input fingerprints as private if appropriate.

Build with the pinned files from AI-Meter-app at a2b7e8879b1d67d52bc9d55be6194364cb055324 and BlackBox-app at 86310d7ab94bd82c7499496dae7655cd1dce5232. From apps/simulator, with sibling checkouts, run

```sh
node batch/check-v1.cjs ../../../R12-app/index.html ../../../AI-Meter-app/index.html ../../../AI-Meter-app/recall.html
node batch/build.cjs ../../../AI-Meter-app/recall.html ../../../BlackBox-app/v2/engine.js --check
node batch/stats.test.cjs
node batch/core-test.cjs ../../../AI-Meter-app/recall.html ../../../BlackBox-app/v2/engine.js ../../../R12-app/checks
```

The drift check verifies all three native v1 copies against the digest of the type-stripped reference. The two token adapters can differ only at the input read. To reproduce the reference digest locally, append the path to qoft-calculus src/engine.ts at 0f440d8 to the check-v1.cjs command under Node 24.24.0. No reference checkout is needed for routine checks.

Omit --check to regenerate public/assets/batch.js. The generator checks both source digests and records the engine commits and build digest. Consumers pin the shared commit and compare the generated bundle byte for byte.

## What I did not change

- [x] Engine code, transitions, RNG, native seed interpretation and state hashes
- [x] Native exports, original observer, session formats and replay contracts
- [x] Recordings, frozen experiments, archives and downloads
- [x] Features reserved for Phases 2 through 5
