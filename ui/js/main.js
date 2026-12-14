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

/* The menu's "track components viewer" link opens a standalone, car-free component viewer.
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

/* Escape is handled by the game-menu section (it closes whichever layer is open first). */

/* --------------------------------------------------------------------------
   Car picker (home chips + header select stay in sync)
   -------------------------------------------------------------------------- */
const carSelector = $('carSelector');
const chips = [...root.querySelectorAll('[data-car-pick]')];
const carSetupStorageKey = 'ferrari-porsche-live-vehicle-setup-v1';
const carSetupControls = ['physicsMode', 'engineMap', 'hybridDeployment', 'tyreCompound', 'frontTyrePressure', 'rearTyrePressure', 'suspensionPreset', 'differentialPreset'];
const carSetupDetailControls = ['engineMap', 'hybridDeployment', 'tyreCompound', 'frontTyrePressure', 'rearTyrePressure', 'suspensionPreset', 'differentialPreset'];
const carSetupDefaults = {
  laferrari: {
    physicsMode: 'custom', engineMap: 'road', hybridDeployment: 'boost', tyreCompound: ferrariPhysicsConfig.tyres.defaultCompound || 'medium',
    frontTyrePressure: String(ferrariPhysicsConfig.tyres.coldPressureKPa.front),
    rearTyrePressure: String(ferrariPhysicsConfig.tyres.coldPressureKPa.rear),
    suspensionPreset: 'sport', differentialPreset: 'balanced'
  },
  porsche992: {
    physicsMode: 'custom', engineMap: 'road', hybridDeployment: 'boost', tyreCompound: porschePhysicsConfig.tyres.defaultCompound || 'medium',
    frontTyrePressure: String(porschePhysicsConfig.tyres.coldPressureKPa.front),
    rearTyrePressure: String(porschePhysicsConfig.tyres.coldPressureKPa.rear),
    suspensionPreset: 'sport', differentialPreset: 'balanced'
  }
};
let lastSetupCarId = null;

function readSavedCarSetups() {
  try { return JSON.parse(localStorage.getItem(carSetupStorageKey) || '{}') || {}; }
  catch (error) {
    console.warn('Vehicle setup preferences could not be read:', error);
    return {};
  }
}

function currentCarSetupValues() {
  return Object.fromEntries(carSetupDetailControls.map(id => [id, $(id)?.value]));
}

function syncPhysicsModeUI(mode = $('physicsMode')?.value || 'custom') {
  const random = mode === 'random';
  for (const control of [$('physicsMode'), $('physicsModeHome')]) {
    if (control) control.value = random ? 'random' : 'custom';
  }
  const group = $('carSetupGroup');
  if (group) group.dataset.physicsMode = random ? 'random' : 'custom';
  for (const id of carSetupDetailControls) {
    const control = $(id);
    if (control) control.disabled = random;
  }
  const note = $('physicsModeNote');
  if (note) note.textContent = random
    ? 'Random physics is generated once when each Solo session or Multiplayer race starts. These fields show the most recently generated values; switch to Custom to edit your own setup. In Multiplayer, all players in the same room use the same room-derived random seed.'
    : 'Custom physics uses your saved detailed values in Solo and Multiplayer. Edit engine map, tyres, pressures, suspension, differential and Ferrari HY-KERS here.';
}

function updateCarSetupSummary() {
  const get = id => $(id)?.value;
  const mode = get('physicsMode') === 'random' ? 'Random physics' : 'Custom physics';
  const engine = ({ road: 'Road', sport: 'Sport', wet: 'Wet' })[get('engineMap')] || 'Road';
  const compound = ({ soft: 'Soft', medium: 'Medium', hard: 'Hard', intermediate: 'Intermediate', wet: 'Wet' })[get('tyreCompound')] || 'Medium';
  const suspension = ({ road: 'Road', sport: 'Sport', track: 'Track' })[get('suspensionPreset')] || 'Sport';
  const differential = ({ open: 'Open', balanced: 'Balanced', locked: 'High lock' })[get('differentialPreset')] || 'Balanced';
  const frontPressure = get('frontTyrePressure') || '—';
  const rearPressure = get('rearTyrePressure') || '—';
  if ($('frontTyrePressureValue')) $('frontTyrePressureValue').textContent = `${frontPressure} kPa`;
  if ($('rearTyrePressureValue')) $('rearTyrePressureValue').textContent = `${rearPressure} kPa`;
  const hybrid = ({ balanced: 'Balanced HY-KERS', boost: 'Boost HY-KERS', harvest: 'Harvest HY-KERS' })[get('hybridDeployment')];
  const status = $('carSetupStatus');
  if (status) status.textContent = `${mode} · ${engine} map · ${compound} tyres · ${suspension} suspension · ${differential} differential · F/R ${frontPressure}/${rearPressure} kPa${get('hybridDeployment') && carSelector.value === 'laferrari' ? ` · ${hybrid || 'Boost HY-KERS'}` : ''}`;
  const hybridSetting = $('hybridDeploymentSetting');
  if (hybridSetting) hybridSetting.hidden = carSelector.value !== 'laferrari';
}

