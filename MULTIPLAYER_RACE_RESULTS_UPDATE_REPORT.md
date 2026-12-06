# Ferrari × Porsche Simulator — Multiplayer Race Results Update

## Summary

The multiplayer race flow now records each driver's official finish time and displays a shared final classification on every connected player's screen after the starting-grid participants have all finished or disconnected.

The update is built on the latest `Ferrari_Porsche_Multiplayer_Lobby_Controls_Camera_Map_Fixed.zip`. It reuses the existing multiplayer start sequence, route progress snapshots, Trystero replicated driver profiles and race-position ranking. It does not replace the Solo race-session system or remote-car interpolation.

## Implemented

1. **Official elapsed finish time**
   - The timer starts at the scheduled green-light moment, not when a client receives the finish notification.
   - The scheduled host timestamp is converted to each client's local clock using the existing peer ping/clock-offset samples.
   - The local finish time is captured on the first valid finish-line crossing and stored as `finishTimeMs` in that driver's replicated profile.
   - Finish records are immutable for the current race, so later frames cannot overwrite a driver's first recorded time.

2. **Shared final classification**
   - Each client waits until every driver recorded on the starting grid either has a valid finish time or has disconnected.
   - All clients build the same sorted table from replicated profiles: fastest finish time first, then later finishers.
   - The results table shows position, driver, car, elapsed time (`MM:SS.mmm`) and status.
   - Disconnected drivers who did not finish appear as **DNF** after finishers.
   - The latest replicated profile is cached locally as it arrives, preserving a legitimate finish time if a driver disconnects after finishing.

3. **Results screen interaction**
   - The official classification appears automatically once the whole grid is accounted for.
   - **Continue Driving** dismisses the overlay.
   - **View Race Results** reopens the same classification without recalculating or changing finish times.

4. **Lap progress alignment**
   - Multiplayer progress is measured relative to the generated circuit's actual painted start/finish stripe rather than assuming the route seam is the stripe.
   - This keeps grid cars that start behind the line from receiving an early lap or finish.
   - Networked race progress uses the same start/finish-relative value for live standings.

5. **Documentation**
   - README multiplayer notes now explain the synchronized timing, shared classification, DNF handling and results reopen control.

## Files changed

### Modified (8)

- `README.md`
- `engine/game-engine.js`
- `engine/multiplayer.js`
- `engine/race-positions.js`
- `map/js/navigation/minimap.js`
- `ui/css/driving.css`
- `ui/css/modern-ui.css`
- `ui/js/markup.js`

### Added (3)

- `engine/multiplayer-race-results.js`
- `tests/multiplayer-race-results.test.mjs`
- `MULTIPLAYER_RACE_RESULTS_UPDATE_REPORT.md`

No files from the previous project ZIP were removed.

## Tests performed

- Full project test suite: **190 passed, 0 failed** (`node --experimental-default-type=module --test tests/*.test.mjs`).
- New multiplayer race-results tests: **7 passed, 0 failed**.
- JavaScript syntax checks: **48 JavaScript files passed** (`node --experimental-default-type=module --check`).
- CSS parsing: **8 CSS files parsed successfully** with PostCSS.
- New tests cover:
  - waiting for every grid participant to finish or disconnect;
  - validation of finish-time values;
  - deterministic order by finish time and DNF classification;
  - retaining a finisher's time after a disconnect;
  - switching live standings to finish-time order;
  - measuring progress from the painted stripe;
  - integration hooks for profile sync, results overlay and reopening the results screen.

## Not verified in this environment

A live multi-device WebRTC race was not run. Consequently, real-world clock-offset accuracy under different network latency, live user-state propagation, and the visual results overlay on physical mobile/desktop devices still need a multiplayer play-test. The code and automated tests validate the local timing conversion, profile data contract, result classification and UI wiring, but do not replace that network/device test.
