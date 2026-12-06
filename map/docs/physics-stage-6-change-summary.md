# Physics Stage 6 — Change Summary

## Overview

Stage 6 adds speed-dependent aerodynamics, explicit generated-track surface metadata, per-wheel surface grip and rolling resistance, and gradual rain/water simulation. These systems feed the existing four-wheel tyre, suspension, braking, and chassis solver.

## New modules

- `engine/physics/road-surfaces.js`
  - Surface grip, braking-grip, and rolling-resistance definitions for dry asphalt, wet asphalt, gravel, grass, kerbs, and puddles.
  - Gradual rain wetting, water accumulation, drainage, and optional drying.
  - Deterministic puddle patches derived from the generated track seed and world-space grid coordinates.
- `map/js/core/track-surface-metadata.js`
  - Explicit driveable-surface metadata and parent lookup.
  - Visual materials are not used to infer whether an object is driveable.
- `tests/aerodynamics-road-surfaces.test.mjs`
  - Aero, road surface, weather, seed determinism, track-length boundaries, and Settings integration tests.

## Updated modules

- `engine/physics/aerodynamics.js`: dynamic-pressure-based drag, front/rear downforce distribution, rear-wing adjustment, aerodynamic balance, and sideslip force/yaw moment.
- `engine/physics/vehicle-dynamics.js`: consumes the aero forces, per-wheel road grip, wet braking multiplier, and surface rolling resistance.
- `engine/physics/suspension.js`: receives front and rear downforce and applies it to wheel normal loads.
- `engine/physics/tyre-physics.js`: applies per-wheel surface grip and braking-grip multipliers before tyre-force saturation.
- `engine/game-engine.js`: samples only explicitly tagged road surfaces beneath each wheel. If no tagged surface is found, it uses a conservative grass/off-track fallback rather than retaining a stale asphalt classification.
- `map/js/rendering/track-components.js`: tags the generated asphalt ribbon, gravel runoff ribbons, and painted asphalt crossing meshes.
- `map/js/generation/random-track-generator.js`: tags the existing grass ground and exposes a runtime surface catalog. The seeded layout recipe is not changed.
- Both vehicle `physics-config.js` files: add estimated vehicle-specific aerodynamic and rear-wing calibration values.
- `ui/js/markup.js`, `ui/js/main.js`, and `ui/css/modern-ui.css`: add persistent rain intensity, drying, and rear-wing controls in the existing Settings sheet.
- `engine/physics/index.js` and `tests/physics-architecture.test.mjs`: register and verify the new active road/weather system.

## Surface tagging and limitations

The generated circuit currently tags its existing asphalt road ribbon, gravel runoff ribbons, and grass ground. The system also accepts explicitly tagged wet-asphalt, kerb, and puddle meshes. No artificial kerb geometry or new water artwork was added because those dedicated assets/meshes are not part of the current generated circuit.

Puddles are deterministic physics patches evaluated in world coordinates from the shared circuit seed; they do not currently render as visible water decals. If a future kerb or puddle mesh is added, it must carry `userData.physicsSurface` metadata to participate in wheel sampling.

## Multiplayer and generated-track compatibility

- `map/js/generation/random-track-layout.js` is unchanged from Stage 5.
- Track seed creation, geometry recipe, schema version, and layout fingerprint calculation are unchanged.
- Surface metadata is runtime mesh metadata and does not enter the layout hash.
- Puddle patch locations use the same circuit seed and world coordinates, so their deterministic pattern is reproducible across peers using the same seed.
- Rain and rear-wing values are currently local Settings values; this stage does not add weather-state replication to the multiplayer protocol.
- The existing 1–20 km generated-map range remains supported.

## Preservation checks

The following Stage 5 files were compared byte-for-byte and are unchanged:

- `cars/ferrari/model/ferrari.glb`
- `cars/porsche/model/porsche.glb`
- `cars/ferrari/js/vehicle.js`
- `cars/porsche/js/vehicle.js`
- `map/js/generation/random-track-layout.js`

No external physics engine or build system was introduced.

## Calibration

Aerodynamic drag/downforce coefficients, side-force coefficients, wing-angle ranges, surface grip multipliers, and weather accumulation/drying rates are simulation calibration estimates. They are not represented as certified OEM wind-tunnel data or measured track-condition data.
