/**
 * Small first-order engine thermal estimate used for cockpit warnings and audio.
 * All calibration values are simulator estimates, not OEM coolant data.
 */
const finite = (value, fallback = 0) => Number.isFinite(value) ? value : fallback;
const clamp = (value, minimum, maximum) => Math.min(maximum, Math.max(minimum, value));

export function createEngineThermalState(vehicleConfig, initial = {}) {
  const spec = vehicleConfig?.powertrain?.engine?.thermal || {};
  const ambient = finite(spec.ambientTemperatureC, 25);
  const temperatureC = clamp(finite(initial.temperatureC, finite(spec.initialTemperatureC, ambient + 45)), ambient - 5, 180);
  return {
    temperatureC,
    ambientTemperatureC: ambient,
    heatInputW: 0,
    coolingPowerW: 0,
    warning: false,
    critical: false,
    estimateOnly: true
  };
}

export function stepEngineThermal(state, input = {}, vehicleConfig, dtSeconds = 1 / 120) {
  if (!state || !vehicleConfig) return state;
  const spec = vehicleConfig.powertrain?.engine?.thermal || {};
  const dt = clamp(finite(dtSeconds, 0), 0, 0.05);
  if (dt <= 0) return state;

  const combustionPowerW = Math.max(0, finite(input.combustionPowerW));
  const running = input.engineRunning === true;
  const speedMps = Math.max(0, finite(input.speedMps));
  const heatFraction = clamp(finite(spec.combustionHeatFraction, 0.2), 0, 0.5);
  const idleHeatW = running ? Math.max(0, finite(spec.idleHeatPowerW, 2400)) : 0;
  const heatInputW = running ? combustionPowerW * heatFraction + idleHeatW : 0;
  const temperatureDelta = Math.max(0, state.temperatureC - state.ambientTemperatureC);
  const baseCooling = Math.max(0, finite(spec.baseCoolingWPerC, 150)) * temperatureDelta;
  const airflowCooling = Math.max(0, finite(spec.airflowCoolingWPerC, 650))
    * Math.sqrt(speedMps / 30) * temperatureDelta;
  const coolingPowerW = baseCooling + airflowCooling;
  const thermalCapacity = Math.max(1000, finite(spec.thermalCapacityJPerC, 200000));
  state.temperatureC = clamp(
    state.temperatureC + (heatInputW - coolingPowerW) / thermalCapacity * dt,
    state.ambientTemperatureC - 2,
    180
  );
  state.heatInputW = heatInputW;
  state.coolingPowerW = coolingPowerW;
  state.warning = state.temperatureC >= finite(spec.warningTemperatureC, 112);
  state.critical = state.temperatureC >= finite(spec.criticalTemperatureC, 125);
  return state;
}
