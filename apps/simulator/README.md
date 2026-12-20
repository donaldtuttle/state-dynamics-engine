# State Dynamics Lab

Interactive interface to the root State Dynamics Engine. The full simulator and
compact probe both use `SimulationSession` and `stepSimulation()`.

```bash
npm ci
npm run dev
```

The full interface supports play, pause, single steps, reset, seed selection,
input modes, one-step pulses, mechanism switches, diagnostics, event inspection,
history summaries, JSON export, and in-browser replay verification.

## Batch recall benchmark

Select **Batch** and choose an input and a primary outcome. **Recall off + controls** compares eight paths per observer seed. Coherence can rise when the observer steers itself. **Input-tracking error (identity forecast)** measures how closely the entering state matches the current raw input. Lower means closer tracking. Neither score measures whether stored information helps on a separate task. See [methods and examples](batch/README.md).

## Timeline and replay

Drag the timeline or choose **-1** to pause and review recorded ticks. Tick 0
is the initial state. Step 0 produces tick 1. **Play** and **+1** move through
history until the last recorded tick. Choose **Latest** to return immediately.
Input modes and new pulses are available again at the latest tick.

**Compare memory** replays the recorded schedule from the start, flipping
only memory recall. The table shows both paths at the cursor, with cumulative
projection counts and the distance between the two vectors. **Go to difference**
moves to the first unequal state. Summary writes stay as configured. Without
summaries, recall has nothing to retrieve. Checks and exports always cover the
original full run.

On the public site, **Inspect in BlackBox** pauses the run and opens the
[BlackBox reader](https://donaldtuttle.github.io/BlackBox-app/#state-dynamics)
at the selected step. The Lab passes a v2 file in browser memory after the
reader signals support. **Back to Lab** closes the inspector. The session is
never put in the URL. Offline or on another host, save **Export trace JSON**
and open it in BlackBox under **State Dynamics**. Keep saved files private.

## Run settings and verification

Changing a numeric setting or a mechanism after stepping starts a new run.
Changing input mode and queuing pulses are captured in the replay schedule.
The session retains at most 16,384 frames. Export and reset to start another run.

Verification records the checked seed, tick, and state hash. Resetting, changing
the seed or configuration, selecting another input mode, queuing a pulse, or
advancing the run clears the previous results. Run checks again to verify the
new snapshot. Play/pause and tick interval changes alone preserve the results.
Seven checks exercise fixed engine scenarios; Current export replay checks the
current session, including an empty session at tick zero.

The verification UI regression check exports `checkVerificationLifecycle(page)`
from `tests/verification-browser.mjs`. Pass a Playwright-compatible page; it
exercises the visible controls and throws if stale PASS results remain.

The compact view is at `probe.html`. It uses the same engine and has no fallback
trajectory. Its 64-step reference pin uses the successor's ASCII state ID.

```bash
npm run check
```

See [implementation](../../docs/IMPLEMENTATION.md) and
[migration](../../docs/MIGRATION.md) for definitions and compatibility.
