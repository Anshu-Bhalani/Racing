import { appMarkup } from './markup.js';
import { PHYSICS_TEST_SCENARIOS, runPhysicsTestScenario, runPhysicsTestComparison, runDryWetComparison } from '../../engine/physics/testing.js';
import ferrariPhysicsConfig from '../../cars/ferrari/js/physics-config.js';
import porschePhysicsConfig from '../../cars/porsche/js/physics-config.js';
import { initTrackMap } from '../../map/js/navigation/minimap.js';
import {
  DEFAULT_KEYBOARD_BINDINGS, KEYBOARD_BINDING_GROUPS,
  formatKeyboardCode, getKeyboardBindings, isBindableKeyboardEvent, saveKeyboardBindings
} from './keyboard-bindings.js';

/* --------------------------------------------------------------------------
   Mount
   -------------------------------------------------------------------------- */
const root = document.createElement('div');
root.id = 'app-root';
document.body.append(root);
root.innerHTML = appMarkup;

const $ = id => document.getElementById(id);
const app = root.querySelector('.app');

/* The Home screen's Test card opens a standalone, car-free component viewer.
   It is intentionally lazy-loaded so normal driving sessions do not pay the
   viewer's renderer / OrbitControls setup cost. */
let trackComponentsViewer = null;
let trackComponentsLoading = false;
const trackComponentsButton = root.querySelector('[data-track-components]');
trackComponentsButton?.addEventListener('click', async () => {
  if (trackComponentsLoading || trackComponentsViewer?.isOpen()) return;
  trackComponentsLoading = true;
  trackComponentsButton.disabled = true;
  try {
    if (!trackComponentsViewer) {
      const { initTrackComponentsViewer } = await import('../../map/js/rendering/track-components-viewer.js');
      trackComponentsViewer = initTrackComponentsViewer(root);
    }
    trackComponentsViewer.open();
  } catch (error) {
    trackComponentsViewer?.close();
    console.error('Could not open Track Components Viewer:', error);
    window.alert(`Track Components Viewer could not start. ${error?.message || error}`);
  } finally {
    trackComponentsLoading = false;
    trackComponentsButton.disabled = false;
  }
});

/* --------------------------------------------------------------------------
   Settings sheet
   -------------------------------------------------------------------------- */
const toolsPanel = $('toolsPanel');
const scrim = $('sheetScrim');
let trackMapUI = null;

