# Physics Architecture Stage 9 — Change Summary

## Added

- `engine/race-session.js`
  - Separate solo race state and lifecycle.
  - Five solo modes: Free Drive, Practice, Time Trial, Circuit Race and Hot Lap Challenge.
  - Start-line crossing, route progress, 12 checkpoint gates, three sector splits and valid-lap checks.
  - Local record/ghost key helpers and ghost pose interpolation.
- `tests/single-player-race-session.test.mjs`
  - Session timing, lap validity, off-road, wrong-way, shortcut, lap-count, mode, ghost and record-key coverage.
- `tests/single-player-race-integration.test.mjs`
  - UI mode/HUD coverage, painted stripe metadata and multiplayer separation checks.
- `docs/physics-stage-9-test-report.md`
  - Test results, behavior scope, compatibility notes and browser-verification limitation.

## Modified

- `engine/game-engine.js`
  - Connects the solo session to existing generated circuit setup and the render/update loop.
  - Adds the solo countdown, separate movement lock, timing HUD, local records and ghost render.
  - Keeps the existing multiplayer progress tracker and countdown paths intact.
- `map/js/generation/random-track-generator.js`
  - Exposes the measured start/finish stripe offset as runtime-only `startLineDistance` metadata. It is not part of the seeded layout plan or layout hash.
- `ui/js/markup.js`
  - Adds solo mode, lap count, reusable circuit seed and ghost preference controls to the circuit picker.
  - Adds a separate hidden-by-default solo race timing HUD.
- `ui/css/driving.css`
  - Styles the circuit setup and responsive solo race HUD without expanding the normal multiplayer HUD.
- `README.md`
  - Documents the solo race session module and Stage 9 behavior.

## Preserved

- No files removed.
- Existing `engine/race-positions.js`, `engine/multiplayer.js`, `map/js/navigation/minimap.js` and `map/js/generation/random-track-layout.js` remain byte-identical to Stage 8.
- The multiplayer race tracker, countdown and ready/grid-lock flow remain separate from solo race sessions.
- All 109 existing car-side model, texture and audio assets remain byte-identical to Stage 8.
- The generated 1–20 km track recipe, seed planning and layout fingerprint remain unchanged.
