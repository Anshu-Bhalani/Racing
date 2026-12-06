# Ferrari × Porsche Driving Simulator — Final ZIP Comparison and Audit

**Audit date:** 6 December 2026  
**Baseline archive:** `Ferrari_Porsche_Driving_Simulator_Ctrl_Tab_Settings_Shortcut.zip`  
**Updated archive:** `Ferrari_Porsche_Simulator_Physics_Architecture_Stage12.zip`

## Executive result

The Stage 12 archive contains every file from the baseline archive. No original-only files were found, so no missing baseline files needed to be restored. The original project folder structure and key working systems remain present.

During the code audit, one defect was found in the isolated 0–100 km/h physics test: it could issue multiple upshifts while the clutch was open during a shift. This has been corrected. The test now uses the selected gear's wheel-speed/RPM threshold, waits for the shift to complete before requesting another shift, and feeds the previous tyre-assist torque scale through the same powertrain/vehicle-dynamics feedback path used by the driving simulation. A gear-shift history is also recorded for diagnostics.

A misleading Ferrari wheel-rig status label was corrected to state that the six-speed H-pattern training setup remains the default and the seven-speed DCT is an optional authentic transmission mode.

**Automated validation:** 167 tests passed, 0 failed; 61 JavaScript/module files passed syntax checks; 140 relative JavaScript imports checked with no missing imports; no missing local HTML assets; `index.html` served successfully with HTTP 200.

**Important limitation:** This is a static-code and automated-simulation audit, not a complete browser/device acceptance test. Headless Chromium did not complete navigation before the execution timeout. Keyboard/touch controls, cockpit visuals, real audio balance, physical-device performance and live multiplayer play therefore remain unverified in a normal browser/device session.

## 1. Archive comparison

The original ZIP stores the project beneath a `Ferrari_Porsche_Driving_Simulator/` directory while the Stage 12 ZIP is flat-rooted. Paths were normalised before comparing content.

| Comparison | Result |
|---|---:|
| Baseline files | 151 |
| Updated files | 216 |
| Files present in both | 151 |
| Added files in updated archive | 65 |
| Baseline files missing from updated archive | **0** |
| Common files byte-identical | 137 |
| Common files modified | 14 |

### Modified common files

- `README.md`
- `cars/ferrari/js/config.js`
- `cars/ferrari/js/vehicle.js`
- `cars/porsche/js/config.js`
- `engine/game-engine.js`
- `map/js/core/track-component-collision.js`
- `map/js/generation/random-track-generator.js`
- `map/js/rendering/track-components.js`
- `ui/css/driving.css`
- `ui/css/main.css`
- `ui/css/modern-ui.css`
- `ui/js/keyboard-bindings.js`
- `ui/js/main.js`
- `ui/js/markup.js`

### Added files, grouped by purpose

- **Vehicle physics configuration:** `cars/ferrari/js/physics-config.js`, `cars/porsche/js/physics-config.js`.
- **Physics modules:** `engine/physics/` contains the fixed-step clock, vehicle dynamics, tyre physics, suspension, powertrain, braking, differential, driver assists, aerodynamics, road surfaces, collision damage, telemetry, diagnostics, engine thermal model, endurance, pit-stop and testing modules, plus its README.
- **Race and AI:** `engine/race-session.js`, `engine/ai-racing.js`.
- **Audio integration:** `engine/audio-physics.js`.
- **Track metadata:** `map/js/core/track-surface-metadata.js`.
- **UI:** `ui/css/physics-testing.css`.
- **Automated tests and stage documentation:** 14 test files and the Stage 1–12 change summaries/test reports/spec-source notes.

The following original systems/assets were preserved; important shared files such as `engine/multiplayer.js` and `engine/race-positions.js` remain byte-identical, as do both original vehicle GLBs and both original vehicle audio folders/manifests. Original minimap/navigation files and the main track-generation structure are still present. All 151 baseline files are present in the updated tree.

## 2. Review of the 12 requested stages

