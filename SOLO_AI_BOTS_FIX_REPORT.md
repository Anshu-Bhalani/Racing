# Ferrari × Porsche Simulator — Solo AI Opponent Fix

## Starting project

This update was made on the latest project archive from the conversation:
`Ferrari_Porsche_Multiplayer_UI_Updated.zip`.

## Problem identified

The AI racing module was present, but the solo-mode UI/integration made bots appear unavailable:

- The default solo mode was Free Drive.
- The AI count selector was disabled unless Circuit Race was selected.
- AI opponents were created only for Circuit Race.
- The AI update function also returned early for every solo mode other than Circuit Race.
- The count menu did not offer every count from 0 through 6.

As a result, the default solo session showed no AI cars and did not allow the player to change the opponent count.

## Changes made

### Editable opponent count

- The AI count selector is now enabled in every solo mode.
- Available choices are 0, 1, 2, 3, 4, 5 or 6 opponents.
- The selected count is persisted locally and the full 0–6 range is restored on the next visit.
- AI difficulty remains disabled only when the count is set to zero.
- The setup hint explains when opponents will appear and how they behave in the selected solo mode.

### Bots visible and active in solo modes

- A local AI field is created from the active generated circuit for every solo mode when the selected count is greater than zero.
- Free Drive starts the bots immediately and keeps them circulating continuously.
- Practice starts the bots on the green light and keeps them circulating continuously.
- Time Trial, Hot Lap Challenge and Circuit Race start the bots on the green light and use the configured session distance.
- AI updates use the existing fixed-step loop; no second driving loop was introduced.
- AI visuals continue to clone the already-loaded Ferrari/Porsche model hierarchy and reuse its geometry. Cloned vehicles are explicitly visible and remain non-collidable.
- Free Drive progress for AI standings uses the vehicle's forward speed in the fixed step, avoiding an extra full-route nearest-segment scan at 120 Hz.

### Multiplayer isolation

The new AI behavior is still gated to `currentExperience === "open-world"`. It does not add AI bots to multiplayer rooms, change network messages, modify the generated track seed/fingerprint, or change the multiplayer race tracker.

## Files changed

- `engine/game-engine.js`
- `engine/ai-racing.js`
- `ui/js/markup.js`
- `tests/ai-racing.test.mjs`
- `README.md`
- `docs/physics-stage-10-change-summary.md`
- `docs/physics-stage-10-test-report.md`

This report is included in the project ZIP.

## Verification performed

- Full automated Node test suite: **174 passed, 0 failed**.
- AI-specific tests: **18 passed, 0 failed**.
- JavaScript syntax checks: **62 files checked, 0 errors**.
- Relative JavaScript imports: **140 checked, 0 missing paths**.
- CSS parsing: **8 stylesheets checked, 0 parse errors**.
- Added regression coverage for continuous Free Drive AI beyond the selected lap count, count values 0–6, and editable AI setup in all solo modes.

## Not verified in this environment

A live rendered browser session was not completed. The new code paths are covered by automated tests and static checks, but the actual on-screen appearance, bot placement from the chase/cockpit cameras, touch interaction and pacing should still be checked in a live browser/device session. AI opponents retain the project's existing simplified route-following movement model and non-collidable behavior; this update does not convert them to full four-wheel rigid-body physics.
