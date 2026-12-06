# Physics Stage 11 — Test Report

## Result

**157/157 automated tests passed** after the final test addition. All existing Stage 1–10 physics, telemetry, race-session, AI and multiplayer-isolation tests were included.

## Endurance coverage

- Endurance starts disabled for both vehicles.
- Enabling the feature applies the selected start-fuel fraction and compound.
- Fuel consumption is driven by measured combustion output power and idle state; vehicle speed alone does not consume fuel.
- Fuel shortage gates positive combustion drive torque while retaining engine braking; refuelling cannot exceed tank capacity.
- Remaining range stays unavailable until measured consumption and travelled distance exist.
- The five tyre compounds produce distinct dry/wet grip profiles.
- Temperature, wear, pressure, wetness and impact tyre damage affect the actual grip multiplier consumed by the per-wheel tyre solver.
- Tyre temperature is advanced by tyre slip/friction work and cooling.
- Tyre pressure changes deterministically with estimated internal gas temperature.
- Wear is deterministic and includes ground-relative travel, so a locked/skidding wheel continues to wear while sliding.
- Replacing tyres resets wear/thermal/pressure state and clears per-wheel collision tyre damage.

## Pit-stop coverage

- Runtime lane and pit-box coordinates are derived from generated route alignment.
- Pit lane generation does not mutate route points, cumulative chainage or route length.
- Pit entry and the 60 km/h limit are detected; overspeed produces brake demand and throttle cut consumed by the live drivetrain path.
- A stationary pit-box stop performs selected refuelling, four-tyre replacement and collision-damage repair, with a service timer and exit state.
- Routes too short for a safe pit-lane segment report no pit lane.
- Pit service settings, compact HUD and local preference persistence are present.
- Multiplayer module has no endurance/pit-state imports or message fields.

## Test totals

| Check | Result |
|---|---:|
| Full automated suite | 157 passed, 0 failed |
| Endurance/pit-stop tests | 17 passed, 0 failed |
| JavaScript syntax checks | 45 passed, 0 failed |
| Archive integrity | Passed |
| Track generator / layout fingerprint changes | None |
| Multiplayer protocol changes | None |

## Limitations

A complete interactive browser driving session was not verified in this environment. Automated tests validate module behaviour, physical inputs, route derivation, UI wiring and multiplayer isolation, but do not certify visual alignment of the pit markings or the final in-browser pit approach. Fuel and tyre calibration parameters are explicitly marked as estimates and require in-game tuning.