| Stage | Audit status | Findings and limits |
|---|---|---|
| 1. Physics architecture | **Implemented; automated checks pass** | `engine/physics/` separates the physics domains. The game uses a 120 Hz fixed-step accumulator, substep cap, render interpolation and a single existing animation loop. Physics and rendering are separated. Tab visibility/frame stalls reset the accumulator rather than causing a large catch-up burst. SI units are used internally. Existing engine entry points and manual input systems remain integrated. |
| 2. Four-wheel dynamics and tyres | **Implemented; automated checks pass** | Four wheel contacts are solved individually for longitudinal/lateral forces, slip, grip limits, angular speed and wheel rotation. Tyre-force saturation uses a friction limit; the chassis supports lateral velocity instead of being forced to point along its travel direction. Existing wheel rig names/pivots are retained. |
| 3. Suspension and weight transfer | **Implemented; automated checks pass** | Per-corner springs/dampers, travel limits, bump stops, anti-roll response, load transfer and visual chassis pitch/roll are connected to the solver. Some vehicle calibration values are estimates; physical device/track validation over real kerbs and uneven geometry remains outstanding. |
| 4. Engines and gearboxes | **Implemented; automated checks pass** | Separate Ferrari V12 hybrid/DCT and Porsche flat-six/sequential configurations are present. The manual H-pattern training mode remains the default; authentic paddle/sequential operation is optional. Torque curves/ratios not supported by sufficiently reliable public detail are marked as estimates in configuration/source notes rather than represented as verified OEM curves. |
| 5. Braking, ABS, TC, differential and stability | **Implemented; automated checks pass** | Per-wheel brake forces, ABS pressure modulation, traction torque intervention, brake thermal fade, rear limited-slip differential and optional stability intervention affect the physics forces. Settings are wired into the existing Settings sheet. Tests cover hard/combined braking, assist levels and interventions. |
| 6. Aerodynamics, road surfaces and weather | **Implemented; automated checks pass** | Drag/downforce scale with speed squared; downforce feeds wheel loading. Road-surface metadata distinguishes asphalt, wet asphalt, gravel, grass, kerbs and puddles. Weather/wetting/drying changes grip. Deterministic track seed and layout-fingerprint paths remain in place. |
| 7. Collision physics and damage | **Implemented; automated checks pass** | Impact response uses contact/impulse logic and tracks damage categories, with effects on relevant vehicle systems. Contact tracking/cooldown and swept obstacle handling are present. Reset clears collision damage state. The gantry clearance constraint is retained in code/tests. Actual in-browser impact visuals and overhead clearance still need live acceptance testing. |
| 8. Telemetry and physics testing | **Implemented; automated checks pass** | Telemetry is sourced from the physics state. Scenario runs use isolated copies of the same powertrain and vehicle-dynamics modules and are blocked from multiplayer gameplay. Test scenarios include acceleration, braking, cornering, slalom, wheelspin, kerbs and dry/wet comparison. **The standalone 0–100 figures below use configured wheel geometry, not loaded GLB wheel measurements.** |
| 9. Solo racing and ghost replay | **Implemented; automated checks pass** | Solo race sessions are separate from multiplayer tracking. Free Drive, Practice, Time Trial, Circuit Race and Hot Lap Challenge are present with lap/sector timing, validity rules, records and ghost interpolation. Existing multiplayer race tracking was not replaced. |
| 10. AI opponents | **Partially implemented; core automated scenarios pass** | AI follows the generated route, adjusts corner speed/braking, uses difficulty settings and implements following, passing-lane, defending and recovery decisions. It uses a simplified route-following motion model rather than the player's complete four-wheel solver. AI participants are non-collidable race actors; avoidance uses spacing/line decisions rather than rigid-body impact response. This is a known difference from a fully physical AI field. |
| 11. Tyres, fuel and pit stops | **Implemented with a route-length condition; automated checks pass** | Fuel, fuel consumption, tyre state/wear/compounds and pit service logic are present and optional for Free Drive. Pit-lane generation is skipped for very short routes (under 260 m), so pit access is not available on those generated circuits. Longer route alignment and pit-box placement still need visual in-browser validation. |
| 12. Physics-driven audio, cockpit and performance | **Integrated; data/asset checks pass; device verification outstanding** | Audio parameters consume physics telemetry and the original Ferrari/Porsche packs are retained. Missing channels are handled with restrained procedural layers rather than substituting the wrong car's clips. Cockpit warnings/lights/wipers are limited to actual nodes found in the models. Model caching, adaptive render scaling and mirror-resolution paths remain. Listening tests, visual cockpit checks and real-device FPS/memory measurements were not possible here. |

## 3. Defects found and changes made

### 3.1 Test-runner gear-shift cascade — fixed

The 0–100 km/h scenario previously triggered shifts from engine RPM alone. During a DCT/sequential shift the clutch can briefly disengage and the engine can free-rev, causing the test harness to request several upshifts too quickly. This distorted benchmark results even though it was isolated from the live player loop.

The corrected runner:

- determines the current gear's upshift speed from the configured limiter RPM and driven-wheel radius;
- waits for the current shift timer to finish before considering another upshift;
- enforces a minimum interval before the next request;
- records each gear change and its measured road speed;
- forwards the previous step's traction/stability drive-torque scale into the powertrain, then tells the vehicle solver which scale was applied.

