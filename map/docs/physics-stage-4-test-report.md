# Physics Stage 4 — Test Report

## Result

**45 automated tests passed, 0 failed.** All 39 JavaScript and ES-module files passed `node --check` syntax validation.

## Test commands

```sh
node --test tests/*.test.mjs

find . -type f \( -name '*.js' -o -name '*.mjs' \) -print0 \
  | while IFS= read -r -d '' file; do node --check "$file" || exit 1; done
```

## Coverage

### Engine and gearbox

- Vehicle-specific RPM torque curves and interpolation.
- Engine inertia response to throttle input.
- Gear-ratio / final-drive relationship between engine RPM and road speed.
- Clutch disengagement, engagement and slip-driven torque transfer.
- Neutral disconnects engine torque from the driven axle.
- Reverse produces reverse wheel torque while crank RPM remains positive.
- Engine-off state produces no drive torque and allows engine RPM to spin down.
- Rev limiter and gear-specific speed limit.
- Engine braking applies negative driven-wheel torque on overrun.
- Porsche sequential downshift rev matching, shift interruption and over-rev protection.
- Stall-risk behaviour in manual/sequential operation and self-managed clutch behaviour for the LaFerrari DCT.

### Ferrari hybrid model

- HY-KERS motor assistance produces additional rear-wheel torque.
- Battery state of charge is tracked while assisting.
- Regenerative braking reduces the friction-brake force request and increases battery state of charge.

### Vehicle-specific transmission integration

- LaFerrari closed-loop simulation shifts through all seven ratios and subsequently decelerates under braking.
- Porsche closed-loop simulation shifts through all six ratios and subsequently decelerates under braking.
- Both vehicles keep engine RPM at or below their configured soft limit during the integration simulations.
- Both configurations use rear-wheel drive; the earlier Stage 2 AWD assertion was corrected for the LaFerrari.
- Default keyboard bindings remain manual H-pattern. Q, Page Up and Page Down are registered for the optional authentic mode; the existing clutch and gear-selection bindings are unchanged.

### Earlier physics regressions

The same test run also reruns the Stage 1–3 timing, four-wheel tyre, friction-ellipse, wheelspin/lock, cornering, sliding recovery, suspension, weight-transfer, kerb and uneven-road tests.

## Browser test limitation

An interactive browser-driving test was attempted with headless Chromium, but the browser process did not complete page navigation in this environment and did not return a usable DOM. Consequently, this report does **not** claim that actual in-browser startup, audio, cockpit indicators, shift controls or handling were visually tested. Those require a manual run of the project in a supported browser.

## Package checks

ZIP integrity is checked separately during packaging with `unzip -t`. No build system or external physics library was added.
