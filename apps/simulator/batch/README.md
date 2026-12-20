# Batch Experiments 1.0.0

## Changelog

The Lab and Recall comparison use one offline module. Open Batch, choose the current Lab (including an unstarted configuration), a native export, a Meter recording or the synthetic Meter demo. Choose a primary metric before starting. Every other outcome is exploratory. Reopening the Lab after advancing it takes a fresh snapshot. Results are held in memory only.

For a reproducible example, select the synthetic demo, coherence, seeds 0 through 255, recall off after step 118, steps 119 through 159, and bootstrap seed 20261220. The mean change is -0.045182 with all 256 differences negative. These seeds vary one observer of one fixed sequence. They give no estimate of variation across prompts or models.

| Lab | 390 px | 1440 px |
| --- | --- | --- |
| Setup | [Mobile](screens/lab-setup-390x844.png) | [Desktop](screens/lab-setup-1440x950.png) |
| Results | [Mobile](screens/lab-results-390x844.png) | [Desktop](screens/lab-results-1440x950.png) |

## Design

- Specify distinct seeds as a list, inclusive integer range or master seed and count. Named hexadecimal strings follow native seed conversion. Master draws increment a separate uint32 by 0x9e3779b9 then apply fmix32. The limit is 4096 seeds.
- Baseline and intervention share the seed and inputs through step k. Choose -1 for a change from initialization. Recall and summary writes can be switched off independently. A native input fork changes persistent input from k+1 and preserves scheduled pulses. Meter has fixed token inputs. It never generates text.
- Each seed contributes one mean of intervention minus baseline over inclusive [a,b], default k+1 through the end. Paired steps within a seed are autocorrelated. Events are per-step rates with counts also in CSV. Distance is mean Euclidean separation in 12 dimensions from the paired baseline. It is nonnegative by construction, so its sign is descriptive. The other outcomes are coherence, smoothing confidence, update magnitude, drift and entropy.
- The summary gives seed counts, signs, mean, median, sample SD, extrema and paired effect size (mean divided by sample SD). Undefined statistics are unavailable. The 95% interval uses 10000 seeded whole-seed bootstrap samples with replacement and type 7 percentiles. All outcomes share the same draws. The generator is xoshiro128** with unbiased index selection.
- Two-sided sign and Wilcoxon signed-rank tests drop exact zeros. The sign test uses binomial tails. Wilcoxon uses midranks, exact signed sums through 50 nonzero pairs and a tie-aware normal approximation with continuity correction above 50. Interpreting signed ranks requires symmetric differences. No multiple-testing adjustment is applied.
- Native baseline validation checks the original hash sequence for the matching seed, reports the first mismatch, and excludes damaged rows. Double-check the exclusions before interpreting results. Other seeds have no reference hashes. Meter rows must replay through the original observer before pairing.
- Up to four local workers share requests. If a browser blocks workers, execution yields between short chunks on the main thread. Cancel and resume keep completed seed rows in this tab. Incomplete work may be recomputed. Reordering worker completion cannot change row order.

## Reproduce and audit

Save both CSV and the JSON manifest. For a private source, select the same file bytes, run and length first. For the current Lab, keep its original session export. The demo is built in. Load the manifest and run again with the same build. The app compares summaries, exclusions, verified counts and the SHA-256 of the CSV. Browser and timestamp are descriptive. No raw recording, probabilities or token text enter either export. Treat the resulting numerical summaries and input fingerprints as private if appropriate.

Build with the pinned files from AI-Meter-app at a2b7e8879b1d67d52bc9d55be6194364cb055324 and BlackBox-app at 86310d7ab94bd82c7499496dae7655cd1dce5232. From apps/simulator, with sibling checkouts, run

```sh
node batch/build.cjs ../../../AI-Meter-app/recall.html ../../../BlackBox-app/v2/engine.js --check
node batch/stats.test.cjs
node batch/core-test.cjs ../../../AI-Meter-app/recall.html ../../../BlackBox-app/v2/engine.js ../../../R12-app/checks
```

Omit --check to regenerate public/assets/batch.js. The generator checks both source digests and records the engine commits and build digest. Consumers pin the shared commit and compare the generated bundle byte for byte.

## What I did not change

- [x] Engine code, transitions, RNG, native seed interpretation and state hashes
- [x] Native exports, original observer, session formats and replay contracts
- [x] Recordings, frozen experiments, archives and downloads
- [x] Live deployments and the scope reserved for Phases 2 through 5