function setToolsOpen(open) {
  // Keep the Settings entry point consistent: it is available from the
  // mini-map only, never while the expanded full-map view is active.
  if (open && trackMapUI?.isExpanded?.()) return;
  toolsPanel.classList.toggle('is-open', open);
  scrim.hidden = !open;
  if (open) $('toolsClose').focus({ preventScroll: true });
}
trackMapUI = initTrackMap({ onLongPress: () => {
  setToolsOpen(true);
  requestAnimationFrame(() => $('keyboardControlsGroup')?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
} });

/* --------------------------------------------------------------------------
   Customisable PC keyboard controls
   -------------------------------------------------------------------------- */
const keyboardBindingsList = $('keyboardBindingsList');
const keyboardBindingStatus = $('keyboardBindingStatus');
let listeningForBinding = null;

// PC shortcut: Ctrl+Tab opens the Settings sheet from any simulator view.
// Collapse the full-track map first because Settings is hosted from the
// mini-map state. Capture this before driving and key-rebinding listeners so
// the shortcut can never also shift a gear or steer the car.
window.addEventListener('keydown', event => {
  if (!event.ctrlKey || event.altKey || event.metaKey || event.shiftKey || event.code !== 'Tab') return;

  event.preventDefault();
  event.stopImmediatePropagation();
  if (listeningForBinding) {
    listeningForBinding = null;
    renderKeyboardBindings();
    setKeyboardBindingStatus('Key change cancelled. Settings opened.');
  }
  trackMapUI?.setExpanded?.(false);
  setToolsOpen(true);
}, { capture: true, passive: false });

function setKeyboardBindingStatus(message, state = '') {
  if (!keyboardBindingStatus) return;
  keyboardBindingStatus.textContent = message;
  keyboardBindingStatus.dataset.state = state;
}

function renderKeyboardBindings() {
  if (!keyboardBindingsList) return;
  const bindings = getKeyboardBindings();
  keyboardBindingsList.replaceChildren();
  for (const group of KEYBOARD_BINDING_GROUPS) {
    const section = document.createElement('section');
    section.className = 'keybind-group';
    const heading = document.createElement('h4');
    heading.textContent = group.title;
    section.append(heading);
    for (const [action, label] of group.actions) {
      const row = document.createElement('div');
      row.className = 'keybind-row';
      const name = document.createElement('span');
      name.className = 'keybind-label';
      name.textContent = label;
      const button = document.createElement('button');
      button.type = 'button';
      button.className = `keybind-key${listeningForBinding === action ? ' is-listening' : ''}`;
      button.dataset.keybindAction = action;
      button.textContent = listeningForBinding === action ? 'PRESS KEY…' : formatKeyboardCode(bindings[action]);
      button.setAttribute('aria-label', `Change ${label} key. Current key ${formatKeyboardCode(bindings[action])}`);
      row.append(name, button);
      section.append(row);
    }
    keyboardBindingsList.append(section);
  }
}

keyboardBindingsList?.addEventListener('click', event => {
  const button = event.target.closest('[data-keybind-action]');
  if (!button) return;
  listeningForBinding = button.dataset.keybindAction;
  renderKeyboardBindings();
  setKeyboardBindingStatus('Press the key you want to assign. Press Escape to cancel.');
  keyboardBindingsList.querySelector(`[data-keybind-action="${listeningForBinding}"]`)?.focus({ preventScroll: true });
});

// Capture before the driving engine sees the key, so rebinding never moves the car.
window.addEventListener('keydown', event => {
  if (!listeningForBinding) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  if (event.code === 'Escape') {
    listeningForBinding = null;
    renderKeyboardBindings();
    setKeyboardBindingStatus('Key change cancelled.');
    return;
  }
  if (!isBindableKeyboardEvent(event)) {
    setKeyboardBindingStatus('That key is reserved by the browser or by the alternate arrow-key controls. Choose another key.', 'error');
    return;
  }
  const bindings = getKeyboardBindings();
  const conflict = Object.entries(bindings).find(([action, code]) => action !== listeningForBinding && code === event.code);
  if (conflict) {
    const conflictLabel = KEYBOARD_BINDING_GROUPS.flatMap(group => group.actions).find(([action]) => action === conflict[0])?.[1] || conflict[0];
    setKeyboardBindingStatus(`${formatKeyboardCode(event.code)} is already assigned to ${conflictLabel}. Choose another key.`, 'error');
    return;
  }
  try {
    saveKeyboardBindings({ ...bindings, [listeningForBinding]: event.code });
    listeningForBinding = null;
    renderKeyboardBindings();
    setKeyboardBindingStatus('Keyboard layout saved on this device.', 'success');
  } catch (error) {
    setKeyboardBindingStatus(error.message || 'Could not save this key.', 'error');
  }
}, true);

$('resetKeyboardBindings')?.addEventListener('click', () => {
  listeningForBinding = null;
  try {
    saveKeyboardBindings(DEFAULT_KEYBOARD_BINDINGS);
    renderKeyboardBindings();
    setKeyboardBindingStatus('Default PC controls restored.', 'success');
  } catch (error) {
    setKeyboardBindingStatus(error.message || 'Could not restore defaults.', 'error');
  }
});

renderKeyboardBindings();
$('toolsClose').addEventListener('click', () => setToolsOpen(false));
scrim.addEventListener('click', () => setToolsOpen(false));
$('returnHome').addEventListener('click', () => setToolsOpen(false), true);

/* Driver-assistance preferences are shared with the physics loop through the
   native controls. Persist them locally without adding new key bindings. */
const driverAssistSettingIds = ['absLevel', 'tcLevel', 'stabilityControl', 'brakeBalance'];
const driverAssistStatus = $('driverAssistStatus');
const driverAssistStorageKey = 'ferrari-porsche-driver-assists-v1';
function updateDriverAssistSummary() {
  if (!driverAssistStatus) return;
  const abs = Number($('absLevel')?.value ?? 3);
  const tc = Number($('tcLevel')?.value ?? 3);
  const stability = $('stabilityControl')?.value === 'on' ? 'ON' : 'OFF';
  const balance = $('brakeBalance')?.value || 'vehicle';
  driverAssistStatus.textContent = `ABS ${abs === 0 ? 'OFF' : abs} · TC ${tc === 0 ? 'OFF' : tc} · Stability ${stability} · ${balance === 'vehicle' ? 'Vehicle brake balance' : `${balance}% front`}`;
}
try {
  const savedAssistSettings = JSON.parse(localStorage.getItem(driverAssistStorageKey) || '{}');
  for (const id of driverAssistSettingIds) {
    const control = $(id);
    const savedValue = savedAssistSettings?.[id];
    if (control && savedValue !== undefined && [...control.options].some(option => option.value === String(savedValue))) {
      control.value = String(savedValue);
    }
  }
} catch (error) {
  console.warn('Driver-assistance preferences could not be restored:', error);
}
for (const id of driverAssistSettingIds) {
  $(id)?.addEventListener('change', () => {
    const settings = Object.fromEntries(driverAssistSettingIds.map(key => [key, $(key)?.value]));
    try { localStorage.setItem(driverAssistStorageKey, JSON.stringify(settings)); } catch (error) {
      console.warn('Driver-assistance preferences could not be saved:', error);
    }
    updateDriverAssistSummary();
  });
}
updateDriverAssistSummary();

/* Weather and aerodynamic tuning are read by the fixed-step physics engine. */
const environmentSettingIds = ['rainIntensity', 'rearWingAdjustment', 'weatherDrying'];
const environmentStorageKey = 'ferrari-porsche-environment-settings-v1';
const environmentStatus = $('environmentSettingsStatus');
function updateEnvironmentSummary() {
  const rain = Number($('rainIntensity')?.value ?? 0);
  const wing = Number($('rearWingAdjustment')?.value ?? 50);
  const drying = $('weatherDrying')?.checked !== false;
  if ($('rainIntensityValue')) $('rainIntensityValue').textContent = `${rain}%`;
  if ($('rearWingValue')) $('rearWingValue').textContent = `${wing}%`;
  if (environmentStatus) {
    const weather = rain === 0 ? 'Rain off · track may still be wet' : rain < 35 ? 'Light rain' : rain < 70 ? 'Rain' : 'Heavy rain';
    environmentStatus.textContent = `${weather} · Rear wing ${wing}% · Drying ${drying ? 'ON' : 'OFF'}`;
  }
}
try {
  const savedEnvironmentSettings = JSON.parse(localStorage.getItem(environmentStorageKey) || '{}');
  for (const id of environmentSettingIds) {
    const control = $(id);
    const savedValue = savedEnvironmentSettings?.[id];
    if (!control || savedValue === undefined) continue;
    if (control.type === 'checkbox') control.checked = Boolean(savedValue);
    else if (Number.isFinite(Number(savedValue))) control.value = String(savedValue);
  }
} catch (error) {
  console.warn('Weather/aerodynamic preferences could not be restored:', error);
}
function saveEnvironmentSettings() {
  const settings = {
    rainIntensity: $('rainIntensity')?.value ?? '0',
    rearWingAdjustment: $('rearWingAdjustment')?.value ?? '50',
    weatherDrying: $('weatherDrying')?.checked !== false
  };
  try { localStorage.setItem(environmentStorageKey, JSON.stringify(settings)); } catch (error) {
    console.warn('Weather/aerodynamic preferences could not be saved:', error);
  }
  updateEnvironmentSummary();
}
for (const id of environmentSettingIds) {
  const control = $(id);
  control?.addEventListener('input', updateEnvironmentSummary);
  control?.addEventListener('change', saveEnvironmentSettings);
}
updateEnvironmentSummary();

/* Optional endurance preferences are consumed only by local solo sessions. */
const enduranceSettingIds = ['enduranceEnabled', 'enduranceTyreCompound', 'enduranceStartingFuel', 'pitChangeTyres', 'pitRefuel', 'pitRepair'];
const enduranceStorageKey = 'ferrari-porsche-endurance-settings-v1';
const enduranceStatus = $('enduranceSettingsStatus');
function updateEnduranceSummary() {
  const enabled = $('enduranceEnabled')?.checked === true;
  const compound = $('enduranceTyreCompound')?.selectedOptions?.[0]?.textContent?.split(' · ')[0] || 'Medium';
  const fuel = Number($('enduranceStartingFuel')?.value ?? 100);
  const services = [
    $('pitChangeTyres')?.checked ? 'TYRES' : '',
    $('pitRefuel')?.checked ? 'FUEL' : '',
    $('pitRepair')?.checked ? 'REPAIRS' : ''
  ].filter(Boolean);
  if (enduranceStatus) enduranceStatus.textContent = enabled
    ? `ENDURANCE ON · ${compound.toUpperCase()} · START ${fuel}% · PIT: ${services.join(' / ') || 'NO SERVICE'}`
    : 'Endurance disabled · Normal driving unchanged';
}
try {
  const savedEndurance = JSON.parse(localStorage.getItem(enduranceStorageKey) || '{}');
  for (const id of enduranceSettingIds) {
    const control = $(id);
    const value = savedEndurance?.[id];
    if (!control || value === undefined) continue;
    if (control.type === 'checkbox') control.checked = Boolean(value);
    else if ([...control.options].some(option => option.value === String(value))) control.value = String(value);
  }
} catch (error) {
  console.warn('Endurance preferences could not be restored:', error);
}
function saveEnduranceSettings() {
  const settings = Object.fromEntries(enduranceSettingIds.map(id => {
    const control = $(id);
    return [id, control?.type === 'checkbox' ? control.checked : control?.value];
  }));
  try { localStorage.setItem(enduranceStorageKey, JSON.stringify(settings)); } catch (error) {
    console.warn('Endurance preferences could not be saved:', error);
  }
  updateEnduranceSummary();
}
for (const id of enduranceSettingIds) {
  $(id)?.addEventListener('change', saveEnduranceSettings);
}
updateEnduranceSummary();

/* Cockpit lighting and feedback preferences are stored independently from
   driving controls. The engine applies haptics only on supported touch devices. */
const cockpitFeedbackSettingIds = ['feedbackIntensity', 'mobileHaptics'];
const cockpitFeedbackStorageKey = 'fp-cockpit-feedback-settings-v1';
const cockpitFeedbackStatus = $('cockpitFeedbackStatus');
function updateCockpitFeedbackSummary() {
  const intensity = Number($('feedbackIntensity')?.value ?? 70);
  const haptics = $('mobileHaptics')?.checked !== false;
  const output = $('feedbackIntensityValue');
  if (output) output.textContent = `${intensity}%`;
  if (cockpitFeedbackStatus) cockpitFeedbackStatus.textContent = `Headlights and model-supported wipers are controlled above · Feedback ${intensity}% · Mobile haptics ${haptics ? 'ON' : 'OFF'}`;
}
try {
  const saved = JSON.parse(localStorage.getItem(cockpitFeedbackStorageKey) || '{}');
  for (const id of cockpitFeedbackSettingIds) {
    const control = $(id);
    if (!control || saved[id] === undefined) continue;
    if (control.type === 'checkbox') control.checked = Boolean(saved[id]);
    else if (Number.isFinite(Number(saved[id]))) control.value = String(Math.max(0, Math.min(100, Number(saved[id]))));
  }
} catch (error) {
  console.warn('Cockpit feedback preferences could not be restored:', error);
}
function saveCockpitFeedbackSettings() {
  const values = {
    feedbackIntensity: $('feedbackIntensity')?.value ?? '70',
    mobileHaptics: $('mobileHaptics')?.checked !== false
  };
  try { localStorage.setItem(cockpitFeedbackStorageKey, JSON.stringify(values)); } catch (error) {
    console.warn('Cockpit feedback preferences could not be saved:', error);
  }
  updateCockpitFeedbackSummary();
}
for (const id of cockpitFeedbackSettingIds) {
  $(id)?.addEventListener('input', updateCockpitFeedbackSummary);
  $(id)?.addEventListener('change', saveCockpitFeedbackSettings);
}
updateCockpitFeedbackSummary();

/* --------------------------------------------------------------------------
   Dedicated physics laboratory. Scenario runs use isolated copies of the
   production powertrain and vehicle-dynamics modules; they never touch the
   live player state and are blocked during multiplayer sessions.
   -------------------------------------------------------------------------- */
const physicsTestingOverlay = $('physicsTestingOverlay');
const physicsTestScenario = $('physicsTestScenario');
const physicsTestVehicle = $('physicsTestVehicle');
const physicsTestStatus = $('physicsTestStatus');
const physicsTestResultRows = $('physicsTestResultRows');
const physicsTestHistory = $('physicsTestHistory');
const physicsDeveloperSection = $('physicsDeveloperSection');
const physicsResultsStorageKey = 'fp-physics-test-results-v1';
const physicsDevEnabled = new URLSearchParams(window.location.search).get('physicsDev') === '1';
let currentPhysicsTestResults = [];
let latestLivePhysicsTelemetry = null;
if (physicsTestScenario && PHYSICS_TEST_SCENARIOS.length) {
  const selectedScenario = physicsTestScenario.value;
  physicsTestScenario.replaceChildren(...PHYSICS_TEST_SCENARIOS.map(scenario => {
    const option = document.createElement('option');
    option.value = scenario.id;
    option.textContent = scenario.label;
    option.title = scenario.description;
    return option;
  }));
  if (PHYSICS_TEST_SCENARIOS.some(scenario => scenario.id === selectedScenario)) physicsTestScenario.value = selectedScenario;
}

if (physicsDevEnabled && physicsDeveloperSection) physicsDeveloperSection.hidden = false;

const physicsNumber = (value, digits = 2, suffix = '') => Number.isFinite(value) ? `${value.toFixed(digits)}${suffix}` : '—';
function setPhysicsTestStatus(message, state = '') {
  if (!physicsTestStatus) return;
  physicsTestStatus.textContent = message;
  physicsTestStatus.dataset.state = state;
}
function openPhysicsTesting() {
  if (app.dataset.mode === 'multiplayer') {
    setPhysicsTestStatus('Physics Testing is disabled during multiplayer gameplay. Leave the online room and use Solo Driving.', 'warning');
    return;
  }
  setToolsOpen(false);
  physicsTestingOverlay.hidden = false;
  $('closePhysicsTesting')?.focus({ preventScroll: true });
  renderPhysicsHistory();
  if (latestLivePhysicsTelemetry) renderLivePhysicsTelemetry(latestLivePhysicsTelemetry);
}
function closePhysicsTesting() {
  physicsTestingOverlay.hidden = true;
  $('openPhysicsTesting')?.focus({ preventScroll: true });
}
$('openPhysicsTesting')?.addEventListener('click', openPhysicsTesting);
$('closePhysicsTesting')?.addEventListener('click', closePhysicsTesting);

function renderLivePhysicsTelemetry(snapshot) {
  if (!snapshot) return;
  const values = {
    ptSpeed: physicsNumber(snapshot.speedKmh, 1, ' km/h'),
    ptRpm: `${Math.round(snapshot.engineRPM).toLocaleString()} rpm`,
    ptGear: snapshot.gear < 0 ? 'R' : snapshot.gear === 0 ? 'N' : String(snapshot.gear),
    ptTorque: physicsNumber(snapshot.engineTorqueNm, 0, ' Nm'),
    ptThrottle: physicsNumber(snapshot.throttlePct, 0, '%'),
    ptBrakePressure: physicsNumber(snapshot.brakePressureAverageBar, 1, ' bar'),
    ptClutch: physicsNumber(snapshot.clutchPositionPct, 0, '%'),
    ptSteering: physicsNumber(snapshot.steeringAngleDeg, 1, '°'),
    ptLongG: physicsNumber(snapshot.longitudinalG, 2, ' g'),
    ptLatG: physicsNumber(snapshot.lateralG, 2, ' g'),
    ptDownforce: physicsNumber(snapshot.aerodynamicDownforceN / 1000, 2, ' kN'),
    ptDamage: physicsNumber(snapshot.damagePct, 1, '%')
  };
  for (const [id, value] of Object.entries(values)) if ($(id)) $(id).textContent = value;
  $('physicsLiveModel').textContent = `${snapshot.modelId === 'porsche992' ? 'PORSCHE 992 GT3 R' : 'FERRARI LAFERRARI'} · LIVE`;
  $('ptBatteryCard').hidden = snapshot.batteryChargePct === null;
  if (snapshot.batteryChargePct !== null) $('ptBattery').textContent = physicsNumber(snapshot.batteryChargePct, 1, '%');
  const wheelRows = (snapshot.wheels || []).map(wheel => `<tr><td>${wheel.name}</td><td>${physicsNumber(wheel.speedKmh, 1)} km/h</td><td>${physicsNumber(wheel.longitudinalSlipRatio, 3)}</td><td>${physicsNumber(wheel.slipAngleDeg, 1)}°</td><td>${physicsNumber(wheel.longitudinalForceN / 1000, 2)} / ${physicsNumber(wheel.lateralForceN / 1000, 2)} kN</td><td>${physicsNumber(wheel.tyreTemperatureC, 1)}</td><td>${physicsNumber(wheel.brakeTemperatureC, 1)}</td><td>${physicsNumber(wheel.suspensionCompressionMm, 1)}</td></tr>`).join('');
  $('physicsWheelRows').innerHTML = wheelRows || '<tr><td colspan="8">No telemetry samples yet</td></tr>';
  if (physicsDevEnabled && snapshot.diagnostics) {
    const diagnostic = snapshot.diagnostics;
    $('physicsDiagnosticStatus').textContent = String(diagnostic.status || 'waiting').toUpperCase();
    $('physicsDiagnosticStatus').dataset.state = diagnostic.status || 'waiting';
    $('ptDiagInvalid').textContent = diagnostic.counters?.invalidValues ?? 0;
    $('ptDiagWarnings').textContent = diagnostic.counters?.warnings ?? 0;
    $('ptDiagOverruns').textContent = diagnostic.counters?.performanceOverruns ?? 0;
    $('ptDiagCost').textContent = physicsNumber(diagnostic.maximumStepCostMs, 2, ' ms');
    $('physicsDiagnosticDetails').textContent = JSON.stringify({
      latest: { invalidValues: diagnostic.invalidValues, warnings: diagnostic.warnings, stepCostMs: diagnostic.stepCostMs, dtSeconds: diagnostic.dtSeconds },
      counters: diagnostic.counters
    }, null, 2);
  }
}
window.addEventListener('simulator:physics-telemetry', event => {
  latestLivePhysicsTelemetry = event.detail || null;
  if (!physicsTestingOverlay.hidden) renderLivePhysicsTelemetry(latestLivePhysicsTelemetry);
});

function compactPhysicsResult(result) {
  return {
    scenarioId: result.scenarioId,
    scenarioLabel: result.scenarioLabel,
    modelId: result.modelId,
    vehicleName: result.vehicleName,
    surfaceCondition: result.surfaceCondition,
    wheelLayoutSource: result.wheelLayoutSource,
    wheelbaseUsedM: result.wheelbaseUsedM,
    accelerationTimeSeconds: result.accelerationTimeSeconds,
    brakingDistanceM: result.brakingDistanceM,
    maximumSpeedKmh: result.maximumSpeedKmh,
    maximumLateralG: result.maximumLateralG,
    maximumLongitudinalG: result.maximumLongitudinalG,
    maximumTyreSlip: result.maximumTyreSlip,
    maximumSlipAngleDeg: result.maximumSlipAngleDeg,
    maximumSuspensionTravelMm: result.maximumSuspensionTravelMm,
    maximumDownforceN: result.maximumDownforceN,
    durationSeconds: result.durationSeconds,
    distanceM: result.distanceM,
    finalSpeedKmh: result.finalSpeedKmh,
    finalEngineRPM: result.finalEngineRPM,
    finalGear: result.finalGear,
    finalBatteryChargePct: result.finalBatteryChargePct,
    steps: result.steps,
    savedAt: new Date().toISOString()
  };
}
function formatResultCell(value, digits = 2, suffix = '') {
  return Number.isFinite(value) ? `${value.toFixed(digits)}${suffix}` : '—';
}
function renderPhysicsTestResults(results) {
  currentPhysicsTestResults = results.map(compactPhysicsResult);
  if (!physicsTestResultRows) return;
  physicsTestResultRows.innerHTML = results.map(result => `<tr><td>${result.scenarioLabel}</td><td>${result.vehicleName}<br><small>${result.surfaceCondition} · ${result.wheelLayoutSource === 'loaded-model-wheel-rigs' ? 'loaded wheel rig' : 'config geometry'}</small></td><td>${formatResultCell(result.accelerationTimeSeconds, 3, ' s')}</td><td>${formatResultCell(result.brakingDistanceM, 2, ' m')}</td><td>${formatResultCell(result.maximumSpeedKmh, 1, ' km/h')}</td><td>${formatResultCell(result.maximumLateralG, 2, ' g')}</td><td>${formatResultCell(result.maximumLongitudinalG, 2, ' g')}</td><td>${formatResultCell(result.maximumTyreSlip, 3)}</td><td>${formatResultCell(result.maximumSlipAngleDeg, 1, '°')}</td><td>${formatResultCell(result.maximumSuspensionTravelMm, 1, ' mm')}</td><td>${formatResultCell(result.durationSeconds, 2, ' s')}</td></tr>`).join('') || '<tr><td colspan="11">No test results yet</td></tr>'; 
}
function canRunLocalPhysicsTests() {
  if (app.dataset.mode !== 'multiplayer') return true;
  setPhysicsTestStatus('Physics test runs are local-only and cannot run during multiplayer sessions.', 'warning');
  return false;
}
function liveWheelPositionsFor(modelId) {
  const positions = latestLivePhysicsTelemetry?.modelId === modelId
    ? latestLivePhysicsTelemetry.wheelPositionsM
    : null;
  return Array.isArray(positions) && positions.length === 4 ? positions : null;
}

function runPhysicsTests(results, label) {
  if (app.dataset.mode === 'multiplayer') {
    setPhysicsTestStatus('Physics test runs are local-only and cannot run during multiplayer sessions.', 'warning');
    return;
  }
  if (!Array.isArray(results) || !results.length) {
    setPhysicsTestStatus('No scenario results were produced.', 'error');
    return;
  }
  renderPhysicsTestResults(results);
  const summary = results.map(result => `${result.vehicleName}: ${result.accelerationTimeSeconds !== null ? `0–100 ${result.accelerationTimeSeconds.toFixed(2)} s` : result.brakingDistanceM !== null ? `stop ${result.brakingDistanceM.toFixed(2)} m` : `max ${result.maximumSpeedKmh.toFixed(1)} km/h`}`).join(' · ');
  setPhysicsTestStatus(`${label} complete · ${results.reduce((sum, result) => sum + result.steps, 0).toLocaleString()} fixed physics steps · ${summary}`, 'success');
}
$('runPhysicsTest')?.addEventListener('click', () => {
  if (!canRunLocalPhysicsTests()) return;
  try {
    const scenarioId = physicsTestScenario.value;
    const modelId = physicsTestVehicle.value;
    const config = modelId === 'porsche992' ? porschePhysicsConfig : ferrariPhysicsConfig;
    const results = scenarioId === 'dry-wet'
      ? runDryWetComparison({ modelId, vehicleConfig: config, wheelPositionsM: liveWheelPositionsFor(modelId) })
      : [runPhysicsTestScenario({ scenarioId, modelId, vehicleConfig: config, wheelPositionsM: liveWheelPositionsFor(modelId) })];
    runPhysicsTests(results, 'Scenario');
  } catch (error) {
    console.error('Physics scenario failed:', error);
    setPhysicsTestStatus(`Scenario failed: ${error.message || error}`, 'error');
  }
});
$('comparePhysicsCars')?.addEventListener('click', () => {
  if (!canRunLocalPhysicsTests()) return;
  try {
    const scenarioId = physicsTestScenario.value;
    const results = scenarioId === 'dry-wet'
      ? [
          ...runDryWetComparison({ modelId: 'laferrari', vehicleConfig: ferrariPhysicsConfig, wheelPositionsM: liveWheelPositionsFor('laferrari') }),
          ...runDryWetComparison({ modelId: 'porsche992', vehicleConfig: porschePhysicsConfig, wheelPositionsM: liveWheelPositionsFor('porsche992') })
        ]
      : runPhysicsTestComparison({ scenarioId, ferrariConfig: ferrariPhysicsConfig, porscheConfig: porschePhysicsConfig, wheelPositionsByModel: { laferrari: liveWheelPositionsFor('laferrari'), porsche992: liveWheelPositionsFor('porsche992') } });
    runPhysicsTests(results, 'Vehicle comparison');
  } catch (error) {
    console.error('Physics comparison failed:', error);
    setPhysicsTestStatus(`Comparison failed: ${error.message || error}`, 'error');
  }
});
$('compareDryWet')?.addEventListener('click', () => {
  if (!canRunLocalPhysicsTests()) return;
  try {
    const modelId = physicsTestVehicle.value;
    const config = modelId === 'porsche992' ? porschePhysicsConfig : ferrariPhysicsConfig;
    runPhysicsTests(runDryWetComparison({ modelId, vehicleConfig: config, wheelPositionsM: liveWheelPositionsFor(modelId) }), 'Dry / wet comparison');
  } catch (error) {
    console.error('Dry/wet comparison failed:', error);
    setPhysicsTestStatus(`Dry/wet comparison failed: ${error.message || error}`, 'error');
  }
});
function loadSavedPhysicsResults() {
  try {
    const stored = JSON.parse(localStorage.getItem(physicsResultsStorageKey) || '[]');
    return Array.isArray(stored) ? stored.slice(-40) : [];
  } catch { return []; }
}
function renderPhysicsHistory() {
  const results = loadSavedPhysicsResults();
  physicsTestHistory.replaceChildren();
  if (!results.length) {
    physicsTestHistory.textContent = 'No saved runs.';
    return;
  }
  for (const result of [...results].reverse()) {
    const row = document.createElement('div');
    row.className = 'physics-history-row';
    const title = document.createElement('b');
    title.textContent = `${result.scenarioLabel} · ${result.vehicleName}`;
    const metric = document.createElement('span');
    metric.textContent = Number.isFinite(result.accelerationTimeSeconds) ? `${result.accelerationTimeSeconds.toFixed(2)} s` : Number.isFinite(result.brakingDistanceM) ? `${result.brakingDistanceM.toFixed(1)} m` : `${result.maximumLateralG.toFixed(2)} g lat`;
    const date = document.createElement('time');
    date.textContent = new Date(result.savedAt).toLocaleString();
    row.append(title, metric, date);
    physicsTestHistory.append(row);
  }
}
$('savePhysicsResults')?.addEventListener('click', () => {
  if (!currentPhysicsTestResults.length) {
    setPhysicsTestStatus('Run a scenario before saving results.', 'warning');
    return;
  }
  const stored = [...loadSavedPhysicsResults(), ...currentPhysicsTestResults].slice(-40);
  try {
    localStorage.setItem(physicsResultsStorageKey, JSON.stringify(stored));
    renderPhysicsHistory();
    setPhysicsTestStatus(`${currentPhysicsTestResults.length} result${currentPhysicsTestResults.length === 1 ? '' : 's'} saved locally on this device.`, 'success');
  } catch (error) {
    setPhysicsTestStatus(`Could not save local results: ${error.message || error}`, 'error');
  }
});
$('clearPhysicsResults')?.addEventListener('click', () => {
  try {
    localStorage.removeItem(physicsResultsStorageKey);
    renderPhysicsHistory();
    setPhysicsTestStatus('Saved local test history cleared.', 'success');
  } catch (error) {
    setPhysicsTestStatus(`Could not clear local history: ${error.message || error}`, 'error');
  }
});

 document.addEventListener('keydown', e => {
  if (e.key === 'Escape') {
    if (!physicsTestingOverlay.hidden) closePhysicsTesting();
    setToolsOpen(false);
    trackMapUI.setExpanded(false);
  }
});

/* --------------------------------------------------------------------------
   Car picker (home chips + header select stay in sync)
   -------------------------------------------------------------------------- */
const carSelector = $('carSelector');
const chips = [...root.querySelectorAll('[data-car-pick]')];

function syncCar() {
  const id = carSelector.value;
  app.dataset.car = id;
  chips.forEach(chip => chip.setAttribute('aria-checked', String(chip.dataset.carPick === id)));
}
chips.forEach(chip => chip.addEventListener('click', () => {
  if (carSelector.disabled || carSelector.value === chip.dataset.carPick) return;
  carSelector.value = chip.dataset.carPick;
  carSelector.dispatchEvent(new Event('change', { bubbles: true }));
  syncCar();
}));
carSelector.addEventListener('change', syncCar);
syncCar();

/* --------------------------------------------------------------------------
   Collapsible on-screen controls + keep --dock-h in sync for HUD layout
   -------------------------------------------------------------------------- */
const dock = $('dock');
const dockToggle = $('dockToggle');
dockToggle.addEventListener('click', () => {
  const hidden = app.classList.toggle('dock-collapsed');
  dockToggle.setAttribute('aria-expanded', String(!hidden));
  dockToggle.setAttribute('aria-label', hidden ? 'Show on-screen controls' : 'Hide on-screen controls');
});
const setDockHeight = () => app.style.setProperty('--dock-h', `${dock.offsetHeight}px`);
if ('ResizeObserver' in window) new ResizeObserver(setDockHeight).observe(dock);
window.addEventListener('resize', setDockHeight);
setDockHeight();

/* --------------------------------------------------------------------------
   Customisable PC interface controls
   -------------------------------------------------------------------------- */
window.addEventListener('keydown', event => {
  if (event.repeat || event.defaultPrevented || listeningForBinding) return;
  if (!['test', 'open-world', 'multiplayer'].includes(app.dataset.mode) || toolsPanel.classList.contains('is-open')) return;
  if (event.target?.closest?.('input, textarea, select, [contenteditable="true"]')) return;

  const bindings = getKeyboardBindings();
  if (event.code === bindings.toggleMap) {
    event.preventDefault();
    trackMapUI?.toggleExpanded?.();
  } else if (event.code === bindings.toggleDock) {
    event.preventDefault();
    dockToggle.click();
  }
}, { passive: false });

/* --------------------------------------------------------------------------
   Live HUD mirroring
   The engine writes plain text into the original readouts. We read those and
   drive the big speed number, RPM bar, telemetry meters and loading chip.
   -------------------------------------------------------------------------- */
const REDLINE_RPM = 9000;
const hudSpeed = $('hudSpeed');
const hudGear = $('hudGear');
const rpmBar = $('rpmBar');
const speedValue = $('speedValue');
const rpmValue = $('rpmValue');
const gearValue = $('gearValue');
const loading = $('loading');
const homeLoad = $('homeLoad');
const homeLoadText = $('homeLoadText');
const homeLoadBar = $('homeLoadBar');
const progressBar = $('progressBar');
const meters = [...root.querySelectorAll('[data-bar]')].map(el => ({
  el,
  src: $(el.dataset.bar),
  bi: Number(el.dataset.bi) || 0,
  bar: el.querySelector('.tm-bar u'),
  last: null
}));
const digits = s => parseInt(String(s).replace(/[^\d]/g, ''), 10) || 0;
const signed = s => { const m = String(s).match(/-?\d+/); return m ? parseInt(m[0], 10) : 0; };
const last = {};
let uiTickEnabled = true;

function tick() {
  if (!uiTickEnabled) return;
  if (document.hidden) {
    requestAnimationFrame(tick);
    return;
  }

  const sp = speedValue.textContent;
  if (sp !== last.sp) { last.sp = sp; hudSpeed.textContent = String(digits(sp)); }

  const rp = rpmValue.textContent;
  if (rp !== last.rp) {
    last.rp = rp;
    const ratio = Math.min(1, digits(rp) / REDLINE_RPM);
    rpmBar.style.setProperty('--rpm', ratio.toFixed(3));
    rpmBar.dataset.hot = ratio > 0.9 ? 'true' : 'false';
  }

  const gr = gearValue.textContent.trim();
  if (gr !== last.gr) {
    last.gr = gr;
    hudGear.dataset.g = gr === 'N' ? 'N' : gr.endsWith('R') ? 'R' : 'D';
  }

  for (const m of meters) {
    if (!m.src) continue;
    const t = m.src.textContent;
    if (t === m.last) continue;
    m.last = t;
    if (m.bar) {
      if (m.bi) {
        const v = Math.max(-1, Math.min(1, signed(t) / m.bi));
        m.bar.style.left = `${50 + Math.min(0, v) * 50}%`;
        m.bar.style.width = `${Math.abs(v) * 50}%`;
      } else {
        m.bar.style.width = `${Math.max(0, Math.min(100, digits(t)))}%`;
      }
    }
    if (m.src.dataset.level) m.el.dataset.level = m.src.dataset.level;
  }

  // Home screen: show car-loading progress
  const state = loading.classList.contains('failed') ? 'error' : loading.classList.contains('done') ? 'ready' : 'loading';
  if (state !== last.ls) {
    last.ls = state;
    homeLoad.dataset.state = state;
    homeLoadText.textContent = state === 'ready' ? 'Car ready' : state === 'error' ? 'Could not load car' : 'Loading car…';
  }
  if (state === 'loading') {
    const w = progressBar.style.width || '0%';
    if (w !== last.lw) { last.lw = w; homeLoadBar.style.width = w; }
  }

  // Chips follow the select's disabled state while a model is loading
  if (carSelector.disabled !== last.cd) {
    last.cd = carSelector.disabled;
    chips.forEach(chip => { chip.disabled = carSelector.disabled; });
    if (!carSelector.disabled) syncCar();
  }

  requestAnimationFrame(tick);
}
requestAnimationFrame(tick);

/* --------------------------------------------------------------------------
   Boot the game engine
   -------------------------------------------------------------------------- */
async function boot() {
  try {
    await import('../../engine/game-engine.js');
  } catch (error) {
    console.error(error);
    // The initial UI has been replaced by the startup error screen; no need
    // to keep mirroring detached HUD nodes on every animation frame.
    uiTickEnabled = false;
    const detail = String(error?.message || error);
    const hint = /module specifier|importmap|three/i.test(detail)
      ? 'Three.js could not be loaded. Use an up-to-date browser, check your internet connection, and open this project through a local web server.'
      : 'Open the project through a local web server (not directly from the file system) so the models, audio and JavaScript modules can load.';
    const esc = s => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    root.innerHTML = `<main class="startup-error"><div><h1>Simulator could not start</h1><p>${esc(detail)}</p><p>${esc(hint)}</p></div></main>`;
  }
}
boot();
