# Physics Architecture Stage 9 — Test Report

## Scope

Stage 9 adds single-player Free Drive, Practice, Time Trial, Circuit Race and Hot Lap Challenge using an isolated race-session module. It adds a separate lap HUD, countdown and start lights, lap/sector timing, circuit-rule validation, local personal records and best-lap ghost replay. Multiplayer lap tracking, ranking, readiness, grid-lock and its countdown remain separate.

## Validation summary

| Validation | Result |
|---|---:|
| Automated project tests | **123 passed / 123 total** |
| JavaScript syntax checks | **42 passed / 42 total** |
| Failed automated tests | **0** |
| ZIP integrity | **Passed** |
| Baseline files removed | **0** |
| Existing vehicle model/texture/audio assets byte-identical | **109** |

Run the full automated suite:

```sh
node --test tests/*.test.mjs
```

Run JavaScript syntax validation from the project root:

```sh
find . -type f -name '*.js' -print0 | while IFS= read -r -d '' file; do node --check "$file"; done
```

## Single-player modes

- **Free Drive:** no countdown, lap timer or lap requirement.
- **Practice:** starts from the solo grid and records valid laps but does not end after a fixed lap count.
- **Time Trial:** timed laps with a configurable 1–20 lap session.
- **Circuit Race:** a configurable 1–20 lap solo race session with start lights and finish state.
- **Hot Lap Challenge:** a one-lap timed challenge.

Timed modes lock the vehicle during red/yellow, release it on green and start lap timing only when the car crosses the measured start/finish stripe. The legacy generated-map start marker remains unchanged for multiplayer progress; solo timing uses the generator's runtime `startLineDistance` metadata to move the solo timing plane onto the painted stripe.

## Timing and rule validation

The race session uses the generated route's normalized road alignment and `locateOnRoute()` chainage. It records current, previous and best lap time, total session time, and three sector splits. A lap is invalidated by:

- Leaving the defined road corridor.
- Travelling against the local route tangent.
- Implausible position movement / shortcut-sized jumps.
- Missing route checkpoint progression.
- Incomplete route distance at the finish line.

Only valid laps are persisted or considered for a personal best. Invalid laps remain visible in the previous-lap display with their invalid reason and do not replace a saved record.

## Personal records and ghost replay

Records are stored in browser `localStorage` with independent keys for vehicle ID and generated circuit layout hash. The best valid lap stores timestamped samples of world position, heading, speed, body pitch/roll, steering angle and per-wheel rotation. The translucent ghost interpolates these samples by lap-relative time. It is a visual clone only, is not inserted into the collision system, does not publish network state and does not affect local physics. Ghost visibility can be selected before the session and toggled while driving. Storage is browser-local and is not synchronized between devices.

## Multiplayer and generated-track compatibility

- `engine/race-positions.js` is unchanged.
- `engine/multiplayer.js` is unchanged.
- `map/js/navigation/minimap.js` is unchanged.
- `map/js/generation/random-track-layout.js` is unchanged; track seed planning and layout fingerprint logic remain as before.
- The generator exposes `startLineDistance` as runtime metadata only. It does not enter the generated plan or layout hash.
- The multiplayer route geometry continues to use the legacy start marker; solo uses its own timing-plane offset and session state.
- Existing multiplayer countdown, readiness, grid-lock and local/remote race progress calls remain in the game loop. Solo countdown/progress is guarded by `currentExperience === "open-world"`.
- The 1–20 km generated track selector and optional deterministic seed reuse remain available.

## Browser verification limitation

The automated session, route, rule, ghost-interpolation, mode/UI wiring and multiplayer-isolation tests passed. A full interactive browser session was not completed in this environment, so visual verification of the overlay and actual in-browser laps/ghost alignment remains to be performed in the target browser. The automated test suite does not claim manufacturer-grade or real-world lap-time validation.
