# Ferrari × Porsche Simulator — Multiplayer Lobby, Controls, Camera and Map Update

## Base project

This update was built on the latest supplied `Ferrari_Porsche_Solo_AI_Bots_Fixed.zip` project.

## Changes included

### 1. Host-controlled multiplayer lobby

- `Create Room` now leaves the game in a dedicated full-screen room lobby after the shared generated circuit and host spawn have been prepared.
- The generated room code is displayed in the lobby and can be copied.
- The player counter and roster update from multiplayer peer/profile events, with a maximum of four drivers.
- Only the host sees the `Start Game` button. The host cannot start until at least two players are connected and the host has received a spawn assignment for each connected driver.
- The host's `game-start` control message moves every client into the existing multiplayer pre-start grid. A client that receives the start message before local track preparation finishes defers the transition until its world is ready.
- The separate Ready and synchronized red/yellow/green race start sequence remains intact.

### 2. Multiplayer uses the same local vehicle physics

- The local player's vehicle continues through the common 120 Hz fixed-step path in multiplayer, including clutch, gearbox, engine and force-based vehicle motion.
- Resulting position, heading, speed, wheel state, gear, throttle, brake, RPM, engine state, damage and race progress are published through the existing multiplayer snapshot path.
- Remote players remain network-state driven and interpolated; they are not duplicated as locally simulated player vehicles.
- With the clutch pedal pressed, engine RPM can rise under throttle while clutch torque and hybrid propulsion are disconnected from the wheels. Neutral also disconnects propulsion. Wheel torque is transmitted only with a selected gear and released clutch.
- Mobile Pointer Events retain independent pointer IDs and pointer capture for the clutch, gear gate, accelerator and brake, allowing simultaneous contacts. The legacy Touch Events path remains only as a fallback for browsers without Pointer Events.

### 3. Camera reset on PC and touchscreen

- The top-centre `Reset Camera` button is initially hidden and appears after manual orbit/camera adjustment or use of the camera angle/zoom controls.
- Activating the button restores the default chase view.
- Pressing `Tab` on PC performs the same reset. The existing `Ctrl+Tab` Settings shortcut is preserved separately.

### 4. Full-map close interaction

- Opening the full map is still possible from the mini-map.
- Taps on the expanded map surface no longer collapse it.
- Only the dedicated top-right `×` close control returns to the mini-map. The UI hint and accessibility labels now describe that action.

## Files changed

- `README.md`
- `engine/game-engine.js`
- `engine/multiplayer.js`
- `engine/physics/powertrain.js`
- `map/js/navigation/minimap.js`
- `tests/powertrain.test.mjs`
- `ui/css/driving.css`
- `ui/js/markup.js`

## New test file

- `tests/multiplayer-lobby-clutch-camera-map.test.mjs`

No files from the base ZIP were removed. The update preserves all 220 base-project files and adds one regression-test file plus this report.

## Verification performed

- **183/183 automated Node tests passed.**
- JavaScript syntax checked for all **47** `.js` files.
- All **8** CSS files parsed with zero parser errors.
- Relative JavaScript imports and the local assets referenced by `index.html` resolved successfully.
- Regression tests cover the separate host lobby/start transition, player counter and roster, multiplayer local-physics/network-remote separation, simultaneous Pointer Events, clutch/neutral free-rev behaviour, Tab camera reset, Ctrl+Tab Settings preservation, and top-right-only full-map close behaviour.

## Not verified in this environment

A live two-device WebRTC race, actual touchscreen hardware multi-touch, and rendered browser interaction were not run in this environment. Automated tests and static checks passed, but those hardware/browser-specific behaviours should still be tried on the target devices. `Ctrl+Tab` can also be reserved by some desktop browsers/operating systems before the page receives it; the existing in-page shortcut is retained but cannot override browser-level interception.
