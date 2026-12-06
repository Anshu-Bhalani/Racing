# Physics Stage 6 — Test Report

## Result

**72 / 72 automated tests passed.**  
**38 / 38 JavaScript source files passed Node syntax checks.**  
The packaged ZIP passed `unzip -t` integrity validation.

The full Stage 1–5 regression suite was run together with the Stage 6 tests.

## Stage 6 coverage

| Test area | Verified behaviour |
|---|---|
| Aerodynamic drag | Drag follows dynamic pressure and scales with speed squared for both vehicles |
| Downforce | Front and rear downforce scale with speed squared and increase suspension/tyre normal loads |
| Aerodynamic balance | Rear-wing adjustment changes drag, downforce, rear load share, and balance |
| High-speed stability | Sideslip produces an opposing aerodynamic side force and yaw moment; magnitude increases with speed squared |
| Surface definitions | Dry asphalt, wet asphalt, gravel, grass, kerbs, and puddles have different grip/braking/rolling properties |
| Wheel surface sampling | Only explicitly tagged meshes count as driveable; generic scenery is excluded |
| Off-track fallback | A missing tagged road hit falls back to grass rather than preserving a previous asphalt tag |
| Rain and drying | Wetness and water accumulate gradually under rain and reduce gradually when drying is enabled |
| Puddles | Puddle locations/depths are deterministic for a track seed and world coordinate |
| Wet grip | Both vehicles produce reduced tyre force and braking grip on wet surfaces |
| Combined manoeuvres | Wet braking while cornering produces lower available tyre force than the equivalent dry manoeuvre |
| Track generation | Same seed produces the same generated plan and layout hash; both 1 km and 20 km boundaries are accepted |
| Settings | Rain, drying, and rear-wing inputs are present and persisted in the existing Settings flow |

## Regression coverage

The combined run also passed existing checks for:

- 120 Hz fixed-step timing and substep protection
- Four-wheel tyre forces, slip, friction ellipse, wheelspin, locking, and recovery
- Suspension, weight transfer, bump stops, rebound, and tyre normal-load integration
- Ferrari and Porsche engine, gearbox, clutch, reverse, rev limit, and hybrid behaviour
- Per-wheel braking, ABS, brake temperature/fade, traction control, differential, and stability control
- Driver-assistance and Settings integration

## Static and compatibility checks

- All 38 `.js` source files passed `node --experimental-default-type=module --check`.
- Both vehicle GLB files were compared byte-for-byte against Stage 5 and are unchanged.
- Both `vehicle.js` wheel-rig files were compared byte-for-byte against Stage 5 and are unchanged.
- `map/js/generation/random-track-layout.js` was compared byte-for-byte against Stage 5 and is unchanged.
- Surface metadata is added outside the generated layout recipe and layout hash.
- ZIP archive integrity was checked after packaging.

## Browser test limitation

A full interactive Three.js browser-driving session was not verified in this environment. The automated tests exercise the physics modules and static integration points, but they do not replace checking the Settings sheet, wheel contact visuals, rain appearance, and handling in the target browser.

## Overall

The Stage 6 code-level and regression checks passed. Manual in-browser testing is still recommended, particularly for per-wheel raycast sampling on the actual generated circuit and the visual impression of high-speed aero/body response.