New assertions verify that the harness does not cascade through gears while the clutch is open and that successive shifts are separated by a realistic shift interval. The focused physics-testing file passed 17/17 tests, and the complete suite passed again after this fix.

### 3.2 Ferrari gearbox status text — fixed

The wheel-rig status message said “7-speed DCT ready” without clarifying that the existing manual H-pattern mode remains the default. It now reads “6-speed H-pattern / 7-speed DCT option.” The actual default settings were not changed.

### 3.3 Original feature restoration

No original file was missing from the updated ZIP, and the reviewed changes did not reveal an original working feature that had been deleted. Therefore no baseline files needed to be copied back. Key multiplayer, race ranking, minimap, car models, wheel rigs, audio packs and existing input code remain present.

## 4. Measured physics-test output

The corrected isolated 0–100 km/h scenario, using the fallback geometry in each physics configuration rather than loaded GLB wheel-rig measurements, produced:

| Vehicle | Simulated 0–100 km/h time | Wheel-layout source | Recorded shifts |
|---|---:|---|---|
| Ferrari LaFerrari | 6.61 s | Vehicle configuration geometry | 1→2 at 4.17 s; 2→3 at 6.40 s |
| Porsche 911 GT3 R | 8.72 s | Vehicle configuration geometry | 1→2 at 6.77 s |

These are **outputs of the current simulator calibration**, not independently verified real-world performance figures or manufacturer claims. They indicate that acceleration/launch calibration should be revisited with the loaded model geometry and in-game testing before treating the values as realistic vehicle benchmarks.

## 5. Final automated checks

| Check | Result |
|---|---|
| Full Node test suite (`node --experimental-default-type=module --test tests/*.test.mjs`) | **167 passed, 0 failed** |
| JavaScript/module syntax (`node --check`) | **61 files checked, 0 syntax errors** (47 runtime/source files and 14 test modules) |
| Relative JavaScript import paths | **140 checked, 0 missing** |
| Local HTML `src`/`href` assets | **0 missing** |
| Static site entry point | `index.html` returned **HTTP 200** from local server |
| Archive file comparison | **0 baseline files missing** |
| Placeholder/TODO scan of new physics/race/audio modules | No TODO/FIXME/placeholder markers found |

## 6. Not verified in this environment

A full headless Chromium session timed out before completing navigation. As a result, these checks must not be treated as passed:

- actual browser rendering and visual layout on desktop/mobile;
- PC keyboard driving, manual clutch/H-pattern driving and remapping in a live browser;
- mobile touch controls, multitouch and haptic intensity on a physical device;
- live multiplayer connection, remote vehicle interpolation, collision and race flow;
- cockpit warning indicator positions, lamp brightness, wiper animation clearance and damage visuals;
- actual Ferrari/Porsche audio balance, clipping, sound quality and procedural-layer mixing;
- frame rate, GPU/texture memory and thermal behaviour on physical devices;
- physical realism and calibration against real-world acceleration/braking/handling data.

The website key handler implements Ctrl+Tab, but browsers may reserve that shortcut at the browser/tab level before page JavaScript receives it. Its availability is browser-dependent and cannot be guaranteed by the website code alone.

## 7. Known asset/configuration limitations

- The Ferrari audio directory has no dedicated HY-KERS motor recording; the hybrid whine is procedural and only follows simulated motor torque/power or regeneration.
- The Porsche pack lacks dedicated aerodynamic and tyre-squeal/lockup/skid clips; those channels use restrained procedural sounds. Ferrari clips are not substituted for Porsche sounds.
- The Ferrari GLB has no wiper hierarchy; the project does not invent one. The Porsche GLB exposes a `WIPER` node.
- Neither GLB exposes a distinct turn-signal indicator node, so animated indicator meshes were not fabricated.
- Some engine thermal, suspension and powertrain calibration values are estimates rather than manufacturer-provided telemetry/specification.
- Pit access is omitted for route lengths below 260 m.
- AI vehicles do not receive rigid-body collision impulses and do not use the player's full four-wheel solver.

## Final assessment

The Stage 12 ZIP is a superset of the original project and passes the available automated checks. The two concrete issues found during this audit were corrected. No original baseline files or identified original features required restoration.

The 12 stages are substantially present, but the AI collision/physics model, short-route pit access, estimated vehicle calibration, and real browser/device acceptance checks remain limitations. The build should be considered **automated-test validated, not fully browser/device validated** until the outstanding live tests are performed.