function loadCarSetupFor(carId) {
  const all = readSavedCarSetups();
  const saved = all?.[carId] || {};
  const defaults = carSetupDefaults[carId] || carSetupDefaults.laferrari;
  const mode = saved.physicsMode === 'random' ? 'random' : 'custom';
  const customValues = saved.customSettings || Object.fromEntries(carSetupDetailControls.map(id => [id, saved[id] ?? defaults[id]]));
  const effectiveRandomValues = saved.randomizedSettings || Object.fromEntries(carSetupDetailControls.map(id => [id, saved[id] ?? customValues[id] ?? defaults[id]]));
  const source = mode === 'random' ? effectiveRandomValues : customValues;
  for (const id of carSetupDetailControls) {
    const control = $(id);
    if (!control) continue;
    const value = source[id] ?? defaults[id];
    if (value === undefined || value === null) continue;
    if (control.tagName === 'SELECT' && ![...control.options].some(option => option.value === String(value))) continue;
    control.value = String(value);
  }
  if ($('physicsMode')) $('physicsMode').value = mode;
  if ($('physicsModeHome')) $('physicsModeHome').value = mode;
  lastSetupCarId = carId;
  syncPhysicsModeUI(mode);
  updateCarSetupSummary();
}

function saveCarSetup() {
  const carId = carSelector.value;
  const all = readSavedCarSetups();
  const existing = all[carId] || {};
  const mode = $('physicsMode')?.value === 'random' ? 'random' : 'custom';
  const currentValues = currentCarSetupValues();
  const defaults = carSetupDefaults[carId] || carSetupDefaults.laferrari;
  const fallbackCustom = Object.fromEntries(carSetupDetailControls.map(id => [id, existing[id] ?? defaults[id]]));
  const customSettings = mode === 'custom'
    ? currentValues
    : (existing.customSettings || fallbackCustom);
  const randomizedSettings = mode === 'random'
    ? currentValues
    : (existing.randomizedSettings || null);
  all[carId] = {
    ...existing,
    ...currentValues,
    physicsMode: mode,
    customSettings,
    randomizedSettings
  };
  try { localStorage.setItem(carSetupStorageKey, JSON.stringify(all)); }
  catch (error) { console.warn('Vehicle setup preferences could not be saved:', error); }
  syncPhysicsModeUI(mode);
  updateCarSetupSummary();
}

function handlePhysicsModeChange(mode) {
  const nextMode = mode === 'random' ? 'random' : 'custom';
  const carId = carSelector.value;
  const all = readSavedCarSetups();
  const existing = all[carId] || {};
  const defaults = carSetupDefaults[carId] || carSetupDefaults.laferrari;
  const currentValues = currentCarSetupValues();
  const customSettings = existing.customSettings || (existing.physicsMode === 'random'
    ? Object.fromEntries(carSetupDetailControls.map(id => [id, existing[id] ?? defaults[id]]))
    : currentValues);
  all[carId] = { ...existing, physicsMode: nextMode, customSettings };
  try { localStorage.setItem(carSetupStorageKey, JSON.stringify(all)); }
  catch (error) { console.warn('Physics mode preference could not be saved:', error); }
  if (nextMode === 'custom') {
    for (const id of carSetupDetailControls) {
      const control = $(id);
      const value = customSettings[id] ?? defaults[id];
      if (control && value !== undefined) control.value = String(value);
    }
  }
  syncPhysicsModeUI(nextMode);
  updateCarSetupSummary();
  for (const id of carSetupDetailControls) $(id)?.dispatchEvent(new Event('change', { bubbles: true }));
}

