# Physics Stage 7 — Collision Physics and Realistic Damage Test Report

## Result

**Automated regression: 91/91 tests passed.**  
**JavaScript syntax: 38/38 files passed.**  
**Car asset integrity: 109/109 car-side assets compared byte-for-byte unchanged against Stage 6.**

The project ZIP was also checked for archive integrity after packaging.

## Collision implementation coverage

| Area | Verification | Result |
|---|---|---|
| Impact velocity and direction | Reports relative contact velocity and normalized world impact direction | Passed |
| Collision normal | Normalized obstacle-to-vehicle / peer-to-peer contact normal | Passed |
| Impact impulse | Effective mass includes vehicle mass and yaw-inertia moment arm | Passed |
| Momentum response | Closing velocity is reduced by the impulse; separating bodies receive no impulse | Passed |
| Rotation response | Off-centre side impact changes yaw rate | Passed |
| Impact severity | Impact energy and normalized severity are returned | Passed |
| Low-speed contact | A low-energy tap can respond physically without adding damage points | Passed |
| High-speed barrier hit | Swept barrier contact generates impulse and front damage | Passed |
| Front / rear / side damage | Damage is routed to separate front, rear, left and right categories | Passed |
| Per-wheel damage | Suspension, wheel alignment and tyre condition are assigned to affected wheels | Passed |
| Sustained contact | Repeated contact applies physical response where closing velocity exists but does not repeatedly add damage | Passed |
| Re-impact | A separated contact can add damage again after the cooldown | Passed |
| Multiplayer relative impact | Other vehicle velocity and effective mass contribute to local collision response | Passed |
| Traffic-light gantry | Car passes below the elevated crossbar while a ground-level support pole remains collidable | Passed |
| Reset | Damage categories, wheel faults, steering bias, contact ledger and headlight effects are restored | Passed |

## Damage effects verified

The nine tracked categories are front body, rear body, left side, right side, suspension, wheel alignment, tyres, engine and steering.

Damage-derived effects are consumed by the running vehicle simulation:

- Engine damage reduces delivered engine / hybrid drive torque.
- Steering damage reduces steering response; wheel alignment damage adds wheel-specific alignment offsets and steering bias.
- Suspension damage reduces the affected wheel's spring and damping rates.
- Tyre damage reduces affected wheel grip.
- Wheel / suspension / tyre faults increase the existing camera and chassis vibration effect.
- Engine damage activates the existing smoke particles after the configured threshold.
- Front body damage darkens cloned front-lamp materials. Original materials are restored on reset or vehicle replacement.
- The dashboard damage display shows the accumulated damage and a warning strip identifies affected systems.

The original GLB geometry and wheel hierarchy are not deformed or rewritten.

## Collision paths retained and connected

1. Generated circuit corridor boundary (`circuitMap.constrainPosition()`).
2. Registered track-component collision (`resolveRegisteredTrackComponentCollisions()`), including its swept oriented-box checks and vertical overlap filtering.
3. Multiplayer car collision using the existing vehicle-specific polygon outlines and swept movement checks. Remote cars remain network-state driven; the local vehicle uses the received remote speed / heading for relative collision velocity.

No fixed collision speed multipliers remain in these paths. Impulse response updates the local vehicle's body velocity and yaw rate.

## Contact and damage thresholds

- Contact damage is recorded once per contact episode, not on every physics tick while a vehicle remains in contact.
- A re-impact requires a new contact episode and the default 0.32 second cooldown to have elapsed.
- The default minimum damage threshold is 450 J. Low-energy taps may still generate a physical impulse but do not add damage points.
- Damage points rise with impact energy using a saturating curve and the category values are individually capped.
- The severity reference is 180 kJ by default and can be overridden by a vehicle configuration.

These are simulation/gameplay calibration values, not real crash-certification thresholds.

## Regression coverage

The 90 tests include the Stage 1–6 regression suites for fixed-step timing, four-wheel tyre dynamics, suspension and weight transfer, engine / gearbox, braking / ABS / TC / differential, aerodynamics, road surfaces and weather, plus 19 Stage 7 collision-specific tests.

Command used:

```sh
node --test --experimental-default-type=module tests/*.test.mjs
```

Syntax command used:

```sh
find . -type f -name '*.js' -print0 | while IFS= read -r -d '' file; do
  node --experimental-default-type=module --check "$file"
done
```

## Browser validation limitation

A local HTTP server was started and Chromium headless was asked to load the project with `--dump-dom`. Chromium did not return a DOM before the 18-second execution limit, so interactive driving, material appearance and multiplayer live-session behaviour were not visually verified in this environment. The automated physics and source integration tests passed; manual browser testing is still required.
