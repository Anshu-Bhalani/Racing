# Stage 12 — Changed-file summary

## New files

- `engine/audio-physics.js` — projects actual four-wheel solver, powertrain, brake, suspension, aero, tyre and HY-KERS state into bounded sound signals and transition events.
- `engine/physics/engine-thermal.js` — first-order engine temperature estimate driven by combustion heat, ambient temperature and airflow cooling. Configuration is marked as estimated simulator calibration, not OEM data.
- `tests/physics-audio-cockpit-performance.test.mjs` — audio-signal, thermal response, vehicle-specific manifest, original GLB node, feedback-setting and performance-structure tests.
- `docs/physics-stage-12-test-report.md` — test results and unverified functionality.
- `docs/physics-stage-12-change-summary.md` — this summary.

## Modified files

- `README.md` — documents audio, cockpit feedback, model-supported lights/wipers, performance work and limitations.
- `cars/ferrari/js/physics-config.js` — adds explicitly estimated Ferrari engine thermal-response values.
- `cars/porsche/js/physics-config.js` — adds explicitly estimated Porsche engine thermal-response values.
- `engine/game-engine.js` — connects actual physics state to audio, damage/ABS/suspension/kerb feedback, dashboard warnings, model-supported headlights/brake lights and Porsche wipers; loads only the active vehicle's own audio pack; adds a procedural HY-KERS tone and restrained missing-channel Porsche procedural audio; caches parsed GLB templates and limits mobile mirror texture targets.
- `engine/physics/telemetry.js` — includes estimated engine temperature and warning/critical flags in telemetry snapshots.
- `ui/css/modern-ui.css` — styles the Cockpit & Driver Feedback settings group.
- `ui/js/main.js` — persists feedback intensity and mobile haptic preferences locally.
- `ui/js/markup.js` — adds headlights, supported-wiper, feedback-intensity and mobile-haptic controls inside Settings.

## Preserved

No files were removed. The original car GLBs, audio clip files, vehicle wheel-rig files, audio manifests, PC keyboard binding file, multiplayer modules, race-position tracker, generated track rendering and camera anchor positions remain unchanged. No new keyboard shortcuts or external physics/audio engines were added.