for (const id of carSetupDetailControls) {
  const control = $(id);
  control?.addEventListener('input', updateCarSetupSummary);
  control?.addEventListener('change', saveCarSetup);
}
$('physicsMode')?.addEventListener('change', event => handlePhysicsModeChange(event.currentTarget.value));
$('physicsModeHome')?.addEventListener('change', event => handlePhysicsModeChange(event.currentTarget.value));

// The engine dispatches this after it has generated and applied a random
// session setup. Persist it separately from the player's saved Custom setup.
window.addEventListener('fp:physics-profile-applied', event => {
  if (event.detail?.mode !== 'random') return;
  const detail = event.detail.settings || {};
  const map = {
    engineMap: detail.engineMap,
    hybridDeployment: detail.hybridDeployment,
    tyreCompound: detail.tyreCompound,
    frontTyrePressure: detail.frontTyrePressureKPa,
    rearTyrePressure: detail.rearTyrePressureKPa,
    suspensionPreset: detail.suspensionPreset,
    differentialPreset: detail.differentialPreset
  };
  for (const [id, value] of Object.entries(map)) if ($(id) && value !== undefined) $(id).value = String(value);
  saveCarSetup();
});

function syncCar() {
  const id = carSelector.value;
  app.dataset.car = id;
  chips.forEach(chip => chip.setAttribute('aria-checked', String(chip.dataset.carPick === id)));
  if (lastSetupCarId !== id) loadCarSetupFor(id);
  else updateCarSetupSummary();
}
// Menu car cards only record the choice. The engine is told about it when the
// session starts (see launchSession), so picking a car loads nothing.
chips.forEach(chip => chip.addEventListener('click', () => {
  if (carSelector.disabled || carSelector.value === chip.dataset.carPick) return;
  carSelector.value = chip.dataset.carPick;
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
   drive the big speed number, RPM bar and telemetry meters.
   -------------------------------------------------------------------------- */
const REDLINE_RPM = 9000;
const hudSpeed = $('hudSpeed');
const hudGear = $('hudGear');
const rpmBar = $('rpmBar');
const speedValue = $('speedValue');
const rpmValue = $('rpmValue');
const gearValue = $('gearValue');
const loading = $('loading');
const progressBar = $('progressBar');
const meters = [...root.querySelectorAll('[data-bar]')].map(el => ({
  el,
  src: $(el.dataset.bar),
  bi: Number(el.dataset.bi) || 0,
  bar: el.querySelector('.meter-bar u'),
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

  // Session label in the top bar follows the engine's mode
  if (app.dataset.mode !== last.mode) { last.mode = app.dataset.mode; updateModePill(); }

  // Chips follow the select's disabled state while a model is loading
  if (carSelector.disabled !== last.cd) {
    last.cd = carSelector.disabled;
    chips.forEach(chip => { chip.disabled = carSelector.disabled; });
    if (!carSelector.disabled) syncCar();
  }

  requestAnimationFrame(tick);
}
requestAnimationFrame(tick);

/* ==========================================================================
   Settings drawer tabs
   ========================================================================== */
const sheetTabs = [...root.querySelectorAll('[data-sheet-tab]')];
const sheetPanes = [...root.querySelectorAll('[data-sheet-pane]')];
function showSheetTab(name) {
  sheetTabs.forEach(tab => {
    const on = tab.dataset.sheetTab === name;
    tab.classList.toggle('is-active', on);
    tab.setAttribute('aria-selected', String(on));
  });
  sheetPanes.forEach(pane => { pane.hidden = pane.dataset.sheetPane !== name; });
}
sheetTabs.forEach(tab => tab.addEventListener('click', () => showSheetTab(tab.dataset.sheetTab)));
// Long-pressing the mini-map jumps straight to the key-binding editor.
const openSettings = (tab) => { if (tab) showSheetTab(tab); setToolsOpen(true); };

/* ==========================================================================
   Main menu
   --------------------------------------------------------------------------
   Everything below runs WITHOUT the game engine. The engine, the car model,
   the circuit and the audio are only requested by launchSession(), which is
   called from the Start button.
   ========================================================================== */
const CAR_NAMES = { laferrari: 'LaFerrari', porsche992: 'Porsche 911 GT3 R' };
const SOLO_MODE_NAMES = {
  'free-drive': 'Free Drive', practice: 'Practice', 'time-trial': 'Time Trial',
  'circuit-race': 'Circuit Race', 'hot-lap-challenge': 'Hot Lap Challenge'
};
const menuTabs = [...root.querySelectorAll('[data-menu-tab]')];
const menuStart = $('menuStart');
const menuError = $('menuError');
let menuTab = 'solo';

function showMenuError(message) {
  menuError.textContent = message || '';
  menuError.hidden = !message;
}
function selectMenuTab(name) {
  menuTab = name === 'multiplayer' ? 'multiplayer' : 'solo';
  menuTabs.forEach(tab => {
    const on = tab.dataset.menuTab === menuTab;
    tab.classList.toggle('is-active', on);
    tab.setAttribute('aria-selected', String(on));
  });
  $('panelSolo').hidden = menuTab !== 'solo';
  $('panelMulti').hidden = menuTab !== 'multiplayer';
  showMenuError('');
}
menuTabs.forEach(tab => tab.addEventListener('click', () => selectMenuTab(tab.dataset.menuTab)));

// The lap selector only matters for lap-based modes.
const soloModeSelect = $('soloRaceMode');
const soloLapsSelect = $('soloRaceLaps');
const soloHint = $('soloRaceSetupHint');
const SOLO_HINTS = {
  'free-drive': 'Free Drive has no lap limit. Explore the circuit at your own pace.',
  practice: 'Practice runs the grid without a result. Set laps freely.',
  'time-trial': 'Time Trial: set your fastest lap against the clock and your ghost.',
  'circuit-race': 'Circuit Race: a rolling grid start against AI drivers, with a 3-second light sequence.',
  'hot-lap-challenge': 'Hot Lap Challenge: one flying lap, every sector counts.'
};
function syncSoloSetup() {
  const mode = soloModeSelect.value;
  soloLapsSelect.disabled = mode === 'free-drive';
  if (soloHint) soloHint.textContent = SOLO_HINTS[mode] || '';
}
soloModeSelect.addEventListener('change', syncSoloSetup);
syncSoloSetup();

/* ==========================================================================
   Loading screen
   --------------------------------------------------------------------------
   The engine reports progress in its own, non-monotonic way (0 → 100 → 84 …).
   This controller turns that into one smooth bar that never moves backwards,
   split into phases so the whole launch reads 0 → 100 %.
   ========================================================================== */
const ld = {
  el: $('loading'), fill: $('loadFill'), percent: $('loadPercent'), bar: $('loadBar'),
  title: $('loadTitle'), sub: $('loadSub'),
  steps: Object.fromEntries([...root.querySelectorAll('#loadSteps [data-step]')].map(li => [li.dataset.step, li])),
  shown: 0, target: 0, ceiling: 0, raf: 0, lastFrame: 0, phaseStart: 0, phase: null, phases: [], hideTimer: 0
};

function ldRender() {
  const value = Math.max(0, Math.min(100, ld.shown));
  ld.fill.style.width = `${value.toFixed(1)}%`;
  const rounded = Math.floor(value);
  if (ld.percent.textContent !== String(rounded)) {
    ld.percent.textContent = String(rounded);
    ld.bar.setAttribute('aria-valuenow', String(rounded));
  }
}
function ldFrame(now) {
  if (ld.el.dataset.active !== 'true') { ld.raf = 0; return; }
  const dt = Math.min(0.5, Math.max(0.001, (now - (ld.lastFrame || now)) / 1000));
  ld.lastFrame = now;
  if (ld.phase && !ld.phase.signalled) {
    // While waiting on something with no byte-level progress, creep towards
    // (but never reach) the end of the current phase.
    const elapsed = (now - ld.phaseStart) / 1000;
    const span = ld.phase.to - ld.phase.from;
    const creep = ld.phase.from + span * 0.9 * (1 - Math.exp(-elapsed / ld.phase.tau));
    ld.target = Math.max(ld.target, creep);
  }
  const goal = Math.min(100, ld.target);
  // Time-based easing so the bar looks the same at any frame rate.
  if (goal > ld.shown) ld.shown += (goal - ld.shown) * (1 - Math.exp(-dt / 0.22)) + dt * 0.4;
  if (ld.shown > goal) ld.shown = goal;
  ldRender();
  ld.raf = requestAnimationFrame(ldFrame);
}
function ldSetStep(key, state) {
  const li = ld.steps[key];
  if (li) li.dataset.state = state;
}
function ldPhase(key, from, to, tau) {
  ld.phase = { key, from, to, tau, signalled: false };
  ld.phaseStart = performance.now();
  ld.target = Math.max(ld.target, from);
  const order = ['engine', 'vehicle', 'track', 'ready'];
  order.forEach(step => {
    const idx = order.indexOf(step);
    const cur = order.indexOf(key);
    if (ld.steps[step]?.hidden) return;
    ldSetStep(step, idx < cur ? 'done' : idx === cur ? 'active' : 'pending');
  });
}
function ldSignal(value) {            // real progress information for the current phase
  if (ld.phase) ld.phase.signalled = true;
  ld.target = Math.max(ld.target, value);
}
function ldText(title, sub) {
  if (title !== undefined && ld.title.textContent !== title) ld.title.textContent = title;
  if (sub !== undefined && ld.sub.textContent !== sub) ld.sub.textContent = sub;
}
function ldShow(plan, phases) {
  clearTimeout(ld.hideTimer);
  ld.phases = phases;
  ld.shown = 0; ld.target = 0; ld.phase = null; ld.lastFrame = 0;
  ld.el.classList.remove('failed');
  $('loadCarName').textContent = CAR_NAMES[plan.carId] || 'Your car';
  $('loadKicker').textContent = plan.mode === 'multiplayer' ? 'Preparing multiplayer' : 'Preparing your session';
  $('loadSession').textContent = plan.label;
  ld.steps.track.hidden = plan.mode === 'multiplayer';
  const readyLabel = ld.steps.ready.querySelector('span');
  if (readyLabel) readyLabel.textContent = plan.mode === 'multiplayer' ? 'Multiplayer lobby' : 'Driving systems';
  Object.values(ld.steps).forEach(li => { li.dataset.state = 'pending'; });
  ldRender();
  ld.el.dataset.active = 'true';
  ld.el.setAttribute('aria-busy', 'true');
  if (!ld.raf) ld.raf = requestAnimationFrame(ldFrame);
}
function ldFinish() {
  ld.phase = null;
  ld.target = 100;
  Object.values(ld.steps).forEach(li => { if (!li.hidden) li.dataset.state = 'done'; });
  ld.shown = 100;                       // the bar's CSS transition animates the last stretch
  ldRender();
  return new Promise(resolve => {
    ld.hideTimer = setTimeout(() => {
      ld.el.dataset.active = 'false';
      ld.el.setAttribute('aria-busy', 'false');
      resolve();
    }, 450);
  });
}
function ldHide() {
  clearTimeout(ld.hideTimer);
  ld.el.dataset.active = 'false';
  ld.el.setAttribute('aria-busy', 'false');
}
function ldFail(message) {
  ld.phase = null;
  ld.el.classList.add('failed');
  if (message) $('errorText').textContent = message;
}

// Mirror the engine's own messages (it writes #loadTitle/#loadSub itself) and
// read its raw 0-100 value to drive the circuit phase.
function engineProgress() { return parseFloat(progressBar.style.width) || 0; }
function waitFor(test, { timeout = 0, label = 'operation' } = {}) {
  return new Promise((resolve, reject) => {
    const started = performance.now();
    const check = () => {
      let result;
      try { result = test(); } catch (error) { reject(error); return; }
      if (result) { resolve(result); return; }
      if (timeout && performance.now() - started > timeout) { reject(new Error(`${label} timed out.`)); return; }
      requestAnimationFrame(check);
    };
    check();
  });
}

/* ==========================================================================
   Session launcher
   ========================================================================== */
let enginePromise = null;
let engineReady = false;
let engineCarId = null;      // car currently loaded inside the engine
let launching = false;
let lastPlan = null;
let uiOwnsFullscreen = false;

function readPlan() {
  const carId = carSelector.value in CAR_NAMES ? carSelector.value : 'laferrari';
  if (menuTab === 'multiplayer') {
    return { mode: 'multiplayer', carId, label: 'Multiplayer · online lobby' };
  }
  const length = Number($('randomTrackLength').value);
  const seedText = $('soloTrackSeed').value.trim();
  if (!Number.isInteger(length) || length < 1 || length > 20) throw new Error('Choose a circuit length between 1 km and 20 km.');
  if (seedText !== '') {
    const seed = Number(seedText);
    if (!Number.isInteger(seed) || seed < 1 || seed > 4294967295) throw new Error('Circuit seed must be a whole number from 1 to 4,294,967,295, or left empty.');
  }
  const raceMode = soloModeSelect.value;
  const laps = Number(soloLapsSelect.value);
  const lapPart = raceMode === 'free-drive' ? '' : ` · ${laps} ${laps === 1 ? 'lap' : 'laps'}`;
  return { mode: 'solo', carId, label: `Solo · ${SOLO_MODE_NAMES[raceMode]} · ${length} km circuit${lapPart}` };
}

function requestGameFullscreen() {
  // Must run synchronously inside the Start click so the browser allows it.
  if (document.fullscreenElement || !app.requestFullscreen) return;
  try {
    const result = app.requestFullscreen();
    uiOwnsFullscreen = true;
    result?.catch?.(() => { uiOwnsFullscreen = false; });
  } catch (_) { uiOwnsFullscreen = false; }
}
function releaseGameFullscreen() {
  if (uiOwnsFullscreen && document.fullscreenElement === app) document.exitFullscreen?.().catch?.(() => {});
  uiOwnsFullscreen = false;
}

async function importEngine(plan) {
  if (engineReady) return;
  if (!enginePromise) {
    // The engine reads this once, when it is first imported: it loads only the
    // chosen car and leaves circuit building to the session start below.
    window.__fpLaunchPlan = { carId: plan.carId, deferCircuit: true };
    loading_resetFlags();
    enginePromise = import('../../engine/game-engine.js');
    enginePromise.catch(() => { enginePromise = null; });
  }
  ldPhase('engine', 0, plan.mode === 'solo' ? 14 : 22, 2.2);
  ldText('Starting the game engine…', 'Loading the 3D renderer and physics modules.');
  await enginePromise;
  ldSignal(ld.phase.to);

  // The engine now loads the chosen car, its sounds and driving systems.
  const carEnd = plan.mode === 'solo' ? 52 : 88;
  ldPhase('vehicle', ld.phase.to, carEnd, 3.2);
  const mirror = setInterval(() => {
    const title = loadTitleEl.textContent;
    if (/audio/i.test(title)) ldSignal(ld.phase.from + (carEnd - ld.phase.from) * 0.7);
    ldText(title, loadSubEl.textContent);
  }, 120);
  try {
    await waitFor(() => loading.classList.contains('failed') ? 'failed' : loading.classList.contains('done') ? 'done' : '', { timeout: 240000, label: 'Loading the car' });
    if (loading.classList.contains('failed')) throw new Error($('errorText').textContent || 'The car could not be loaded.');
  } finally { clearInterval(mirror); }
  engineReady = true;
  engineCarId = plan.carId;
  ldSignal(carEnd);
}
const loadTitleEl = $('loadTitle');
const loadSubEl = $('loadSub');
function loading_resetFlags() { loading.classList.remove('done', 'failed'); }

async function swapCarIfNeeded(plan) {
  if (engineCarId === plan.carId) return;
  ldPhase('vehicle', 4, 40, 2.5);
  ldText(`Loading ${CAR_NAMES[plan.carId]}…`, 'Preparing the vehicle, wheels and sound.');
  loading_resetFlags();
  carSelector.value = plan.carId;
  carSelector.dispatchEvent(new Event('change', { bubbles: true }));
  const mirror = setInterval(() => ldText(loadTitleEl.textContent, loadSubEl.textContent), 120);
  try {
    await waitFor(() => loading.classList.contains('failed') ? 'failed' : loading.classList.contains('done') ? 'done' : '', { timeout: 240000, label: 'Loading the car' });
    if (loading.classList.contains('failed')) throw new Error($('errorText').textContent || 'The car could not be loaded.');
  } finally { clearInterval(mirror); }
  engineCarId = plan.carId;
  ldSignal(40);
}

async function startSolo(plan, warm) {
  const from = ld.target;
  ldPhase('track', Math.max(from, warm ? 0 : 52), 98, 6);
  const error = $('worldPickerError');
  error.hidden = true;
  loading_resetFlags();
  $('generateRandomWorld').click();            // engine reads the menu form
  const mirror = setInterval(() => {
    ldText(loadTitleEl.textContent, loadSubEl.textContent);
    const pct = engineProgress();
    ldSignal(ld.phase.from + (ld.phase.to - ld.phase.from) * Math.min(1, pct / 100));
    if (pct >= 90) ldSetStep('ready', 'active');
  }, 100);
  try {
    const outcome = await waitFor(() => {
      if (!error.hidden && error.textContent) return 'error';
      if (loading.classList.contains('done') && app.dataset.mode === 'open-world') return 'done';
      return '';
    });
    if (outcome === 'error') {
      const failure = new Error(error.textContent);
      failure.recoverable = true;               // the engine has already returned to the menu
      throw failure;
    }
  } finally { clearInterval(mirror); }
}

async function startMultiplayer() {
  ldPhase('ready', Math.max(ld.target, 88), 99, 0.8);
  ldText('Opening the multiplayer lobby…', 'Connecting the room tools.');
  root.querySelector('.engine-hooks [data-game-mode="multiplayer"]').click();
  await waitFor(() => app.dataset.mode === 'multiplayer', { timeout: 8000, label: 'Opening the lobby' });
}

async function launchSession() {
  if (launching) return;
  showMenuError('');
  let plan;
  try { plan = readPlan(); }
  catch (error) { showMenuError(error.message); return; }

  launching = true;
  lastPlan = plan;
  menuStart.disabled = true;
  if (plan.mode === 'solo') requestGameFullscreen();     // inside the click gesture
  const warm = engineReady;
  ldShow(plan, []);
  try {
    await importEngine(plan);
    await swapCarIfNeeded(plan);
    if (plan.mode === 'solo') await startSolo(plan, warm);
    else await startMultiplayer();
    await ldFinish();
    refreshSessionUI();
  } catch (error) {
    console.error('Session start failed:', error);
    if (error.recoverable) {
      // The engine is already back on the menu showing its own message.
      ldHide();
      showMenuError(error.message);
      releaseGameFullscreen();
    } else {
      ldFail(String(error?.message || error));
    }
  } finally {
    launching = false;
    menuStart.disabled = false;
  }
}
menuStart.addEventListener('click', launchSession);
$('loadRetry').addEventListener('click', () => {
  ld.el.classList.remove('failed');
  ldHide();
  if (lastPlan) {
    selectMenuTab(lastPlan.mode);
    launchSession();
  }
});
$('loadBack').addEventListener('click', () => {
  ld.el.classList.remove('failed');
  ldHide();
  releaseGameFullscreen();
  if (engineReady && app.dataset.mode !== 'menu') $('returnHome').click();
});

// If the engine returns to the menu (Exit to main menu), release fullscreen
// we asked for and refresh the menu.
new MutationObserver(() => {
  if (app.dataset.mode === 'menu') {
    releaseGameFullscreen();
    closePause();
    $('soloResults').hidden = true;
    selectMenuTab(menuTab);
    syncCar();
  }
}).observe(app, { attributes: true, attributeFilter: ['data-mode'] });

// Keep our idea of the loaded car in step with changes made inside the game.
carSelector.addEventListener('change', () => { if (engineReady && !launching) engineCarId = carSelector.value; });

/* ==========================================================================
   Top bar label + game menu (opens over the live game)
   ========================================================================== */
const modePillText = $('modePillText');
function updateModePill() {
  const mode = app.dataset.mode;
  let text = 'Free drive';
  if (mode === 'multiplayer') text = 'Multiplayer';
  else if (mode === 'open-world') text = `Solo · ${$('soloRaceModeLabel')?.textContent?.trim() || SOLO_MODE_NAMES[soloModeSelect.value] || 'Drive'}`;
  else if (mode === 'test') text = 'Test drive';
  if (modePillText.textContent !== text) modePillText.textContent = text;
}
function refreshSessionUI() { updateModePill(); setDockHeight(); }

const pauseMenu = $('pauseMenu');
const inGame = () => ['test', 'open-world', 'multiplayer'].includes(app.dataset.mode);
const pauseOpen = () => !pauseMenu.hidden;
function openPause() {
  if (!inGame() || pauseOpen() || launching) return;
  updateModePill();
  $('pauseMode').textContent = modePillText.textContent;
  pauseMenu.hidden = false;
  window.dispatchEvent(new Event('blur'));        // let go of every held driving input
  $('pauseResume').focus({ preventScroll: true });
}
function closePause() { pauseMenu.hidden = true; }
$('pauseButton').addEventListener('click', openPause);
$('pauseResume').addEventListener('click', closePause);
$('pauseSettings').addEventListener('click', () => { closePause(); openSettings(); });
for (const id of ['resetCar', 'multiplayerToggle', 'returnHome']) $(id).addEventListener('click', closePause);
pauseMenu.addEventListener('pointerdown', event => { if (event.target === pauseMenu) closePause(); });

// While the menu is open, the keyboard must not drive the car.
window.addEventListener('keydown', event => {
  if (!pauseOpen() || event.key === 'Escape') return;
  if (event.ctrlKey && event.code === 'Tab') return;      // settings shortcut keeps working
  event.stopImmediatePropagation();
}, { capture: true });

// Escape closes the top-most layer; with nothing open it opens the game menu.
window.addEventListener('keydown', event => {
  if (event.key !== 'Escape' || event.repeat) return;
  if (listeningForBinding) return;                          // Escape cancels a key change instead
  if (!physicsTestingOverlay.hidden) { closePhysicsTesting(); return; }
  if (toolsPanel.classList.contains('is-open')) { setToolsOpen(false); return; }
  if (trackMapUI?.isExpanded?.()) { trackMapUI.setExpanded(false); return; }
  if (pauseOpen()) { closePause(); return; }
  const lobby = $('multiplayerPanel');
  if (lobby && !lobby.hidden) return;
  const results = [$('mpRaceResultsOverlay'), $('soloResults')];
  if (results.some(el => el && !el.hidden)) return;
  openPause();
});

/* ==========================================================================
   Solo session results (shown when the engine reports "SESSION FINISHED")
   ========================================================================== */
const soloResults = $('soloResults');
const soloStatusEl = $('soloRaceStatus');
let soloResultsShownFor = '';
function readSoloResults() {
  const status = soloStatusEl.textContent || '';
  if (!/^SESSION FINISHED/i.test(status)) { soloResultsShownFor = ''; return; }
  if (soloResultsShownFor === status || app.dataset.mode !== 'open-world') return;
  soloResultsShownFor = status;
  const total = (status.match(/TOTAL\s+([\d:.]+)/i) || [])[1] || '—';
  const grid = ($('soloRaceGridLabel').textContent || '').trim();
  const place = (grid.match(/P\d+(?:\/\d+)?/i) || [])[0];
  $('soloResultsMode').textContent = ($('soloRaceModeLabel').textContent || 'SESSION').trim();
  $('soloResultsPlace').textContent = place ? `Finished in ${place.toUpperCase()}.` : 'Well driven.';
  $('soloResultsTotal').textContent = total;
  $('soloResultsBest').textContent = ($('soloRaceBestTime').textContent || '—').trim();
  $('soloResultsLast').textContent = ($('soloRacePreviousTime').textContent || '').replace(/^PREVIOUS\s*/i, '').trim() || '—';
  $('soloResultsSectors').textContent = ($('soloRaceSectorTimes').textContent || '—').trim();
  soloResults.hidden = false;
  $('soloResultsAgain').focus({ preventScroll: true });
}
new MutationObserver(readSoloResults).observe(soloStatusEl, { childList: true, characterData: true, subtree: true });
$('soloResultsContinue').addEventListener('click', () => { soloResults.hidden = true; });
$('soloResultsMenu').addEventListener('click', () => { soloResults.hidden = true; $('returnHome').click(); });
$('soloResultsAgain').addEventListener('click', async () => {
  soloResults.hidden = true;
  const plan = lastPlan;
  $('returnHome').click();
  // Wait for the engine to be back on the menu, then start the same session again.
  try { await waitFor(() => app.dataset.mode === 'menu', { timeout: 4000 }); } catch (_) { return; }
  if (plan?.mode === 'solo') { selectMenuTab('solo'); launchSession(); }
});
