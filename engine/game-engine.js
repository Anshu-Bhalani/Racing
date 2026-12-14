import * as THREE from "three";
import {
  GLTFLoader
} from "three/addons/loaders/GLTFLoader.js";
import {
  OrbitControls
} from "three/addons/controls/OrbitControls.js";
import {
  RoomEnvironment
} from "three/addons/environments/RoomEnvironment.js";
import { Reflector } from "three/addons/objects/Reflector.js";
import { MODEL_INFO } from "../cars/registry.js";
import { prepareWheelRig as prepareFerrariWheelRig } from "../cars/ferrari/js/vehicle.js";
import { prepareWheelRig as preparePorscheWheelRig } from "../cars/porsche/js/vehicle.js";
import { createRandomCircuitMap } from "../map/js/generation/random-track-generator.js";
import { normaliseTrackGeometry, locateOnRoute } from "../map/js/navigation/minimap.js";
import { createRaceProgressTracker, updateRaceProgressTracker, rankRaceParticipants } from "./race-positions.js";
import { areMultiplayerRaceResultsComplete, buildMultiplayerRaceResults } from "./multiplayer-race-results.js";
import { createSoloRaceSession, startSoloRaceSession, updateSoloRaceSession, abandonSoloRaceSession, interpolateGhostPose, createSoloRaceRecordKey, createSoloGhostKey } from "./race-session.js";
import { createAiRaceField, startAiRaceField, updateAiRaceField, stopAiRaceField } from "./ai-racing.js";
import { resolveRegisteredTrackComponentCollisions } from "../map/js/core/track-component-collision.js";
import { findTrackSurfaceMetadata } from "../map/js/core/track-surface-metadata.js";
import { SurfaceHeightIndex } from "./physics/surface-height-index.js";
import { FixedStepClock } from "./physics/fixed-step-clock.js";
import { createPhysicsTelemetrySnapshot } from "./physics/telemetry.js";
import { createEngineThermalState, stepEngineThermal, getEngineThermalPowerScale } from "./physics/engine-thermal.js";
import { derivePhysicsAudioSignals, getPhysicsAudioTransitionSignals } from "./audio-physics.js";
import { createPhysicsDiagnosticsState, inspectPhysicsFrame } from "./physics/physics-diagnostics.js";
import { createPhysicsVehicleContext } from "./physics/index.js";
import { createVehicleSetupConfig, createRandomVehicleSetup, hashPhysicsSeed } from "./physics/vehicle-setup.js";
import { createVehicleDynamicsState, stepVehicleDynamics, resetVehicleDynamicsState } from "./physics/vehicle-dynamics.js";
import { createCollisionDamageState, resetCollisionDamageState, advanceCollisionDamageStep, resolveCollisionEvent, getCollisionDamageEffects, getVehicleContactPointLocal } from "./physics/collision-damage.js";
import { createPowertrainState, stepPowertrain, requestTransmissionShift, getGearSpeedAtRPM, getGearRatio } from "./physics/powertrain.js";
import { createEnduranceState, resetEnduranceState, setEnduranceEnabled, selectPitTyreCompound, getTyreConditionInputs, advanceFuelState, advanceTyreEndurance, getEstimatedFuelRangeKm } from "./physics/endurance.js";
import { createPitLaneLayout, createPitStopState, requestPitStop, updatePitStopState, buildPitLaneLineData } from "./physics/pit-stop.js";
import ferrariPhysicsConfig from "../cars/ferrari/js/physics-config.js";
import porschePhysicsConfig from "../cars/porsche/js/physics-config.js";
import { getKeyboardBindings, getBoundKeyCode, formatKeyboardCode } from "../ui/js/keyboard-bindings.js";
(() => {
  const canvas = document.getElementById("carCanvas");
  const stage = document.querySelector(".stage");
  const loading = document.getElementById("loading");
  const loadTitle = document.getElementById("loadTitle");
  const loadSub = document.getElementById("loadSub");
  const progressBar = document.getElementById("progressBar");
  const status = document.querySelector(".status");
  const autoButton = document.getElementById("autoRotate");
  const steeringWheel = document.getElementById("steeringWheel");
  const accelerator = document.getElementById("accelerator");
  const brakePedal = document.getElementById("brake");
  const steerValue = document.getElementById("steerValue");
  const throttleValue = document.getElementById("throttleValue");
  const brakeValue = document.getElementById("brakeValue");
  const absLevelControl = document.getElementById("absLevel");
  const tcLevelControl = document.getElementById("tcLevel");
  const stabilityControlInput = document.getElementById("stabilityControl");
  const brakeBalanceControl = document.getElementById("brakeBalance");
  const physicsModeControl = document.getElementById("physicsMode");
  const engineMapControl = document.getElementById("engineMap");
  const hybridDeploymentControl = document.getElementById("hybridDeployment");
  const tyreCompoundControl = document.getElementById("tyreCompound");
  const frontTyrePressureControl = document.getElementById("frontTyrePressure");
  const rearTyrePressureControl = document.getElementById("rearTyrePressure");
  const suspensionPresetControl = document.getElementById("suspensionPreset");
  const differentialPresetControl = document.getElementById("differentialPreset");
  const feedbackIntensityControl = document.getElementById("feedbackIntensity");
  const mobileHapticsControl = document.getElementById("mobileHaptics");
  const headlightsButton = document.getElementById("headlightsToggle");
  const wipersButton = document.getElementById("wipersToggle");
  const speedValue = document.getElementById("speedValue");
  const racePositionPanel = document.getElementById("racePosition");
  const racePositionValue = document.getElementById("racePositionValue");
  const racePositionCount = document.getElementById("racePositionCount");
  const raceLapPanel = document.getElementById("raceLap");
  const raceLapNumber = document.getElementById("raceLapNumber");
  const raceLapTotal = document.getElementById("raceLapTotal");
  const mpRaceResultsOverlay = document.getElementById("mpRaceResultsOverlay");
  const mpRaceResultsRows = document.getElementById("mpRaceResultsRows");
  const mpRaceResultsTitle = document.getElementById("mpRaceResultsTitle");
  const mpRaceResultsSubtitle = document.getElementById("mpRaceResultsSubtitle");
  const mpRaceResultsButton = document.getElementById("mpRaceResultsButton");
  const mpRaceResultsClose = document.getElementById("mpRaceResultsClose");
  const soloRaceHUD = document.getElementById("soloRaceHUD");
  const soloRaceModeLabel = document.getElementById("soloRaceModeLabel");
  const soloRaceGridLabel = document.getElementById("soloRaceGridLabel");
  const soloRaceLapNumber = document.getElementById("soloRaceLapNumber");
  const soloRaceLapTotal = document.getElementById("soloRaceLapTotal");
  const soloRaceCurrentTime = document.getElementById("soloRaceCurrentTime");
  const soloRaceBestTime = document.getElementById("soloRaceBestTime");
  const soloRacePreviousTime = document.getElementById("soloRacePreviousTime");
  const soloRaceSectorTimes = document.getElementById("soloRaceSectorTimes");
  const soloRaceStatus = document.getElementById("soloRaceStatus");
  const soloGhostToggle = document.getElementById("soloGhostToggle");
  const soloRaceModeControl = document.getElementById("soloRaceMode");
  const enduranceHUD = document.getElementById("enduranceHUD");
  const fuelLevelValue = document.getElementById("fuelLevelValue");
  const fuelRangeValue = document.getElementById("fuelRangeValue");
  const tyreWearValue = document.getElementById("tyreWearValue");
  const tyreCompoundValue = document.getElementById("tyreCompoundValue");
  const pitStatusValue = document.getElementById("pitStatusValue");
  const pitRequestButton = document.getElementById("pitRequestButton");
  const enduranceEnabledControl = document.getElementById("enduranceEnabled");
  const enduranceTyreCompoundControl = document.getElementById("enduranceTyreCompound");
  const enduranceStartingFuelControl = document.getElementById("enduranceStartingFuel");
  const pitChangeTyresControl = document.getElementById("pitChangeTyres");
  const pitRefuelControl = document.getElementById("pitRefuel");
  const pitRepairControl = document.getElementById("pitRepair");
  const soloRaceLapsControl = document.getElementById("soloRaceLaps");
  const soloAiCountControl = document.getElementById("soloAiCount");
  const soloAiDifficultyControl = document.getElementById("soloAiDifficulty");
  const soloTrackSeedControl = document.getElementById("soloTrackSeed");
  const soloGhostEnabledControl = document.getElementById("soloGhostEnabled");
  const raceStartOverlay = document.getElementById("raceStartOverlay");
  const raceSignal = document.getElementById("raceSignal");
  const raceStartKicker = document.getElementById("raceStartKicker");
  const raceStartTitle = document.getElementById("raceStartTitle");
  const raceStartSubtitle = document.getElementById("raceStartSubtitle");
  const damageValue = document.getElementById("damageValue");
  const damageWarning = document.getElementById("damageWarning");
  const rpmValue = document.getElementById("rpmValue");
  const clutchPedal = document.getElementById("clutch");
  const startEngineButton = document.getElementById("startEngine");
  const startEngineDriveButton = document.getElementById("startEngineDriveMode");
  const appShell = document.querySelector(".app");
  const modeHome = document.getElementById("modeHome");
  const modeGrid = document.getElementById("modeGrid");
  const worldPicker = document.getElementById("worldPicker");
  const worldPickerError = document.getElementById("worldPickerError");
  const randomTrackLength = document.getElementById("randomTrackLength");
  const returnHomeButton = document.getElementById("returnHome");
  let currentExperience = "menu";
  let drivingModeOwnsFullscreen = false;
  const gearGate = document.getElementById("gearGate");
  const gearKnob = document.getElementById("gearKnob");
  const knobLabel = document.getElementById("knobLabel");
  const gearBox = document.getElementById("gearBox");
  const gearPod = document.querySelector(".gear-pod");
  const gearValue = document.getElementById("gearValue");
  const transmissionTypeLabel = document.getElementById("transmissionTypeLabel");
  const transmissionModeButton = document.getElementById("transmissionMode");
  const authenticShiftControls = document.getElementById("authenticShiftControls");
  const paddleDownButton = document.getElementById("paddleDown");
  const paddleUpButton = document.getElementById("paddleUp");
  const authenticNeutralButton = document.getElementById("authNeutral");
  const authenticReverseButton = document.getElementById("authReverse");
  const hybridTelemetry = document.getElementById("hybridTelemetry");
  const hybridSocValue = document.getElementById("hybridSocValue");
  const clutchValue = document.getElementById("clutchValue");
  const driveMsg = document.getElementById("driveMsg");
  const distValue = document.getElementById("distValue");
  const carSelector = document.getElementById("carSelector");
  const carTitle = document.getElementById("carTitle");
  const footerNote = document.getElementById("footerNote");
  const multiplayerToggle = document.getElementById("multiplayerToggle");
  const multiplayerPanel = document.getElementById("multiplayerPanel");
  const multiplayerClose = document.getElementById("mpClose");
  const mpStatus = document.getElementById("mpStatus");
  const mpStats = document.getElementById("mpStats");
  const mpRoster = document.getElementById("mpRoster");
  const mpRoomCode = document.getElementById("mpRoomCode");
  const mpDisplayCode = document.getElementById("mpDisplayCode");
  const mpPlayerCount = document.getElementById("mpPlayerCount");
  const mpLobbyTitle = document.getElementById("mpLobbyTitle");
  const mpLobbyKicker = document.getElementById("mpLobbyKicker");
  const mpLobbySubtitle = document.getElementById("mpLobbySubtitle");
  const mpLobbyReady = document.getElementById("mpLobbyReady");
  const mpOptionsView = document.getElementById("mpOptionsView");
  const mpCreateView = document.getElementById("mpCreateView");
  const mpJoinView = document.getElementById("mpJoinView");
  const mpRoomLobbyView = document.getElementById("mpRoomLobbyView");
  const mpAdvancedSettings = document.querySelector(".mp-advanced");
  const mpReadyButton = document.getElementById("mpReadyButton");
  const mpStartGameButton = document.getElementById("mpStartGameButton");
  const resetCameraButton = document.getElementById("resetCameraButton");
  const mpRaceConfigLine = document.getElementById("mpRaceConfigLine");
  const mpWorldSetup = document.getElementById("mpWorldSetup");
  const mpRandomTrackLength = document.getElementById("mpRandomTrackLength");
  const mpLapCount = document.getElementById("mpLapCount");
  const mpWorldProgress = document.getElementById("mpWorldProgress");
  const mpWorldProgressTitle = document.getElementById("mpWorldProgressTitle");
  const mpWorldProgressValue = document.getElementById("mpWorldProgressValue");
  const mpWorldProgressBar = document.getElementById("mpWorldProgressBar");
  const mpWorldProgressText = document.getElementById("mpWorldProgressText");
  let renderer, scene, camera, orbit, carRoot, environmentTarget, racingSkyTexture;
  let circuitMap = null;
  let randomCircuitMap = null;
  let raceTrackGeometry = null;
  let soloRaceGeometry = null;
  let soloRaceSession = null;
  let soloRaceGridLocked = false;
  let soloRaceCountdownActive = false;
  let soloRaceCountdownStartedAt = 0;
  let soloRaceCountdownPhase = "";
  let soloRaceCurrentRecord = null;
  let soloRaceGhostSamples = [];
  let soloRaceGhostVehicle = null;
  let soloRaceGhostTilt = null;
  let soloRaceGhostWheelRig = [];
  let soloRaceGhostMaterials = [];
  let soloRaceLastLapEventAt = 0;
  let soloAiField = null;
  let soloAiVisuals = [];
  let soloAiPlayerProgressM = 0;
  let raceProgressTracker = null;
  let raceProgressDistance = 0;
  let raceTrackingActive = false;
  let racePosition = 1;
  let raceDriverCount = 1;
  let racePositionsByUser = new Map();
  let raceParticipantIds = [];
  let raceParticipantSnapshots = new Map();
  let multiplayerRaceResultsComplete = false;
  let multiplayerRaceStartAtPerf = 0;
  let lastRaceStandingsAt = 0;
  let lastRaceProgressAt = 0;
  let multiplayerRaceLapCount = 3;
  let multiplayerGridLocked = false;
  let multiplayerCountdownActive = false;
  let multiplayerRaceStarted = false;
  let multiplayerRaceFinished = false;
  let multiplayerCountdownStartedAt = 0;
  let multiplayerCountdownPhase = "";
  let multiplayerGreenShownAt = 0;
  let carAudioLoadPromise = Promise.resolve();
  let activeModelId = null;
  let modelLoadToken = 0;
  const modelBlobCache = /* @__PURE__ */ new Map();
  const modelBlobLoads = /* @__PURE__ */ new Map();
  const modelSceneTemplateCache = /* @__PURE__ */ new Map();
  const modelSceneTemplateLoads = /* @__PURE__ */ new Map();
  const sharedModelGeometries = new Set();
  const sharedModelMaterials = new Set();
  const sharedModelTextures = new Set();
  let wheelRig = [];
  let carPivot, carTilt, keyLight;
  let multiplayerSpawnSlot = -1;
  let multiplayerGridPrepared = false;
  let multiplayerGridStartPending = false;
  let collisionDamageState = createCollisionDamageState();
  let vehicleDamage = 0;
  let damageSmokeGroup = null, damageSmokeParticles = [], damageSmokeTexture = null;
  let damageHeadlightMaterials = new Map();
  let headlightsEnabled = false;
  let wipersEnabled = false;
  let vehicleWiperPivot = null;
  let lastSuspensionFeedbackAt = -Infinity;
  let engineVibrationPhase = 0;
  let chaseCam = true, orbitDragging = false;
  let raceCameraTransition = null;
  let manualOrbitInteraction = false;
  let autoGear = false, autoRange = "D", autoClutch = false, autoShifting = false, autoShiftTime = 0, autoTarget = 0;
  const carPos = new THREE.Vector3();
  let lastTrackPositionPublish = 0;
  function publishTrackPlayerPosition() {
    const profile = mpClient?.getProfiles?.()?.[mpClient?.userId] || {};
    window.dispatchEvent(new CustomEvent("simulator:player-position", {
      detail: {
        x: carPos.x,
        z: carPos.z,
        heading: carHeading,
        speed: vehicleSpeed,
        color: currentExperience === "multiplayer" ? profile.color || "#ff4d5e" : null
      }
    }));
  }
  /*  Publish the active world's backend road alignment to the minimap/full-lap HUD. */
  function publishActiveRoadAlignment(map = circuitMap) {
    if (!map) return false;
    const roadAlignment = map.roadAlignment || null;
    const alignmentPoints = Array.isArray(roadAlignment?.points) ? roadAlignment.points : null;
    const centerline = alignmentPoints ? alignmentPoints.map((point) => ({ x: point.x, z: point.z })) : Array.isArray(map.centerline) ? map.centerline : null;
    if (!centerline || centerline.length < 2) return false;
    window.dispatchEvent(new CustomEvent("simulator:map-generated", {
      detail: {
        name: map.name || "ACTIVE TRACK",
        roadAlignment,
        centerline,
        roadWidth: roadAlignment?.roadWidth || map.roadWidth,
        spawn: map.spawn,
        corners: map.corners,
        start: map.start,
        closed: roadAlignment?.closed ?? true
      }
    }));
    return true;
  }
  let carHeading = 0, wheelBase = 2.7, wheelRadius = 0.35, odometer = 0;
  let prevSpeed = 0, longAccelSmooth = 0, latAccelSmooth = 0, pitchAngle = 0, rollAngle = 0;
  const initialOffset = new THREE.Vector3();
  const UP = new THREE.Vector3(0, 1, 0);
  const suspensionRaycaster = new THREE.Raycaster();
  const suspensionRayDirection = new THREE.Vector3(0, -1, 0);
  const suspensionRayOrigin = new THREE.Vector3();
  let suspensionRoadHeights = [0, 0, 0, 0];
  let wheelRoadSurfaceSamples = Array.from({ length: 4 }, () => ({ surfaceType: 'dry-asphalt', worldX: 0, worldZ: 0 }));
  let suspensionSurfaceSampleCounter = 0;
  let physicsTelemetryOverlayEl = null;
  let environmentInputsCache = null, environmentInputsReadAt = 0, cachedEnvironmentControls = null;
  let loaded = false;
  let lastFrame = 0;
  const physicsClock = new FixedStepClock({ hz: 120, maxSubSteps: 12, maxFrameDelta: 0.1 });
  const physicsConfigByModel = Object.freeze({ laferrari: ferrariPhysicsConfig, porsche992: porschePhysicsConfig });
  let activePhysicsContext = null;
  let fourWheelPhysicsState = null;
  let wheelPhysicsLayout = [];
  let requestedDriveForceN = 0;
  let requestedBrakeForceN = 0;
  let requestedWheelDriveTorquesNm = [0, 0, 0, 0];
  let powertrainState = null;
  let engineThermalState = null;
  let enduranceState = null;
  let enduranceUiAccumulator = 0;
  let fuelStarvationTimerSeconds = 0;
  let pitLaneLayout = null;
  let pitStopState = createPitStopState(null);
  let pitLaneVisualGroup = null;
  let authenticTransmissionMode = false;
  const physicsDiagnosticsState = createPhysicsDiagnosticsState();
  let physicsTelemetryElapsedSeconds = 0;
  let physicsTelemetryPublishAccumulator = 0;
  let physicsPreviousState = null;
  let physicsCurrentState = null;
  const lastRenderedPhysicsPosition = new THREE.Vector3();
  let lastUiRenderTime = 0;
  let lastPerformanceScaleAt = 0;
  let frameTimeEmaMs = 16.7;
  // Render distance. Barricades stay visible (as simplified real meshes) out to 1500 m, the
  // fog is ~fully opaque by 1550 m and the camera far plane (1700 m) sits behind it, so
  // nothing visibly pops in or out at the horizon.
  const DRIVE_FOG_NEAR_M = 450;
  const DRIVE_FOG_FAR_M = 1550;
  const DRIVE_CAMERA_FAR_M = 1700;
  const DRIVE_CAMERA_NEAR_M = 0.3;
  let renderPixelRatioCap = 1.25;
  let renderPixelRatioFloor = 0.9;
  let orbitDampingFrames = 0;
  let wheelSpinAngle = 0;
  let vehicleSpeed = 0;
  let engineRPM = 0;
  let currentYawRate = 0;
  let mpClient = null;
  let MultiplayerClientClass = null;
  let multiplayerStartInProgress = false;
  async function loadMultiplayerClientClass() {
    if (MultiplayerClientClass) return MultiplayerClientClass;
    const module = await import("./multiplayer.js");
    if (!module || typeof module.MultiplayerClient !== "function") throw new Error("The multiplayer module did not provide a client.");
    MultiplayerClientClass = module.MultiplayerClient;
    return MultiplayerClientClass;
  }
  let remoteProfiles = {};
  let localMultiplayerNameTag = null;
  const remoteCarViews = /* @__PURE__ */ new Map();
  const remoteTemplateCache = /* @__PURE__ */ new Map();
  const pendingRemoteBuilds = /* @__PURE__ */ new Map();
  let shakeImpulse = 0, lastHapticAt = 0;
  let throttle = 0;
  let throttleTarget = 0;
  let brake = 0;
  let brakeTarget = 0;
  let steeringAngle = 0;
  let steeringTarget = 0;
  let steeringPointerId = null;
  let steeringLastPointerAngle = null;
  let keyboardSteering = /* @__PURE__ */ new Set();
  let tiltSteeringEnabled = false, tiltSteeringCenter = null, tiltSteeringValue = 0;
  let wheelSpinAxis = new THREE.Vector3(1, 0, 0);
  const wheelSpinQuaternion = new THREE.Quaternion();
  const wheelSteerQuaternion = new THREE.Quaternion();
  const initialCameraPosition = new THREE.Vector3();
  const initialTarget = new THREE.Vector3();
  const modelCenter = new THREE.Vector3();
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  function readDriverAssistSettings() {
    const configuredBias = activePhysicsContext?.config?.braking?.frontBias ?? 0.62;
    const balanceValue = brakeBalanceControl?.value ?? "vehicle";
    return {
      absLevel: clamp(Number(absLevelControl?.value ?? 3) || 0, 0, 5),
      tcLevel: clamp(Number(tcLevelControl?.value ?? 3) || 0, 0, 5),
      stabilityControl: stabilityControlInput?.value !== "off",
      brakeBalance: balanceValue === "vehicle" ? configuredBias : clamp(Number(balanceValue) / 100, 0.5, 0.8)
    };
  }
  function readVehicleSetupSettings() {
    return {
      physicsMode: physicsModeControl?.value === "random" ? "random" : "custom",
      engineMap: engineMapControl?.value || "road",
      hybridDeployment: hybridDeploymentControl?.value || "boost",
      tyreCompound: tyreCompoundControl?.value || "medium",
      frontTyrePressureKPa: Number(frontTyrePressureControl?.value),
      rearTyrePressureKPa: Number(rearTyrePressureControl?.value),
      suspensionPreset: suspensionPresetControl?.value || "sport",
      differentialPreset: differentialPresetControl?.value || "balanced"
    };
  }
  function updateVehicleSetupStatus(settings = readVehicleSetupSettings()) {
    const statusNode = document.getElementById("carSetupStatus");
    if (!statusNode || !activeModelId) return;
    const vehicleName = activeModelId === "porsche992" ? "Porsche GT3 R" : "LaFerrari";
    const pressureFront = Number.isFinite(settings.frontTyrePressureKPa) ? settings.frontTyrePressureKPa : activePhysicsContext?.config?.tyres?.coldPressureKPa?.front;
    const pressureRear = Number.isFinite(settings.rearTyrePressureKPa) ? settings.rearTyrePressureKPa : activePhysicsContext?.config?.tyres?.coldPressureKPa?.rear;
    const labels = {
      engineMap: { road: "Road", sport: "Sport", wet: "Wet" },
      tyreCompound: { soft: "Soft", medium: "Medium", hard: "Hard", intermediate: "Intermediate", wet: "Wet" },
      suspensionPreset: { road: "Road", sport: "Sport", track: "Track" },
      differentialPreset: { open: "Open", balanced: "Balanced", locked: "High lock" },
      hybridDeployment: { balanced: "Balanced", boost: "Boost", harvest: "Harvest" }
    };
    const enduranceCompoundIsActive = currentExperience === "open-world" && Boolean(enduranceState?.enabled);
    const activeCompound = enduranceCompoundIsActive
      ? (enduranceState.selectedCompound || enduranceTyreCompoundControl?.value || settings.tyreCompound)
      : settings.tyreCompound;
    const parts = [
      `${settings.physicsMode === "random" ? "RANDOM" : "CUSTOM"} PHYSICS`,
      `${vehicleName} LIVE`,
      `${labels.engineMap[settings.engineMap] || "Road"} map`,
      `${labels.tyreCompound[activeCompound] || "Medium"} tyres${enduranceCompoundIsActive ? " (endurance)" : ""}`,
      `F/R ${Math.round(pressureFront)} / ${Math.round(pressureRear)} kPa`,
      `${labels.suspensionPreset[settings.suspensionPreset] || "Sport"} suspension`,
      `${labels.differentialPreset[settings.differentialPreset] || "Balanced"} differential`
    ];
    if (activeModelId === "laferrari") parts.push(`${labels.hybridDeployment[settings.hybridDeployment] || "Boost"} HY-KERS`);
    statusNode.textContent = `APPLIED TO LIVE PHYSICS · ${parts.join(" · ")}`;
    statusNode.dataset.applied = "true";
  }
  function applyActiveVehicleSetup() {
    if (!activeModelId) return false;
    const baseConfig = physicsConfigByModel[activeModelId];
    if (!baseConfig) return false;
    const setup = readVehicleSetupSettings();
    const runtimeConfig = createVehicleSetupConfig(baseConfig, setup);
    activePhysicsContext = createPhysicsVehicleContext(activeModelId, runtimeConfig);
    if (enduranceState?.vehicleId === activeModelId) {
      const useEnduranceCompound = currentExperience === "open-world" && enduranceState.enabled;
      const selectedCompound = useEnduranceCompound
        ? (enduranceState.selectedCompound || enduranceTyreCompoundControl?.value || setup.tyreCompound)
        : runtimeConfig.tyres.setupCompound;
      enduranceState.selectedCompound = selectedCompound;
      enduranceState.tyres.forEach((tyre, index) => {
        const axle = index < 2 ? "front" : "rear";
        tyre.compound = selectedCompound;
        tyre.coldPressureKPa = runtimeConfig.tyres.coldPressureKPa[axle];
        tyre.targetHotPressureKPa = runtimeConfig.tyres.targetHotPressureKPa[axle];
      });
    }
    updateVehicleSetupStatus(setup);
    return true;
  }
  let physicsProfileToastTimer = 0;
  function showPhysicsProfileToast() {
    const toast = document.getElementById("physicsProfileToast");
    if (!toast || !activePhysicsContext?.config) return;
    const setup = activePhysicsContext.config.setup || readVehicleSetupSettings();
    const vehicleName = activeModelId === "porsche992" ? "PORSCHE 911 GT3 R" : "FERRARI LAFERRARI";
    const map = ({ road: "ROAD", sport: "SPORT", wet: "WET" })[setup.engineMap] || "ROAD";
    const tyre = String(setup.tyreCompound || "medium").toUpperCase();
    const suspension = ({ road: "ROAD", sport: "SPORT", track: "TRACK" })[setup.suspensionPreset] || "SPORT";
    const differential = ({ open: "OPEN", balanced: "BALANCED", locked: "HIGH LOCK" })[setup.differentialPreset] || "BALANCED";
    const frontPressure = Math.round(Number(setup.frontTyrePressureKPa) || 0);
    const rearPressure = Math.round(Number(setup.rearTyrePressureKPa) || 0);
    const details = [
      `${map} engine map`, `${tyre} tyres`, `F/R ${frontPressure}/${rearPressure} kPa`,
      `${suspension} suspension`, `${differential} differential`
    ];
    if (activeModelId === "laferrari") details.push(`${String(setup.hybridDeployment || "boost").toUpperCase()} HY-KERS`);
    const title = document.getElementById("physicsProfileToastTitle");
    const kicker = document.getElementById("physicsProfileToastKicker");
    const body = document.getElementById("physicsProfileToastDetails");
    if (kicker) kicker.textContent = `${vehicleName} · SESSION SETUP`;
    if (title) title.textContent = setup.physicsMode === "random" ? "RANDOM PHYSICS SELECTED" : "CUSTOM PHYSICS SELECTED";
    if (body) body.textContent = details.join("  ·  ");
    toast.dataset.mode = setup.physicsMode === "random" ? "random" : "custom";
    toast.hidden = false;
    toast.classList.remove("is-visible");
    requestAnimationFrame(() => toast.classList.add("is-visible"));
    window.clearTimeout(physicsProfileToastTimer);
    physicsProfileToastTimer = window.setTimeout(() => {
      toast.classList.remove("is-visible");
      window.setTimeout(() => { toast.hidden = true; }, 260);
    }, 5600);
  }
  function writeVehicleSetupControls(settings) {
    const fields = {
      physicsMode: settings.physicsMode || "custom",
      engineMap: settings.engineMap,
      hybridDeployment: settings.hybridDeployment,
      tyreCompound: settings.tyreCompound,
      frontTyrePressure: settings.frontTyrePressureKPa,
      rearTyrePressure: settings.rearTyrePressureKPa,
      suspensionPreset: settings.suspensionPreset,
      differentialPreset: settings.differentialPreset
    };
    for (const [id, value] of Object.entries(fields)) {
      const control = document.getElementById(id);
      if (control && value !== undefined && value !== null) control.value = String(value);
    }
    const homeMode = document.getElementById("physicsModeHome");
    if (homeMode) homeMode.value = fields.physicsMode;
  }
  function applySessionVehiclePhysicsSetup(seedSource) {
    if (!activeModelId) return false;
    const baseConfig = physicsConfigByModel[activeModelId];
    if (!baseConfig) return false;
    let settings = readVehicleSetupSettings();
    if (settings.physicsMode === "random") {
      const seed = hashPhysicsSeed(`${String(seedSource)}|${activeModelId}|vehicle-physics-v2`);
      settings = createRandomVehicleSetup(baseConfig, seed);
      writeVehicleSetupControls(settings);
    }
    if (!applyActiveVehicleSetup()) return false;
    const appliedSetup = activePhysicsContext?.config?.setup || settings;
    if (appliedSetup.physicsMode === "random") {
      window.dispatchEvent(new CustomEvent("fp:physics-profile-applied", {
        detail: {
          mode: "random",
          vehicleId: activeModelId,
          randomSeed: appliedSetup.randomSeed,
          settings: { ...appliedSetup }
        }
      }));
    }
    return true;
  }
  const vehicleSetupControlIds = [engineMapControl, hybridDeploymentControl, tyreCompoundControl,
    frontTyrePressureControl, rearTyrePressureControl, suspensionPresetControl, differentialPresetControl]
    .filter(Boolean);
  for (const control of vehicleSetupControlIds) {
    const apply = () => {
      if (applyActiveVehicleSetup()) {
        const statusNode = document.getElementById("carSetupStatus");
        if (statusNode) statusNode.dataset.applied = "true";
      }
    };
    control.addEventListener("change", apply);
    if (control.type === "range") control.addEventListener("input", apply);
  }
  const smooth = (current, target, rate, dt) => current + (target - current) * (1 - Math.exp(-rate * dt));
  const STEERING_WHEEL_LIMIT = 360;
  /*  Lower gain keeps small phone movements from causing sharp steering inputs. */
  const TILT_STEERING_GAIN = 6;
  const STEERING_ROAD_MAX_DEG = 34;
  const KEYBOARD_STEERING_ANGLE = STEERING_WHEEL_LIMIT * (48 / 135);
  function steeringPointerAngle(clientX, clientY) {
    const rect = steeringWheel.getBoundingClientRect();
    return Math.atan2(
      clientY - (rect.top + rect.height / 2),
      clientX - (rect.left + rect.width / 2)
    );
  }
  function beginSteeringPointer(clientX, clientY) {
    steeringLastPointerAngle = steeringPointerAngle(clientX, clientY);
  }
  /*  Steering-wheel roll of the phone, in degrees. Positive = phone turned counter-clockwise (left turn).
     Uses the direction of "world up" in the device frame (third row of the W3C rotation matrix Rz(a)Rx(b)Ry(g)),
     so it needs no alpha, has no gimbal problem when the phone is held upright, and is corrected for the screen
     orientation (portrait / landscape / reversed). */
  function deviceTiltValue(event) {
    const b = event.beta, g = event.gamma;
    if (!Number.isFinite(b) || !Number.isFinite(g)) return NaN;
    const rad = Math.PI / 180;
    const ux = -Math.cos(b * rad) * Math.sin(g * rad);
    const uy = Math.sin(b * rad);
    const angle = ((screen.orientation?.angle ?? window.orientation ?? 0) % 360 + 360) % 360 * rad;
    const sx = ux * Math.cos(angle) - uy * Math.sin(angle);
    const sy = ux * Math.sin(angle) + uy * Math.cos(angle);
    if (Math.hypot(sx, sy) < 0.3) return NaN;
    /*  phone lying nearly flat: roll is undefined, ignore */
    return Math.atan2(sx, sy) / rad;
  }
  function handleTiltSteering(event) {
    if (!tiltSteeringEnabled) return;
    const raw = deviceTiltValue(event);
    if (!Number.isFinite(raw)) return;
    if (tiltSteeringCenter === null) {
      tiltSteeringCenter = raw;
      tiltSteeringValue = 0;
      return;
    }
    let offset = raw - tiltSteeringCenter;
    if (offset > 180) offset -= 360;
    if (offset < -180) offset += 360;
    const deadZone = 3;
    const adjusted = Math.abs(offset) <= deadZone ? 0 : Math.sign(offset) * (Math.abs(offset) - deadZone);
    tiltSteeringValue = clamp(-adjusted * TILT_STEERING_GAIN, -STEERING_WHEEL_LIMIT, STEERING_WHEEL_LIMIT);
    /*  left tilt -> negative = steer left */
  }
  async function toggleTiltSteering() {
    const button = document.getElementById("tiltSteering");
    if (tiltSteeringEnabled) {
      tiltSteeringEnabled = false;
      tiltSteeringCenter = null;
      tiltSteeringValue = 0;
      appShell?.classList.remove("tilt-steering-active");
      window.removeEventListener("deviceorientation", handleTiltSteering);
      button?.classList.remove("active");
      if (button) button.textContent = "Tilt steering: OFF";
      if (driveMsg) {
        driveMsg.textContent = "TILT STEERING OFF";
        driveMsg.className = "drive-msg show warn";
        setTimeout(() => driveMsg.classList.remove("show"), 1200);
      }
      return;
    }
    try {
      if (!window.isSecureContext && location.hostname !== "localhost" && location.hostname !== "127.0.0.1") throw new Error("Tilt steering requires a secure HTTPS connection.");
      if (!("DeviceOrientationEvent" in window)) throw new Error("This device does not provide motion sensors. Use the steering wheel instead.");
      if (typeof DeviceOrientationEvent.requestPermission === "function") {
        const permission = await DeviceOrientationEvent.requestPermission();
        if (permission !== "granted") throw new Error("Motion sensor permission was not granted.");
      }
      tiltSteeringEnabled = true;
      tiltSteeringCenter = null;
      tiltSteeringValue = 0;
      appShell?.classList.add("tilt-steering-active");
      window.addEventListener(
        "deviceorientation",
        handleTiltSteering,
        {
          passive: true
        }
      );
      if (!window.__tiltOrientationBound) {
        window.__tiltOrientationBound = true;
        const recentre = () => {
          tiltSteeringCenter = null;
        };
        window.addEventListener("orientationchange", recentre);
        screen.orientation?.addEventListener?.("change", recentre);
      }
      button?.classList.add("active");
      if (button) button.textContent = "Tilt steering: ON";
      if (driveMsg) {
        driveMsg.textContent = "HOLD PHONE STRAIGHT · TILT LEFT OR RIGHT TO STEER";
        driveMsg.className = "drive-msg show warn";
        setTimeout(() => driveMsg.classList.remove("show"), 2600);
      }
    } catch (error) {
      if (driveMsg) {
        driveMsg.textContent = error?.message || "Tilt steering is not available on this device.";
        driveMsg.className = "drive-msg show danger";
        setTimeout(() => driveMsg.classList.remove("show"), 3e3);
      }
    }
  }
  function moveSteeringPointer(clientX, clientY) {
    if (steeringLastPointerAngle === null) {
      beginSteeringPointer(clientX, clientY);
      return;
    }
    const nextAngle = steeringPointerAngle(clientX, clientY);
    let delta = nextAngle - steeringLastPointerAngle;
    if (delta > Math.PI) delta -= Math.PI * 2;
    else if (delta < -Math.PI) delta += Math.PI * 2;
    steeringLastPointerAngle = nextAngle;
    steeringTarget = clamp(
      steeringTarget + THREE.MathUtils.radToDeg(delta),
      -STEERING_WHEEL_LIMIT,
      STEERING_WHEEL_LIMIT
    );
  }
  function triggerFeedback(intensity = 0.2, hapticPattern = null) {
    const feedbackScale = clamp(Number(feedbackIntensityControl?.value ?? 70) / 100, 0, 1);
    shakeImpulse = Math.max(shakeImpulse, clamp(intensity, 0, 1));
    const hapticsAllowed = isTouchDevice && mobileHapticsControl?.checked !== false;
    if (hapticsAllowed && hapticPattern && typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
      const now = performance.now();
      if (now - lastHapticAt > 110) {
        try {
          const pattern = Array.isArray(hapticPattern) ? hapticPattern.map(value => Math.round(clamp(value * feedbackScale, 0, 90))) : Math.round(hapticPattern * feedbackScale);
          if ((Array.isArray(pattern) ? pattern.some(value => value > 0) : pattern > 0)) navigator.vibrate(pattern);
          lastHapticAt = now;
        } catch (_) {
        }
      }
    }
  }
  function updateScreenShake(dt, time) {
    shakeImpulse = Math.max(0, shakeImpulse - dt * 3.8);
    const rpm = Math.max(0, powertrainState?.engineRPM || engineRPM);
    const engineLoad = Math.abs(Number(powertrainState?.engineTorqueNm) || 0) / Math.max(150, activePhysicsContext?.config?.powertrain?.engine?.torqueCurve?.reduce((max, point) => Math.max(max, point.torqueNm), 0) || 700);
    const engineVibration = engineRunning && !engineStalled
      ? (0.006 + clamp(rpm / 9500, 0, 1) * 0.012 + clamp(engineLoad, 0, 1) * 0.009)
      : 0;
    const damageVibration = getCollisionDamageEffects(collisionDamageState).vibrationScale * 0.12;
    const suspensionWheels = fourWheelPhysicsState?.suspensionState?.wheels || [];
    const suspensionImpact = suspensionWheels.reduce((value, wheel) => Math.max(value, Math.abs(Number(wheel.compressionRateMps) || 0)), 0);
    const roadVibration = clamp((suspensionImpact - 0.4) / 8, 0, 0.055);
    const slipVibration = (fourWheelPhysicsState?.wheels || []).some(wheel => wheel.wheelSpin || wheel.wheelLocked) ? 0.012 : 0;
    const feedbackScale = clamp(Number(feedbackIntensityControl?.value ?? 70) / 100, 0, 1);
    const amplitude = clamp(Math.max(shakeImpulse, engineVibration, damageVibration, roadVibration, slipVibration) * feedbackScale, 0, 0.18);
    engineVibrationPhase += dt * (rpm / 60) * Math.PI * 2;
    const engineOscillation = engineRunning && !engineStalled ? Math.sin(engineVibrationPhase) * engineVibration * 0.22 * feedbackScale : 0;
    const x = (Math.sin(time * 0.061) * amplitude + engineOscillation) * 2.1;
    const y = (Math.cos(time * 0.047) * amplitude - engineOscillation * 0.6) * 1.15;
    stage.style.transform = `translate3d(${x.toFixed(2)}px,${y.toFixed(2)}px,0)`;
  }
  let feedbackWheelLockActive = false;
  let feedbackWheelSpinActive = false;
  let feedbackKerbActive = false;
  function updatePhysicsDrivenFeedback(physicsState) {
    const wheels = Array.isArray(physicsState?.wheels) ? physicsState.wheels : [];
    const locked = wheels.some(wheel => wheel.wheelLocked === true);
    const spinning = wheels.some(wheel => wheel.wheelSpin === true);
    const onKerb = wheels.some(wheel => String(wheel.surfaceType || '').toLowerCase().includes('kerb'));
    const suspensionRate = (physicsState?.suspensionState?.wheels || []).reduce(
      (maximum, wheel) => Math.max(maximum, Math.abs(Number(wheel.compressionRateMps) || 0)), 0
    );
    const now = performance.now();
    if (locked && !feedbackWheelLockActive) triggerFeedback(0.20, [16, 12]);
    if (spinning && !feedbackWheelSpinActive) triggerFeedback(0.14, [10]);
    if (onKerb && !feedbackKerbActive && now - lastSuspensionFeedbackAt > 220) {
      triggerFeedback(0.24, [18, 13]);
      lastSuspensionFeedbackAt = now;
    }
    if (suspensionRate > 1.85 && now - lastSuspensionFeedbackAt > 280) {
      triggerFeedback(0.22, [16, 12]);
      lastSuspensionFeedbackAt = now;
    }
    feedbackWheelLockActive = locked;
    feedbackWheelSpinActive = spinning;
    feedbackKerbActive = onKerb;
  }
  const GATE = {
    cols: [30, 80, 130, 180],
    NY: 75,
    TOP: 34,
    BOT: 116,
    zone: 7
  };
  // Training mode keeps the existing H-pattern controls. Vehicle-specific
  // operating limits and ratios come from each car's Stage 4 powertrain config.
  const DEFAULT_IDLE_RPM = 1000, DEFAULT_REDLINE_RPM = 9000, DEFAULT_LIMITER_RPM = 8900;
  const MAX_BRAKE_DECEL = 14;
  const AUTO_RANGE_CHANGE_SPEED = 0.8;
  const getActiveEngineSpec = () => activePhysicsContext?.config?.powertrain?.engine || {};
  const getActiveTransmissionSpec = () => activePhysicsContext?.config?.powertrain?.transmission || {};
  const getIdleRPM = () => Math.max(500, getActiveEngineSpec().idleRpm || DEFAULT_IDLE_RPM);
  const getRedlineRPM = () => Math.max(getIdleRPM() + 500, getActiveEngineSpec().redlineRpm || DEFAULT_REDLINE_RPM);
  const getLimiterRPM = () => Math.max(getIdleRPM() + 100, getActiveEngineSpec().limiterRpm || DEFAULT_LIMITER_RPM);
  const getConfiguredGearCount = () => Math.max(1, getActiveTransmissionSpec().gearRatios?.length || activePhysicsContext?.config?.powertrain?.forwardGearCount || 6);
  const getTrainingGearCount = () => Math.min(6, getConfiguredGearCount());
  const SLOT = {
    1: [0, "T"],
    2: [0, "B"],
    3: [1, "T"],
    4: [1, "B"],
    5: [2, "T"],
    6: [2, "B"],
    "-1": [3, "B"]
  };
  let gear = 0;
  let engineRunning = false, engineStarting = false, engineStalled = false;
  let engineLugging = false;
  let engineStartTimer = 0, engineStallTimer = 0;
  let engineStartRequiresClutch = false;
  let clutchPos = 0, clutchTarget = 0, clutchKey = false;
  const clutchPointers = /* @__PURE__ */ new Map();
  const acceleratorPointers = /* @__PURE__ */ new Set();
  const brakePointers = /* @__PURE__ */ new Set();
  let keyboardThrottlePressed = false;
  let keyboardBrakePressed = false;
  const syncPedalTargets = () => {
    const braking = keyboardBrakePressed || brakePointers.size > 0;
    const accelerating = (keyboardThrottlePressed || acceleratorPointers.size > 0) && !braking;
    brakeTarget = braking ? 100 : 0;
    throttleTarget = accelerating ? 100 : 0;
  };
  const touchRoles = /* @__PURE__ */ new Map();
  const isTouchDevice = (navigator.maxTouchPoints || 0) > 0 || window.matchMedia && window.matchMedia("(pointer: coarse)").matches;
  const knob = {
    x: 105,
    y: GATE.NY
  };
  let gateDrag = null, gearOverride = null, gearOverrideTimer = 0, grindTimer = 0;
  const gearLabel = (g) => g === 0 ? "N" : g < 0 ? "R" : String(g);
  const slotPos = (g) => ({
    x: GATE.cols[SLOT[g][0]],
    y: SLOT[g][1] === "T" ? GATE.TOP : GATE.BOT
  });
  function getDrivenWheelMetrics() {
    const drivenAxle = activePhysicsContext?.config?.powertrain?.drivenAxle || "rear";
    const indices = wheelPhysicsLayout.map((wheel, index) => {
      if (drivenAxle === "all") return index;
      if (drivenAxle === "front") return wheel.front ? index : -1;
      return wheel.front ? -1 : index;
    }).filter(index => index >= 0);
    const selected = indices.length ? indices : [2, 3];
    const angularVelocityRadps = selected.reduce((sum, index) => sum + (fourWheelPhysicsState?.wheels?.[index]?.angularVelocityRadps || 0), 0) / selected.length;
    const wheelRadiusM = selected.reduce((sum, index) => sum + (wheelPhysicsLayout[index]?.wheelRadiusM || activePhysicsContext?.config?.wheelRadiusRearM || 0.35), 0) / selected.length;
    return { indices: selected, angularVelocityRadps, wheelRadiusM: Math.max(0.05, wheelRadiusM) };
  }
  function syncTransmissionModeUI() {
    const spec = getActiveTransmissionSpec();
    if (transmissionModeButton) {
      transmissionModeButton.classList.toggle("active", authenticTransmissionMode);
      transmissionModeButton.textContent = authenticTransmissionMode ? "Transmission: Authentic" : "Transmission: H-pattern";
      transmissionModeButton.setAttribute("aria-pressed", String(authenticTransmissionMode));
    }
    if (authenticShiftControls) authenticShiftControls.hidden = !authenticTransmissionMode;
    if (gearBox) gearBox.classList.toggle("authentic-transmission", authenticTransmissionMode);
    if (transmissionTypeLabel) {
      transmissionTypeLabel.textContent = authenticTransmissionMode
        ? (spec.type === "seven-speed-dual-clutch" ? "7-speed DCT" : "6-speed sequential")
        : "6-speed H-pattern training";
    }
    if (hybridTelemetry) hybridTelemetry.hidden = !Boolean(activePhysicsContext?.config?.powertrain?.hybrid?.enabled);
    if (hybridSocValue && powertrainState) hybridSocValue.textContent = `${Math.round((powertrainState.batterySoc || 0) * 100)}%`;
  }
  function setTransmissionMode(enabled) {
    const nextMode = Boolean(enabled);
    if (nextMode === authenticTransmissionMode) return;
    if (Math.abs(vehicleSpeed) > 1.5) {
      driveMsg.textContent = "STOP THE CAR BEFORE CHANGING TRANSMISSION MODE";
      driveMsg.className = "drive-msg show warn";
      return;
    }
    authenticTransmissionMode = nextMode;
    if (nextMode && autoGear) {
      autoGear = false;
      autoClutch = false;
      autoShifting = false;
      syncAutoGearButton();
    }
    // Neutral avoids carrying an H-pattern position into a sequential/DCT layout.
    gear = 0;
    gearOverride = null;
    gearOverrideTimer = 0;
    gateDrag = null;
    knob.x = 105;
    knob.y = GATE.NY;
    if (powertrainState) {
      powertrainState.shiftTimerSeconds = 0;
      powertrainState.shiftTargetGear = null;
      powertrainState.revMatchTargetOmegaRadps = null;
    }
    syncTransmissionModeUI();
    renderControlUI();
  }
  function requestPaddleShift(direction) {
    if (!authenticTransmissionMode || autoGear || !activePhysicsContext || !powertrainState) return false;
    const metrics = getDrivenWheelMetrics();
    // Use road speed as a fallback when braking has locked the driven wheels;
    // wheel spin still takes precedence when the driven tyres are spinning.
    const roadWheelOmega = Math.abs(vehicleSpeed) / metrics.wheelRadiusM;
    const shiftWheelOmega = Math.max(Math.abs(metrics.angularVelocityRadps), roadWheelOmega);
    const result = requestTransmissionShift(powertrainState, {
      direction,
      currentGear: gear,
      drivenWheelAngularVelocityRadps: shiftWheelOmega,
      wheelRadiusM: metrics.wheelRadiusM,
      config: activePhysicsContext.config
    });
    if (!result.accepted) {
      if (result.reason === "downshift-over-rev-protection") {
        driveMsg.textContent = `DOWNSHIFT BLOCKED — TARGET WOULD EXCEED ${Math.round(getRedlineRPM()).toLocaleString("en-US")} RPM`;
        driveMsg.className = "drive-msg show warn";
      }
      return false;
    }
    gear = result.targetGear;
    if (result.targetGear > 0 && SLOT[Math.min(6, result.targetGear)]) {
      const position = slotPos(Math.min(6, result.targetGear));
      knob.x = position.x;
      knob.y = position.y;
    }
    renderControlUI();
    return true;
  }
  function updateClutch(dt) {
    let fingerTarget = 0;
    for (const pointer of clutchPointers.values()) fingerTarget = Math.max(fingerTarget, pointer.target);
    clutchTarget = Math.max(fingerTarget, clutchKey ? 100 : 0, autoClutch ? 100 : 0);
    const rate = clutchPos < clutchTarget ? 18 : clutchPointers.size ? 15 : autoGear ? 6.5 : 3.6;
    clutchPos = clamp(smooth(clutchPos, clutchTarget, rate, dt), 0, 100);
  }
  function gateStep(budget, D, pedal) {
    const G = GATE, cols = G.cols;
    const colTop = (i) => i === 3 ? G.NY : G.TOP;
    const inCol = Math.abs(knob.y - G.NY) > 0.01;
    let ci = -1;
    if (inCol) {
      ci = 0;
      for (let i = 1; i < 4; i++) if (Math.abs(knob.x - cols[i]) < Math.abs(knob.x - cols[ci])) ci = i;
    }
    let best = {
      type: "bar",
      x: clamp(D.x, cols[0], cols[3]),
      y: G.NY
    };
    best.d = Math.hypot(D.x - best.x, D.y - best.y) - (inCol ? 0 : 6);
    for (let i = 0; i < 4; i++) {
      const c = {
        type: "col",
        i,
        x: cols[i],
        y: clamp(D.y, colTop(i), G.BOT)
      };
      c.d = Math.hypot(D.x - c.x, D.y - c.y) - (inCol && ci === i ? 6 : 0);
      if (c.d < best.d) best = c;
    }
    let ty = best.y;
    if (best.type === "col") {
      const i = best.i;
      if (gear === 0 && pedal < 0.5) {
        const lo = colTop(i) + (i === 3 ? 0 : 14), hi = G.BOT - 14;
        if ((best.y < lo - 1 || best.y > hi + 1) && (gateDrag || gearOverride)) grindTimer = 0.9;
        ty = clamp(ty, lo, hi);
      } else {
        const ends = i === 3 ? [G.BOT] : [G.TOP, G.BOT];
        for (const e of ends) if (Math.abs(ty - e) <= 9) ty = e;
      }
    }
    let left = budget;
    const mv = (key, t) => {
      const d = t - knob[key], s = Math.min(Math.abs(d), left);
      knob[key] += Math.sign(d) * s;
      left -= s;
      if (Math.abs(t - knob[key]) < 1e-6) {
        knob[key] = t;
        return true;
      }
      return false;
    };
    if (best.type === "col") {
      if (inCol && ci === best.i) {
        knob.x = cols[best.i];
        mv("y", ty);
      } else {
        if (inCol && !mv("y", G.NY)) return;
        if (mv("x", cols[best.i])) mv("y", ty);
      }
    } else {
      if (inCol && !mv("y", G.NY)) return;
      mv("x", best.x);
    }
  }
  function updateGearbox(dt) {
    if (authenticTransmissionMode) {
      grindTimer = Math.max(0, grindTimer - dt);
      return;
    }
    // Automatic mode still animates the shared H-pattern lever. Keep the
    // drivetrain's selected gear authoritative while the lever travels; in
    // manual mode the reached gate position continues to determine the gear.
    const automaticVisualShift = autoGear;
    const selectedGear = gear;
    const pedal = automaticVisualShift ? 1 : clutchPos / 100;
    const sub = 3, h = dt / sub;
    for (let i = 0; i < sub; i++) {
      let D, speed;
      if (!automaticVisualShift && gateDrag) {
        D = {
          x: gateDrag.px - gateDrag.offX,
          y: gateDrag.py - gateDrag.offY
        };
        speed = 1200;
      } else if (gearOverride) {
        D = gearOverride.neutral ? {
          x: knob.x,
          y: GATE.NY
        } : gearOverride;
        speed = 650;
      } else if (selectedGear !== 0) {
        // The visible H-pattern has six forward slots. A seven-speed
        // automatic uses the sixth slot as its upper-range visual position
        // while the actual D7 ratio remains selected by the powertrain.
        D = slotPos(selectedGear > 0 ? Math.min(6, selectedGear) : selectedGear);
        speed = 500;
      } else {
        D = {
          x: knob.x,
          y: GATE.NY
        };
        speed = 500;
      }
      gateStep(speed * h, D, pedal);
    }
    const ci = GATE.cols.findIndex((c) => Math.abs(knob.x - c) < 0.6);
    let g = 0;
    if (ci >= 0) {
      if (ci !== 3 && Math.abs(knob.y - GATE.TOP) < 0.6) g = [1, 3, 5][ci];
      else if (Math.abs(knob.y - GATE.BOT) < 0.6) g = ci === 3 ? -1 : [2, 4, 6][ci];
    }
    if (!automaticVisualShift) gear = g;
    if (gearOverride) {
      gearOverrideTimer -= dt;
      const reached = gearOverride.neutral ? Math.abs(knob.y - GATE.NY) < 0.6 : Math.hypot(knob.x - gearOverride.x, knob.y - gearOverride.y) < 0.6;
      if (reached || gearOverrideTimer <= 0) gearOverride = null;
    }
    grindTimer = Math.max(0, grindTimer - dt);
  }
  function requestGear(g) {
    const requested = Math.trunc(g);
    if (requested === gear) return;
    if (authenticTransmissionMode && !autoGear) {
      if (requested > 0) {
        driveMsg.textContent = "AUTHENTIC TRANSMISSION — USE THE STEERING-WHEEL PADDLES FOR FORWARD GEARS";
        driveMsg.className = "drive-msg show warn";
        return;
      }
      if (requested < -1) return;
      if (requested === -1 && Math.abs(vehicleSpeed) > AUTO_RANGE_CHANGE_SPEED) {
        driveMsg.textContent = "STOP OR SLOW TO A CRAWL BEFORE SELECTING REVERSE";
        driveMsg.className = "drive-msg show warn";
        return;
      }
      const needsDriverClutchForReverse = requested === -1 && getActiveTransmissionSpec().kind === "sequential-dog";
      if (needsDriverClutchForReverse && clutchPos < 50 && !clutchIsCommanded()) {
        driveMsg.textContent = "HOLD THE CLUTCH BEFORE SELECTING REVERSE";
        driveMsg.className = "drive-msg show warn";
        return;
      }
      gear = requested;
      if (powertrainState) {
        powertrainState.shiftTimerSeconds = 0;
        powertrainState.shiftTargetGear = null;
        powertrainState.revMatchTargetOmegaRadps = null;
      }
      renderControlUI();
      return;
    }
    if (requested < -1 || requested > (autoGear ? getConfiguredGearCount() : getTrainingGearCount())) return;
    if (autoGear) {
      if (requested < 0 && Math.abs(vehicleSpeed) > AUTO_RANGE_CHANGE_SPEED) return;
      const previousGear = gear;
      gear = requested;
      // In automatic mode the gear is selected immediately for powertrain
      // calculations, but the physical shifter graphic moves along the gate
      // path just like it did before the physics refactor.
      gearOverride = requested === 0
        ? { neutral: true }
        : slotPos(requested > 0 ? Math.min(6, requested) : requested);
      gearOverrideTimer = 1.6;
      if (powertrainState && previousGear !== requested) {
        powertrainState.shiftTimerSeconds = Math.max(0.03, getActiveTransmissionSpec().shiftTimeSeconds || 0.12);
        powertrainState.shiftTargetGear = requested;
        if (requested > 0 && previousGear > requested && getActiveTransmissionSpec().revMatching) {
          const metrics = getDrivenWheelMetrics();
          powertrainState.revMatchTargetOmegaRadps = Math.abs(metrics.angularVelocityRadps * getGearRatio(activePhysicsContext.config, requested) * getActiveTransmissionSpec().finalDriveRatio);
        }
      }
      return;
    }
    if (requested !== 0 && clutchPos < 50 && !clutchIsCommanded()) {
      grindTimer = 0.9;
      triggerFeedback(0.48, [24, 18, 24]);
      return;
    }
    gearOverride = requested === 0 ? { neutral: true } : slotPos(requested);
    gearOverrideTimer = 1.6;
  }
  function updateDrivetrain(dt) {
    if (engineStarting) {
      if (engineStartRequiresClutch && !clutchIsCommanded()) {
        engineStartTimer = 0;
        engineStarting = false;
        engineStartRequiresClutch = false;
        if (typeof SND !== "undefined") SND.cancelStart();
        driveMsg.textContent = "START CANCELLED — KEEP THE CLUTCH PRESSED WHILE STARTING IN GEAR";
        driveMsg.className = "drive-msg show danger";
        triggerFeedback(0.28, [24, 18]);
      } else {
        engineStartTimer -= dt;
        if (engineStartTimer <= 0) {
          engineStartTimer = 0;
          engineStarting = false;
          engineStartRequiresClutch = false;
          engineRunning = true;
          engineStalled = false;
          engineStallTimer = 0;
          engineRPM = getIdleRPM();
          if (powertrainState) powertrainState.engineOmegaRadps = engineRPM * Math.PI * 2 / 60;
          triggerFeedback(0.24, [16, 24, 16]);
        }
      }
    }

    const vehicleConfig = activePhysicsContext?.config;
    if (!vehicleConfig || !powertrainState) {
      requestedDriveForceN = 0;
      requestedBrakeForceN = 0;
      requestedWheelDriveTorquesNm = [0, 0, 0, 0];
      return;
    }
    const vehicleMassKg = Math.max(1, vehicleConfig.massKg || 1500);
    const enduranceActive = currentExperience === "open-world" && Boolean(enduranceState?.enabled);
    const pitBrakeDemand = enduranceActive ? clamp(Number(pitStopState?.brakeDemand) || 0, 0, 0.92) : 0;
    const pitThrottleScale = enduranceActive ? clamp(Number(pitStopState?.throttleScale ?? 1), 0, 1) : 1;
    const brakeInput = Math.max(brake / 100, pitBrakeDemand);
    const serviceBrakeForceN = MAX_BRAKE_DECEL * brakeInput * vehicleMassKg;
    const metrics = getDrivenWheelMetrics();
    const fuelAvailable = !enduranceActive || enduranceState.fuel.remainingL > 1e-6;
    const powertrainResult = stepPowertrain(powertrainState, {
      throttle: (throttle / 100) * pitThrottleScale * clamp(Number(fourWheelPhysicsState?.assistState?.driveTorqueScale ?? 1), 0.1, 1),
      fuelAvailable,
      brake: brakeInput,
      brakeForceN: serviceBrakeForceN,
      clutchPedal: clutchPos / 100,
      gear,
      engineRunning: engineRunning && !engineStalled,
      transmissionMode: authenticTransmissionMode ? "authentic" : "training",
      engineMap: engineMapControl?.value || "road",
      hybridDeploymentMode: hybridDeploymentControl?.value || "boost",
      vehicleSpeedMps: vehicleSpeed,
      drivenWheelAngularVelocityRadps: metrics.angularVelocityRadps,
      wheelRadiusM: metrics.wheelRadiusM,
      drivenWheelIndices: metrics.indices
    }, vehicleConfig, dt);

    engineLugging = Boolean(powertrainResult.luggingSeverity > 0.32 && powertrainResult.stallRisk);

    if (enduranceActive) {
      advanceFuelState(enduranceState, dt, {
        combustionPowerW: powertrainResult.combustionPowerW,
        engineRunning: engineRunning && !engineStalled,
        engineRPM: powertrainResult.engineRPM,
        speedMps: vehicleSpeed
      });
      if (powertrainResult.fuelStarved) {
        fuelStarvationTimerSeconds += dt;
        if (fuelStarvationTimerSeconds >= 0.85 && engineRunning) {
          engineRunning = false;
          engineStalled = true;
          engineStarting = false;
          engineRPM = 0;
          powertrainState.engineOmegaRadps = 0;
          driveMsg.textContent = "FUEL EMPTY — ENGINE STOPPED — PIT REFUEL REQUIRED";
          driveMsg.className = "drive-msg show danger";
        }
      } else fuelStarvationTimerSeconds = 0;
    } else fuelStarvationTimerSeconds = 0;
    const engineHealthFactor = getCollisionDamageEffects(collisionDamageState).enginePowerScale;
    const engineThermalScale = getEngineThermalPowerScale(engineThermalState, vehicleConfig);
    const effectiveEnginePowerScale = engineHealthFactor * engineThermalScale;
    requestedWheelDriveTorquesNm = powertrainResult.wheelTorqueNm.map(torque => torque * effectiveEnginePowerScale);
    requestedDriveForceN = powertrainResult.driveForceN * effectiveEnginePowerScale;
    requestedBrakeForceN = Math.max(0, serviceBrakeForceN - powertrainResult.regenBrakeForceN);
    engineRPM = clamp(powertrainResult.engineRPM, 0, getRedlineRPM());
    if (engineThermalState) {
      stepEngineThermal(engineThermalState, {
        combustionPowerW: powertrainResult.combustionPowerW,
        engineRunning: engineRunning && !engineStalled,
        speedMps: Math.abs(vehicleSpeed)
      }, vehicleConfig, dt);
    }

    if (powertrainResult.stallRisk && !autoGear) {
      if (engineStallTimer < 0.02) triggerFeedback(0.3, [20, 16]);
      engineStallTimer += dt;
      if (engineStallTimer >= 0.24) {
        engineStallTimer = 0;
        engineRunning = false;
        engineStalled = true;
        engineLugging = false;
        engineStarting = false;
        engineStartTimer = 0;
        engineRPM = 0;
        powertrainState.engineOmegaRadps = 0;
        triggerFeedback(1, [85, 35, 105]);
      }
    } else {
      engineStallTimer = Math.max(0, engineStallTimer - dt * 2.5);
    }
    if (!engineRunning || engineStalled) engineStallTimer = 0;
  }

  const gatePoint = (e) => {
    const r = gearGate.getBoundingClientRect();
    return {
      x: (e.clientX - r.left) / r.width * 210,
      y: (e.clientY - r.top) / r.height * 150
    };
  };
  gearGate.addEventListener(
    "pointerdown",
    (e) => {
      if (autoGear || authenticTransmissionMode) return;
      if (e.pointerType === "mouse" && e.button !== 0) return;
      e.preventDefault();
      try { gearGate.setPointerCapture(e.pointerId); } catch (_) { /* Capture is best-effort. */ }
      const p = gatePoint(e);
      gateDrag = {
        id: e.pointerId,
        px: p.x,
        py: p.y,
        offX: clamp(p.x - knob.x, -10, 10),
        offY: clamp(p.y - knob.y, -10, 10)
      };
      gearOverride = null;
    }
  );
  clutchPedal.addEventListener(
    "pointerdown",
    (e) => {
      if (e.pointerType === "mouse" && e.button !== 0) return;
      e.preventDefault();
      try { clutchPedal.setPointerCapture(e.pointerId); } catch (_) { /* Capture is best-effort. */ }
      clutchPointers.set(
        e.pointerId,
        {
          startY: e.clientY,
          target: 100
        }
      );
      triggerFeedback(0.1, [7]);
    }
  );
  clutchPedal.addEventListener("contextmenu", (e) => e.preventDefault());
  window.addEventListener(
    "pointermove",
    (e) => {
      // Pointer Events support independent simultaneous touch identifiers, so
      // clutch, shifter, accelerator and steering can all be active together.
      const clutchPointer = clutchPointers.get(e.pointerId);
      if (clutchPointer) {
        e.preventDefault();
        const h = Math.max(40, clutchPedal.getBoundingClientRect().height);
        clutchPointer.target = clamp(100 - (clutchPointer.startY - e.clientY) / (h * 0.95) * 100, 0, 100);
      }
      if (gateDrag && gateDrag.id === e.pointerId) {
        e.preventDefault();
        const p = gatePoint(e);
        gateDrag.px = p.x;
        gateDrag.py = p.y;
      }
      if (steeringPointerId === e.pointerId) {
        e.preventDefault();
        e.stopPropagation();
        if (cockpitSteeringDrag && cockpitSteeringDrag.pointerId === e.pointerId) {
          moveCockpitSteeringPointer(e.clientX, e.clientY);
        } else {
          moveSteeringPointer(e.clientX, e.clientY);
        }
      }
    },
    {
      passive: false
    }
  );
  function releaseTrackedPointer(e) {
    const id = e.pointerId;
    clutchPointers.delete(id);
    const wasAccelerating = acceleratorPointers.delete(id);
    const wasBraking = brakePointers.delete(id);
    if (gateDrag && gateDrag.id === id) gateDrag = null;
    if (steeringPointerId === id) {
      steeringPointerId = null;
      steeringLastPointerAngle = null;
      cockpitSteeringDrag = null;
      steeringTarget = 0;
    }
    if (wasAccelerating || wasBraking) syncPedalTargets();
  }
  window.addEventListener("pointerup", releaseTrackedPointer);
  window.addEventListener("pointercancel", releaseTrackedPointer);
  const touchControlFromTarget = (target) => {
    const el = target && target.closest ? target.closest("#clutch, #accelerator, #brake, #steeringWheel, #gearGate") : null;
    if (!el) return null;
    return el.id;
  };
  const touchKey = (identifier) => `touch:${identifier}`;
  const updateTouchPointer = (identifier, touch) => {
    const active = touchRoles.get(identifier);
    if (!active) return;
    if (active.role === "clutch") {
      const h = Math.max(40, clutchPedal.getBoundingClientRect().height);
      const pointer = clutchPointers.get(active.key);
      if (pointer) pointer.target = clamp(100 - (active.startY - touch.clientY) / (h * 0.95) * 100, 0, 100);
    } else if (active.role === "steeringWheel") {
      moveSteeringPointer(touch.clientX, touch.clientY);
    } else if (active.role === "gearGate" && gateDrag && gateDrag.id === active.key) {
      const p = gatePoint(touch);
      gateDrag.px = p.x;
      gateDrag.py = p.y;
    }
  };
  function releaseTouchPointer(identifier) {
    const active = touchRoles.get(identifier);
    if (!active) return;
    touchRoles.delete(identifier);
    clutchPointers.delete(active.key);
    const wasAccelerating = acceleratorPointers.delete(active.key);
    const wasBraking = brakePointers.delete(active.key);
    if (gateDrag && gateDrag.id === active.key) gateDrag = null;
    if (steeringPointerId === active.key) {
      steeringPointerId = null;
      steeringLastPointerAngle = null;
      steeringTarget = 0;
    }
    if (wasAccelerating || wasBraking) syncPedalTargets();
  }
  window.addEventListener(
    "touchstart",
    (event) => {
      if ("PointerEvent" in window) return;
      for (const touch of event.changedTouches) {
        const role = touchControlFromTarget(touch.target);
        if (!role) continue;
        // Modern browsers route steering through Pointer Events (including touch).
        // Keep the Touch Events steering path only as a fallback for older browsers.
        if (role === "steeringWheel" && "PointerEvent" in window) continue;
        const key = touchKey(touch.identifier);
        const active = {
          key,
          role,
          startX: touch.clientX,
          startY: touch.clientY,
          startAngle: steeringTarget
        };
        touchRoles.set(touch.identifier, active);
        if (role === "clutch") {
          clutchPointers.set(
            key,
            {
              startY: touch.clientY,
              target: 100
            }
          );
          triggerFeedback(0.1, [7]);
        } else if (role === "accelerator") {
          acceleratorPointers.add(key);
          syncPedalTargets();
        } else if (role === "brake") {
          brakePointers.add(key);
          syncPedalTargets();
        } else if (role === "steeringWheel") {
          steeringPointerId = key;
          beginSteeringPointer(touch.clientX, touch.clientY);
        } else if (role === "gearGate") {
          if (autoGear || authenticTransmissionMode) continue;
          const point = gatePoint(touch);
          gateDrag = {
            id: key,
            px: point.x,
            py: point.y,
            offX: clamp(point.x - knob.x, -10, 10),
            offY: clamp(point.y - knob.y, -10, 10)
          };
          gearOverride = null;
        }
      }
    },
    {
      capture: true,
      passive: false
    }
  );
  window.addEventListener(
    "touchmove",
    (event) => {
      if ("PointerEvent" in window) return;
      let handled = false;
      for (const touch of event.changedTouches) {
        if (!touchRoles.has(touch.identifier)) continue;
        updateTouchPointer(touch.identifier, touch);
        handled = true;
      }
      if (handled && event.cancelable) event.preventDefault();
    },
    {
      capture: true,
      passive: false
    }
  );
  window.addEventListener(
    "touchend",
    (event) => {
      if ("PointerEvent" in window) return;
      for (const touch of event.changedTouches) {
        releaseTouchPointer(touch.identifier);
      }
    },
    {
      capture: false,
      passive: true
    }
  );
  window.addEventListener(
    "touchcancel",
    (event) => {
      if ("PointerEvent" in window) return;
      for (const touch of event.changedTouches) releaseTouchPointer(touch.identifier);
    },
    {
      capture: true,
      passive: true
    }
  );
  const releaseDriveInputs = () => {
    clutchKey = false;
    clutchPointers.clear();
    acceleratorPointers.clear();
    brakePointers.clear();
    keyboardThrottlePressed = false;
    keyboardBrakePressed = false;
    touchRoles.clear();
    throttleTarget = 0;
    brakeTarget = 0;
    steeringPointerId = null;
    steeringLastPointerAngle = null;
    cockpitSteeringDrag = null;
    steeringTarget = 0;
    gateDrag = null;
  };
  // The component inspector is a separate, car-free environment. Pause the
  // hidden driving loop while it is open so physics, audio updates and multiplayer
  // position publishing do not continue behind the viewer.
  let trackComponentsViewerActive = Boolean(window.__trackComponentsViewerActive);
  window.addEventListener("simulator:track-components-viewer", (event) => {
    trackComponentsViewerActive = Boolean(event.detail?.active);
    window.__trackComponentsViewerActive = trackComponentsViewerActive;
    if (trackComponentsViewerActive) {
      releaseDriveInputs();
      throttle = throttleTarget = 0;
      brake = brakeTarget = 0;
      vehicleSpeed = 0;
      requestedDriveForceN = 0;
      requestedBrakeForceN = 0;
      requestedWheelDriveTorquesNm = [0, 0, 0, 0];
      if (fourWheelPhysicsState) {
        resetVehicleDynamicsState(fourWheelPhysicsState, {
          positionM: { x: carPos.x, y: 0, z: carPos.z },
          headingRad: carHeading
        });
        resetPhysicsInterpolation();
      }
    }
    lastFrame = 0;
  });
  window.addEventListener("blur", releaseDriveInputs);
  document.addEventListener(
    "visibilitychange",
    () => {
      if (document.hidden) releaseDriveInputs();
    }
  );
  function setFailure(message) {
    loaded = false;
    carSelector.disabled = false;
    if (activeModelId) carSelector.value = activeModelId;
    loading.classList.add("failed");
    loadTitle.textContent = "Unable to load the 3D car";
    loadSub.textContent = "";
    document.getElementById("errorText").textContent = message;
  }
  async function getModelBlob(modelId) {
    if (modelBlobCache.has(modelId)) return modelBlobCache.get(modelId);
    if (modelBlobLoads.has(modelId)) return modelBlobLoads.get(modelId);
    const info = MODEL_INFO[modelId];
    if (!info) throw new Error(`Unknown vehicle model: ${modelId}`);
    const pending = (async () => {
      const response = await fetch(info.src);
      if (!response.ok) throw new Error(`Could not load ${info.title} model (${response.status}). Check the assets/models folder.`);
      const blob = await response.blob();
      if (blob.size < 20) throw new Error(`The ${info.title} model file appears to be empty or incomplete.`);
      modelBlobCache.set(modelId, blob);
      return blob;
    })();
    modelBlobLoads.set(modelId, pending);
    try {
      return await pending;
    } finally {
      if (modelBlobLoads.get(modelId) === pending) modelBlobLoads.delete(modelId);
    }
  }
  function registerSharedModelResources(root) {
    root?.traverse(object => {
      if (object.geometry) sharedModelGeometries.add(object.geometry);
      if (!object.material) return;
      const list = Array.isArray(object.material) ? object.material : [object.material];
      for (const material of list) {
        sharedModelMaterials.add(material);
        for (const key of Object.keys(material)) {
          const value = material[key];
          if (value && value.isTexture) sharedModelTextures.add(value);
        }
      }
    });
  }
  function disposeModelTemplate(modelId) {
    const template = modelSceneTemplateCache.get(modelId);
    if (!template) return;
    const geometries = new Set(), materials = new Set(), textures = new Set();
    template.traverse(object => {
      if (object.geometry) geometries.add(object.geometry);
      if (!object.material) return;
      const list = Array.isArray(object.material) ? object.material : [object.material];
      for (const material of list) {
        materials.add(material);
        for (const key of Object.keys(material)) {
          const value = material[key];
          if (value && value.isTexture) textures.add(value);
        }
      }
    });
    for (const texture of textures) { sharedModelTextures.delete(texture); texture.dispose(); }
    for (const material of materials) { sharedModelMaterials.delete(material); material.dispose(); }
    for (const geometry of geometries) { sharedModelGeometries.delete(geometry); geometry.dispose(); }
    modelSceneTemplateCache.delete(modelId);
  }
  async function getModelSceneTemplate(modelId) {
    if (modelSceneTemplateCache.has(modelId)) return modelSceneTemplateCache.get(modelId);
    if (modelSceneTemplateLoads.has(modelId)) return modelSceneTemplateLoads.get(modelId);
    const pending = (async () => {
      const blob = await getModelBlob(modelId);
      const buffer = await blob.arrayBuffer();
      const loader = new GLTFLoader();
      const gltf = await new Promise((resolve, reject) => loader.parse(buffer, "", resolve, reject));
      const template = gltf.scene;
      registerSharedModelResources(template);
      modelSceneTemplateCache.set(modelId, template);
      // Keep both templates on desktop for fast switching; on touch devices
      // retain only one parsed scene to cap GPU texture residency.
      const maximumTemplates = isTouchDevice ? 1 : 2;
      while (modelSceneTemplateCache.size > maximumTemplates) {
        const oldestId = modelSceneTemplateCache.keys().next().value;
        if (oldestId === modelId) break;
        disposeModelTemplate(oldestId);
      }
      return template;
    })();
    modelSceneTemplateLoads.set(modelId, pending);
    try { return await pending; }
    finally { if (modelSceneTemplateLoads.get(modelId) === pending) modelSceneTemplateLoads.delete(modelId); }
  }
  function disposeCarModel(root) {
    if (!root) return;
    const geometries = /* @__PURE__ */ new Set(), materials = /* @__PURE__ */ new Set(), textures = /* @__PURE__ */ new Set();
    root.traverse(
      (object) => {
        if (object.geometry) geometries.add(object.geometry);
        if (object.material) {
          const list = Array.isArray(object.material) ? object.material : [object.material];
          for (const material of list) {
            materials.add(material);
            for (const key of Object.keys(material)) {
              const value = material[key];
              if (value && value.isTexture) textures.add(value);
            }
          }
        }
      }
    );
    for (const texture of textures) if (!sharedModelTextures.has(texture)) texture.dispose();
    for (const material of materials) if (!sharedModelMaterials.has(material)) material.dispose();
    for (const geometry of geometries) if (!sharedModelGeometries.has(geometry)) geometry.dispose();
  }
  function resetForModelChange() {
    removePitLaneVisuals();
    pitLaneLayout = null;
    pitStopState = createPitStopState(null);
    enduranceState = null;
    fuelStarvationTimerSeconds = 0;
    cockpitDispose();
    SND.stopCar();
    vehicleSpeed = 0;
    prevSpeed = 0;
    engineRPM = 0;
    resetCollisionDamageState(collisionDamageState);
    vehicleDamage = 0;
    engineRunning = false;
    engineStarting = false;
    engineStalled = false;
    engineLugging = false;
    engineStartTimer = 0;
    engineStallTimer = 0;
    engineStartRequiresClutch = false;
    shakeImpulse = 0;
    if (damageSmokeGroup) damageSmokeGroup.visible = false;
    updateDamageReadout();
    throttle = throttleTarget = 0;
    brake = brakeTarget = 0;
    steeringAngle = steeringTarget = 0;
    steeringPointerId = null;
    steeringLastPointerAngle = null;
    keyboardSteering.clear();
    clutchPos = clutchTarget = 0;
    clutchPointers.clear();
    acceleratorPointers.clear();
    brakePointers.clear();
    touchRoles.clear();
    clutchKey = false;
    autoClutch = false;
    autoShifting = false;
    autoShiftTime = 0;
    autoTarget = 0;
    gear = 0;
    gearOverride = null;
    gearOverrideTimer = 0;
    grindTimer = 0;
    if (powertrainState) {
      powertrainState.shiftTimerSeconds = 0;
      powertrainState.shiftTargetGear = null;
      powertrainState.revMatchTargetOmegaRadps = null;
    }
    knob.x = 105;
    knob.y = GATE.NY;
    wheelSpinAngle = 0;
    requestedDriveForceN = 0;
    requestedBrakeForceN = 0;
    requestedWheelDriveTorquesNm = [0, 0, 0, 0];
    powertrainState = null;
    engineThermalState = null;
    physicsTelemetryElapsedSeconds = 0;
    physicsTelemetryPublishAccumulator = 0;
    authenticTransmissionMode = false;
    fourWheelPhysicsState = null;
    wheelPhysicsLayout = [];
    activePhysicsContext = null;
    odometer = 0;
    longAccelSmooth = latAccelSmooth = pitchAngle = rollAngle = 0;
    spawnCarAtOrigin();
    renderControlUI();
  }
  async function loadCarModel(modelId) {
    if (!MODEL_INFO[modelId]) return;
    if (modelId === activeModelId && loaded) return;
    const token = ++modelLoadToken;
    const info = MODEL_INFO[modelId];
    loaded = false;
    carSelector.disabled = true;
    loading.classList.remove("done", "failed");
    progressBar.style.width = "0%";
    loadTitle.textContent = `Preparing ${info.title}…`;
    loadSub.textContent = "Loading the car model from the assets/models folder and setting up its individual wheel assemblies.";
    removeLocalMultiplayerNameTag();
    if (carPivot) scene.remove(carPivot);
    restoreDamageHeadlightMaterials();
    disposeCarModel(carRoot);
    carRoot = null;
    carPivot = null;
    carTilt = null;
    wheelRig = [];
    activeModelId = null;
    resetForModelChange();
    try {
      progressBar.style.width = "100%";
      loadTitle.textContent = `Loading ${info.title}…`;
      loadSub.textContent = "Preparing shared model geometry, materials, wheel rigs and cockpit systems.";
      const template = await getModelSceneTemplate(modelId);
      if (token !== modelLoadToken) return;
      carRoot = template.clone(true);
      scene.add(carRoot);
      carRoot.traverse(
        (object) => {
          if (!object.isMesh) return;
          object.castShadow = false;
          object.receiveShadow = false;
          if (object.material) {
            const materials = Array.isArray(object.material) ? object.material : [object.material];
            for (const material of materials) if ("envMapIntensity" in material) material.envMapIntensity = 1;
          }
        }
      );
      prepareWheelRig(carRoot, modelId);
      /*  Ferrari cockpit coordinates are authored in its source model space.
         Porsche eye placement is computed after its model is aligned for driving. */
      if (modelId === "laferrari") setupCockpit(carRoot, modelId);
      setupDriving(carRoot, modelId);
      setupVehicleLighting(carRoot, modelId);
      setupVehicleWipers(carRoot, modelId);
      if (modelId === "porsche992") setupCockpit(carRoot, modelId);
      frameModel(carPivot);
      initialOffset.copy(initialCameraPosition).sub(initialTarget);
      camera.up.set(0, 1, 0);
      orbit.autoRotate = false;
      autoButton.classList.remove("active");
      autoButton.textContent = "Auto rotate";
      setChase(true);
      activeModelId = modelId;
      syncVehicleSystemsButtons();
      activePhysicsContext = createPhysicsVehicleContext(modelId, createVehicleSetupConfig(physicsConfigByModel[modelId], readVehicleSetupSettings()));
      updateVehicleSetupStatus();
      initializeFourWheelPhysics(modelId);
      console.info("Active four-wheel physics selected:", activePhysicsContext.modelId, activePhysicsContext.systems);
      progressBar.style.width = "84%";
      loadTitle.textContent = "Loading driving audio…";
      loadSub.textContent = "Preparing engine, gearbox, tyre, braking and environmental sound layers.";
      carAudioLoadPromise = SND.setCar(modelId);
      await carAudioLoadPromise;
      carSelector.value = modelId;
      carTitle.textContent = info.title;
      document.getElementById("brandMark").textContent = modelId === "porsche992" ? "P" : "F";
      canvas.setAttribute("aria-label", `Interactive 3D ${info.title} model`);
      document.title = `${info.title} — 3D Inspector`;
      footerNote.textContent = info.footer;
      loaded = true;
      carSelector.disabled = false;
      loading.classList.add("done");
      renderControlUI();
    } catch (error) {
      if (token !== modelLoadToken) return;
      console.error(`Could not load ${info.title}:`, error);
      if (carPivot) scene.remove(carPivot);
      else if (carRoot) scene.remove(carRoot);
      disposeCarModel(carRoot);
      carRoot = null;
      carPivot = null;
      carTilt = null;
      wheelRig = [];
      setFailure(error && error.message ? error.message : `The ${info.title} model could not be loaded.`);
    }
  }
  function createRacingSkyTexture() {
    const canvas = document.createElement("canvas");
    canvas.width = 1024;
    canvas.height = 512;
    const context = canvas.getContext("2d");
    if (!context) return null;

    const gradient = context.createLinearGradient(0, 0, 0, canvas.height);
    gradient.addColorStop(0, "#4388ba");
    gradient.addColorStop(0.22, "#76acd0");
    gradient.addColorStop(0.39, "#b0ceda");
    gradient.addColorStop(0.50, "#d2dfdc");
    gradient.addColorStop(0.58, "#d9d9c8");
    gradient.addColorStop(0.72, "#bbc6ad");
    gradient.addColorStop(1, "#82977e");
    context.fillStyle = gradient;
    context.fillRect(0, 0, canvas.width, canvas.height);

    // Soft, low-contrast cloud streaks make the sky feel open without adding
    // meshes, particles, real-time lighting or post-processing passes.
    let state = 0x4c3a91d7;
    const random = () => {
      state ^= state << 13;
      state ^= state >>> 17;
      state ^= state << 5;
      return (state >>> 0) / 0x100000000;
    };
    context.save();
    context.filter = "blur(12px)";
    for (let index = 0; index < 34; index += 1) {
      const x = random() * canvas.width;
      const y = 145 + random() * 120;
      const width = 28 + random() * 135;
      const height = 3 + random() * 10;
      context.fillStyle = `rgba(255,255,255,${0.025 + random() * 0.055})`;
      context.beginPath();
      context.ellipse(x, y, width, height, (random() - 0.5) * 0.08, 0, Math.PI * 2);
      context.fill();
    }
    context.restore();

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.mapping = THREE.EquirectangularReflectionMapping;
    texture.generateMipmaps = true;
    texture.minFilter = THREE.LinearMipmapLinearFilter;
    texture.magFilter = THREE.LinearFilter;
    texture.needsUpdate = true;
    return texture;
  }

  function setupRenderer() {
    // Phone GPUs are tile based, so 4x MSAA is resolved in on-chip memory and is far cheaper
    // than on desktop cards. It removes the shimmering edges on barricades, kerbs and road
    // lines; the adaptive resolution scaler below still guards the frame rate.
    renderer = new THREE.WebGLRenderer(
      {
        canvas,
        antialias: true,
        alpha: false,
        powerPreference: "high-performance"
      }
    );
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.6));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.shadowMap.enabled = false;
    scene = new THREE.Scene();
    racingSkyTexture = createRacingSkyTexture();
    scene.background = new THREE.Color(0x111820);
    scene.fog = null;
    camera = new THREE.PerspectiveCamera(58, 1, 0.1, 2200);
    camera.up.set(0, 1, 0);
    const hemi = new THREE.HemisphereLight(13360383, 2106155, 2.05);
    scene.add(hemi);
    const key = new THREE.DirectionalLight(16773343, 3.4);
    key.position.set(4.5, 7, -4.5);
    key.castShadow = false;
    scene.add(key);
    scene.add(key.target);
    keyLight = key;
    const fill = new THREE.DirectionalLight(10337791, 1.4);
    fill.position.set(-5, 3, 4);
    scene.add(fill);
    const rim = new THREE.DirectionalLight(16777215, 1.6);
    rim.position.set(0, 5, 6);
    scene.add(rim);
    try {
      const pmrem = new THREE.PMREMGenerator(renderer);
      const room = new RoomEnvironment();
      environmentTarget = pmrem.fromScene(room, 0.04);
      scene.environment = environmentTarget.texture;
      pmrem.dispose();
    } catch (err) {
      console.warn("Studio environment could not be generated; using lights only.", err);
    }
    orbit = new OrbitControls(camera, canvas);
    orbit.enableDamping = true;
    orbit.dampingFactor = 0.075;
    orbit.enablePan = true;
    orbit.minDistance = 2.2;
    orbit.maxDistance = 40;
    orbit.minPolarAngle = 0.08;
    orbit.maxPolarAngle = Math.PI * 0.49;
    orbit.autoRotate = false;
    orbit.autoRotateSpeed = 1;
    orbit.addEventListener(
      "start",
      () => {
        orbitDragging = true;
        manualOrbitInteraction = true;
        orbitDampingFrames = 0;
      }
    );
    orbit.addEventListener("change", () => {
      if (manualOrbitInteraction) setCameraResetVisible(true);
    });
    orbit.addEventListener(
      "end",
      () => {
        orbitDragging = false;
        manualOrbitInteraction = false;
        orbitDampingFrames = 24;
      }
    );
  }
  function prepareWheelRig(root, modelId) {
    wheelRig = modelId === "porsche992" ? preparePorscheWheelRig(root, status) : prepareFerrariWheelRig(root, status);
  }
  function frameModel(root) {
    root.updateMatrixWorld(true);
    const bounds = new THREE.Box3().setFromObject(root);
    bounds.getCenter(modelCenter);
    const size = bounds.getSize(new THREE.Vector3());
    const maxDim = Math.max(size.x, size.y, size.z);
    const distance = maxDim * 1.55;
    orbit.target.copy(modelCenter);
    camera.position.set(modelCenter.x + distance * 0.86, modelCenter.y + distance * 0.48, modelCenter.z - distance * 1.02);
    camera.near = 0.1;
    camera.far = 2500;
    camera.updateProjectionMatrix();
    orbit.update();
    initialCameraPosition.copy(camera.position);
    initialTarget.copy(orbit.target);
  }
  /*  Host-managed slots make every multiplayer starting point unique. The
   *  two-column grid fits four cars on the generated 10 m start straight. */
  function multiplayerSpawnPoseForSlot(slot) {
    if (!Number.isInteger(slot) || slot < 0 || slot > 3) return null;
    const column = slot % 2;
    const row = Math.floor(slot / 2);
    const spawn = circuitMap?.spawn;
    const laneOffset = column === 0 ? -1.5 : 1.5;
    const rowOffset = -row * 6;
    const heading = spawn?.heading ?? 0;
    const forwardX = Math.sin(heading);
    const forwardZ = Math.cos(heading);
    const rightX = Math.cos(heading);
    const rightZ = -Math.sin(heading);
    return {
      x: spawn ? spawn.x + rightX * laneOffset + forwardX * rowOffset : laneOffset,
      z: spawn ? spawn.z + rightZ * laneOffset + forwardZ * rowOffset : rowOffset,
      heading
    };
  }
  function applyRemoteSpawnPosition(view, profile) {
    if (!view || view.hasReceivedState) return;
    const pose = multiplayerSpawnPoseForSlot(Number(profile?.spawnSlot));
    if (!pose) return;
    view.group.position.set(pose.x, 0, pose.z);
    view.group.rotation.y = pose.heading;
  }
  function capturePhysicsRenderState() {
    const wheelSpins = fourWheelPhysicsState?.wheels?.map((wheel) => wheel.rotationAngleRad) || [];
    const wheelRoadHeights = fourWheelPhysicsState?.suspensionState?.wheels?.map((wheel) => wheel.roadHeightM) || [0, 0, 0, 0];
    const averageWheelSpin = wheelSpins.length
      ? wheelSpins.reduce((sum, value) => sum + value, 0) / wheelSpins.length
      : wheelSpinAngle;
    return {
      x: carPos.x,
      y: carPos.y,
      z: carPos.z,
      heading: carHeading,
      pitch: pitchAngle,
      roll: rollAngle,
      wheelSpin: averageWheelSpin,
      wheelSpins,
      wheelRoadHeights
    };
  }
  function resetPhysicsInterpolation() {
    physicsClock.reset();
    const state = capturePhysicsRenderState();
    physicsPreviousState = { ...state };
    physicsCurrentState = { ...state };
    lastRenderedPhysicsPosition.set(state.x, state.y || 0, state.z);
    if (carPivot) {
      carPivot.position.set(state.x, state.y || 0, state.z);
      carPivot.rotation.y = state.heading;
    }
    if (carTilt) carTilt.rotation.set(state.pitch, 0, state.roll);
    applySuspensionVisuals(state.wheelRoadHeights || suspensionRoadHeights);
  }
  function interpolateAngle(from, to, alpha) {
    const delta = Math.atan2(Math.sin(to - from), Math.cos(to - from));
    return from + delta * alpha;
  }
  function applyInterpolatedPhysicsState(alpha, renderDt) {
    if (!carPivot || !camera || !orbit) return { wheelSpin: wheelSpinAngle };
    if (!physicsPreviousState || !physicsCurrentState) resetPhysicsInterpolation();
    const previous = physicsPreviousState;
    const current = physicsCurrentState;
    const t = clamp(alpha, 0, 1);
    const x = previous.x + (current.x - previous.x) * t;
    const y = previous.y + (current.y - previous.y) * t;
    const z = previous.z + (current.z - previous.z) * t;
    const heading = interpolateAngle(previous.heading, current.heading, t);
    const pitch = previous.pitch + (current.pitch - previous.pitch) * t;
    const roll = previous.roll + (current.roll - previous.roll) * t;
    const wheelSpin = interpolateAngle(previous.wheelSpin, current.wheelSpin, t);
    const wheelSpins = (current.wheelSpins || []).map((angle, index) =>
      interpolateAngle(previous.wheelSpins?.[index] ?? angle, angle, t)
    );
    const wheelRoadHeights = (current.wheelRoadHeights || [0, 0, 0, 0]).map((height, index) =>
      (previous.wheelRoadHeights?.[index] ?? height) +
      (height - (previous.wheelRoadHeights?.[index] ?? height)) * t
    );

    // The fixed-step state is authoritative. Three.js receives an interpolated
    // pose once per render frame, independently of the physics update rate.
    carPivot.position.set(x, y, z);
    carPivot.rotation.y = heading;
    carTilt.rotation.set(pitch, 0, roll);
    applySuspensionVisuals(wheelRoadHeights);

    const dx = x - lastRenderedPhysicsPosition.x;
    const dy = y - lastRenderedPhysicsPosition.y;
    const dz = z - lastRenderedPhysicsPosition.z;
    camera.position.x += dx;
    camera.position.y += dy;
    camera.position.z += dz;
    orbit.target.x += dx;
    orbit.target.y += dy;
    orbit.target.z += dz;
    lastRenderedPhysicsPosition.set(x, y, z);

    const speed = Math.abs(vehicleSpeed);
    if (chaseCam && !orbitDragging && !orbit.autoRotate) {
      const gain = clamp(speed / 10, 0, 1);
      if (gain > 0.02) {
        const ox = camera.position.x - orbit.target.x;
        const oz = camera.position.z - orbit.target.z;
        const currentCameraAngle = Math.atan2(ox, oz);
        let difference = heading + Math.PI - currentCameraAngle;
        difference = Math.atan2(Math.sin(difference), Math.cos(difference));
        const rotation = difference * (1 - Math.exp(-2.6 * gain * renderDt));
        const cosine = Math.cos(rotation);
        const sine = Math.sin(rotation);
        camera.position.x = orbit.target.x + ox * cosine + oz * sine;
        camera.position.z = orbit.target.z - ox * sine + oz * cosine;
      }
      camera.lookAt(orbit.target);
    }

    const desiredFov = cockpit && cockpit.active
      ? 65 + clamp(speed / 83, 0, 1) * 7
      : 37 + clamp(speed / 83, 0, 1) * 16;
    if (Math.abs(camera.fov - desiredFov) > 0.05) {
      camera.fov = smooth(camera.fov, desiredFov, 3, renderDt);
      camera.updateProjectionMatrix();
    }
    return { wheelSpin, wheelSpins };
  }
  function spawnCarAtOrigin() {
    const pose = multiplayerSpawnPoseForSlot(multiplayerSpawnSlot);
    const spawn = circuitMap?.spawn;
    const heading = pose?.heading ?? spawn?.heading ?? 0;
    const x = pose?.x ?? (spawn?.x ?? 0);
    const z = pose?.z ?? (spawn?.z ?? 0);
    carPos.set(x, 0, z);
    carHeading = heading;
    suspensionRoadHeights = [0, 0, 0, 0];
    wheelRoadSurfaceSamples = Array.from({ length: 4 }, () => ({ surfaceType: 'dry-asphalt', worldX: carPos.x, worldZ: carPos.z }));
    suspensionSurfaceSampleCounter = 0;
    if (fourWheelPhysicsState) {
      resetVehicleDynamicsState(fourWheelPhysicsState, {
        positionM: { x, y: 0, z },
        headingRad: heading
      });
      requestedDriveForceN = 0;
      requestedBrakeForceN = 0;
      vehicleSpeed = 0;
      currentYawRate = 0;
      wheelSpinAngle = 0;
    }
    if (carPivot) {
      carPivot.position.set(x, 0, z);
      carPivot.rotation.y = heading;
    }
    resetPhysicsInterpolation();
    publishTrackPlayerPosition();
  }
  function updateDamageReadout() {
    vehicleDamage = collisionDamageState.totalDamage || 0;
    if (damageValue) {
      damageValue.textContent = `${Math.round(vehicleDamage)}%`;
      damageValue.dataset.level = vehicleDamage >= 60 ? "danger" : vehicleDamage >= 12 ? "warning" : "good";
      const categories = collisionDamageState.categories;
      damageValue.title = Object.entries(categories)
        .filter(([, value]) => value >= 0.5)
        .map(([name, value]) => `${name}: ${Math.round(value)}%`)
        .join(" · ") || "No collision damage";
    }
    if (damageWarning) {
      const categories = collisionDamageState.categories;
      const warnings = [];
      if (categories.engine >= 8) warnings.push("ENGINE POWER REDUCED");
      if (categories.steering >= 8 || categories.wheelAlignment >= 12) warnings.push("STEERING / ALIGNMENT DAMAGE");
      if (categories.suspension >= 8) warnings.push("SUSPENSION DAMAGE");
      if (categories.tyres >= 8) warnings.push("TYRE PERFORMANCE REDUCED");
      if (categories.frontBody >= 8) warnings.push("FRONT LIGHTS / BODY DAMAGE");
      damageWarning.textContent = warnings.slice(0, 3).join(" · ");
      damageWarning.hidden = warnings.length === 0;
      damageWarning.dataset.level = warnings.some(value => value.startsWith("ENGINE")) ? "danger" : "warning";
    }
  }
  function readEnduranceOptions() {
    return {
      enabled: enduranceEnabledControl?.checked === true,
      compound: enduranceTyreCompoundControl?.value || "medium",
      startFuelFraction: clamp(Number(enduranceStartingFuelControl?.value ?? 100) / 100, 0, 1),
      serviceOptions: {
        tyres: pitChangeTyresControl?.checked !== false,
        fuel: pitRefuelControl?.checked !== false,
        repairs: pitRepairControl?.checked !== false
      }
    };
  }

  function renderEnduranceHUD() {
    const visible = currentExperience === "open-world" && Boolean(enduranceState?.enabled);
    if (enduranceHUD) enduranceHUD.hidden = !visible;
    if (pitLaneVisualGroup) pitLaneVisualGroup.visible = visible;
    if (!visible || !enduranceState) return;
    const fuel = enduranceState.fuel;
    const tyres = enduranceState.tyres || [];
    const averageWear = tyres.reduce((sum, tyre) => sum + tyre.wearFraction, 0) / Math.max(1, tyres.length);
    const averageTemperature = tyres.reduce((sum, tyre) => sum + tyre.temperatureC, 0) / Math.max(1, tyres.length);
    const averagePressure = tyres.reduce((sum, tyre) => sum + tyre.pressureKPa, 0) / Math.max(1, tyres.length);
    const rangeKm = getEstimatedFuelRangeKm(enduranceState);
    if (fuelLevelValue) {
      fuelLevelValue.textContent = `${fuel.remainingL.toFixed(1)} / ${fuel.capacityL.toFixed(0)} L`;
      fuelLevelValue.dataset.level = fuel.remainingL <= fuel.reserveL ? "warning" : "good";
    }
    if (fuelRangeValue) fuelRangeValue.textContent = rangeKm === null ? "RANGE CALCULATING" : `RANGE ${rangeKm.toFixed(0)} KM`;
    if (tyreWearValue) tyreWearValue.textContent = `WEAR ${(averageWear * 100).toFixed(1)}%`;
    if (tyreCompoundValue) {
      const compound = String(tyres[0]?.compound || enduranceState.selectedCompound || "medium").toUpperCase();
      tyreCompoundValue.textContent = `${compound} · ${averageTemperature.toFixed(0)}°C · ${averagePressure.toFixed(0)} kPa`;
    }
    if (pitStatusValue) {
      const pit = pitStopState;
      pitStatusValue.textContent = pitLaneLayout ? pit.serviceStatus : "PIT UNAVAILABLE ON THIS ROUTE";
      pitStatusValue.title = pit.lastServiceSummary
        ? `Last service: ${pit.lastServiceSummary.fuelAddedL.toFixed(1)} L fuel · ${pit.lastServiceSummary.repairPoints.toFixed(0)} repair points`
        : "Request a pit stop, enter the marked lane, and stop in the pit box";
    }
    if (pitRequestButton) {
      pitRequestButton.disabled = !pitLaneLayout || Boolean(pitStopState.serviceComplete || pitStopState.requested);
      pitRequestButton.textContent = pitStopState.requested ? "PIT CALLED" : "PIT";
      pitRequestButton.setAttribute("aria-pressed", String(Boolean(pitStopState.requested)));
    }
  }

  function syncEnduranceState() {
    const vehicleConfig = activePhysicsContext?.config;
    if (!vehicleConfig || !activeModelId) {
      if (enduranceHUD) enduranceHUD.hidden = true;
      if (pitLaneVisualGroup) pitLaneVisualGroup.visible = false;
      return false;
    }
    const options = readEnduranceOptions();
    if (!enduranceState || enduranceState.vehicleId !== activeModelId) {
      enduranceState = createEnduranceState(vehicleConfig, { enabled: false, compound: options.compound });
      enduranceState.vehicleId = activeModelId;
    }
    const wasEnabled = Boolean(enduranceState.enabled);
    const shouldEnable = currentExperience === "open-world" && options.enabled;
    setEnduranceEnabled(enduranceState, shouldEnable, vehicleConfig, {
      startFuelFraction: options.startFuelFraction,
      compound: options.compound,
      resetOnEnable: true
    });
    if (wasEnabled && !shouldEnable) {
      pitStopState = createPitStopState(pitLaneLayout);
      enduranceUiAccumulator = 0;
    }
    const activeCompound = shouldEnable ? options.compound : (tyreCompoundControl?.value || vehicleConfig.tyres?.setupCompound || options.compound);
    selectPitTyreCompound(enduranceState, activeCompound);
    enduranceState.tyres.forEach((tyre, index) => {
      const axle = index < 2 ? "front" : "rear";
      tyre.compound = activeCompound;
      tyre.coldPressureKPa = vehicleConfig.tyres.coldPressureKPa[axle];
      tyre.targetHotPressureKPa = vehicleConfig.tyres.targetHotPressureKPa[axle];
    });
    if (wasEnabled !== shouldEnable) renderEnduranceHUD();
    return shouldEnable;
  }

  function removePitLaneVisuals() {
    if (!pitLaneVisualGroup) return;
    if (pitLaneVisualGroup.parent) pitLaneVisualGroup.parent.remove(pitLaneVisualGroup);
    pitLaneVisualGroup.traverse(object => {
      object.geometry?.dispose?.();
      if (Array.isArray(object.material)) object.material.forEach(material => material.dispose?.());
      else object.material?.dispose?.();
    });
    pitLaneVisualGroup = null;
  }

  function createPitLaneVisuals(layout) {
    removePitLaneVisuals();
    if (!scene || !layout) return;
    const group = new THREE.Group();
    group.name = "solo-endurance-pit-lane-markings";
    const addLine = (points, color, opacity = 0.82, loop = false) => {
      if (!points || points.length < 2) return;
      const geometry = new THREE.BufferGeometry().setFromPoints(points.map(point => new THREE.Vector3(point.x, point.y ?? 0.035, point.z)));
      const material = new THREE.LineBasicMaterial({ color, transparent: true, opacity, depthWrite: false, depthTest: false });
      const line = loop ? new THREE.LineLoop(geometry, material) : new THREE.Line(geometry, material);
      line.renderOrder = 8;
      group.add(line);
    };
    addLine(buildPitLaneLineData(layout, -layout.laneWidthM * 0.5), 0xe8f2f7, 0.78);
    addLine(buildPitLaneLineData(layout, layout.laneWidthM * 0.5), 0xe8f2f7, 0.58);
    const box = layout.pitBox;
    const halfLength = 4.4, halfWidth = layout.laneWidthM * 0.43;
    const right = { x: box.tz, z: -box.tx };
    const forward = { x: box.tx, z: box.tz };
    const corners = [
      [1, 1], [-1, 1], [-1, -1], [1, -1]
    ].map(([longitudinal, lateral]) => ({
      x: box.x + forward.x * halfLength * longitudinal + right.x * halfWidth * lateral,
      y: 0.045,
      z: box.z + forward.z * halfLength * longitudinal + right.z * halfWidth * lateral
    }));
    addLine(corners, 0x55e0ad, 0.95, true);
    if (scene) scene.add(group);
    pitLaneVisualGroup = group;
    group.visible = currentExperience === "open-world" && Boolean(enduranceState?.enabled);
  }

  function configureSoloPitLane() {
    removePitLaneVisuals();
    const pitConfig = activePhysicsContext?.config?.endurance?.pit || {};
    pitLaneLayout = currentExperience === "open-world" && soloRaceGeometry
      ? createPitLaneLayout(soloRaceGeometry, {
          laneWidthM: pitConfig.laneWidthM,
          parallelLengthM: pitConfig.parallelLengthM,
          pitSpeedLimitKmh: pitConfig.pitSpeedLimitKmh,
          startReferenceS: soloRaceGeometry.start
            ? locateOnRoute(soloRaceGeometry, soloRaceGeometry.start.x, soloRaceGeometry.start.z).s
            : 0
        })
      : null;
    pitStopState = createPitStopState(pitLaneLayout);
    if (pitLaneLayout) createPitLaneVisuals(pitLaneLayout);
    renderEnduranceHUD();
  }

  function stepEndurancePitSystem(dt) {
    if (!syncEnduranceState()) return;
    if (!pitLaneLayout || currentExperience !== "open-world") return;
    const options = readEnduranceOptions();
    const previousDamage = collisionDamageState.totalDamage;
    updatePitStopState(pitStopState, pitLaneLayout, soloRaceGeometry, {
      position: { x: carPos.x, z: carPos.z },
      speedMps: vehicleSpeed,
      dtSeconds: dt,
      enduranceState,
      collisionDamageState,
      vehicleConfig: activePhysicsContext?.config,
      serviceOptions: options.serviceOptions
    });
    if (Math.abs(collisionDamageState.totalDamage - previousDamage) > 1e-5) {
      vehicleDamage = collisionDamageState.totalDamage;
      updateDamageReadout();
      updateDamageHeadlightVisuals();
    }
    enduranceUiAccumulator += dt;
    if (enduranceUiAccumulator >= 0.10) {
      enduranceUiAccumulator %= 0.10;
      renderEnduranceHUD();
    }
  }

  pitRequestButton?.addEventListener("click", () => {
    if (currentExperience !== "open-world" || !enduranceState?.enabled || !pitLaneLayout) return;
    requestPitStop(pitStopState);
    renderEnduranceHUD();
  });

  function restoreDamageHeadlightMaterials() {
    for (const [object, record] of damageHeadlightMaterials) {
      object.material = record.original;
      for (const material of record.clones) material?.dispose?.();
    }
    damageHeadlightMaterials.clear();
    vehicleWiperPivot = null;
  }
  function setupVehicleLighting(root, modelId) {
    restoreDamageHeadlightMaterials();
    if (!root) return;
    const isFerrari = modelId === "laferrari";
    const frontPattern = isFerrari
      ? /LaFerrari_Front headlights\.001_0|LaFerrari_head lights glasses\.002_0|LaFerrari_run lights_0/i
      : /porsche_992_gt3_r_exterior_SUB7_EXT_Emissive_Light_Front_0|ST_FRONT_LF_AUX_LIGHT_Porsche992_0|ST_FRONT_RF_AUX_LIGHT_Porsche992_0|L0_EXT_Emissive_Light_Front_0|L1_EXT_Emissive_Light_Front_0/i;
    const rearPattern = isFerrari
      ? /LaFerrari_break lights\.001_0|LaFerrari_tail lights_0|LaFerrari_red light_0|LaFerrari_Rear headlights_0/i
      : /porsche_992_gt3_r_exterior_SUB8_EXT_Emissive_Light_Rear_0|ST_REAR_EXT_Emissive_Light_Rear_0|ST_REAR_LR_EXT_Emissive_Light_Rear_0|ST_REAR_RR_EXT_Emissive_Light_Rear_0|B0_EXT_Emissive_Light_Rear_0/i;
    root.traverse(object => {
      if (!object.isMesh || !object.material) return;
      const name = String(object.name || "");
      const kind = frontPattern.test(name) ? "front" : rearPattern.test(name) ? "rear" : null;
      if (!kind) return;
      const original = object.material;
      const source = Array.isArray(original) ? original : [original];
      const clones = source.map(material => material.clone());
      const records = clones.map((material, index) => ({
        material,
        baseEmissive: material.emissive?.clone?.() || new THREE.Color(0x000000),
        baseIntensity: Number.isFinite(material.emissiveIntensity) ? material.emissiveIntensity : 1,
        baseColor: material.color?.clone?.() || new THREE.Color(0xffffff),
        sourceName: source[index]?.name || name
      }));
      object.material = Array.isArray(original) ? clones : clones[0];
      damageHeadlightMaterials.set(object, { original, clones, kind, records });
    });
    syncVehicleSystemsButtons();
    applyVehicleLighting();
  }
  function applyVehicleLighting() {
    const frontDamage = clamp((collisionDamageState.categories.frontBody || 0) / 100, 0, 1);
    const frontDamageFactor = 1 - frontDamage * 0.86;
    const brakeDemand = Math.max(brake / 100, pitStopState?.brakeDemand || 0);
    for (const record of damageHeadlightMaterials.values()) {
      const front = record.kind === "front";
      const desired = front
        ? (headlightsEnabled ? 1.55 : 0.10) * frontDamageFactor
        : (0.12 + brakeDemand * 1.65);
      record.records.forEach(item => {
        if (item.material.emissive) {
          const emissiveIsDark = item.baseEmissive.r + item.baseEmissive.g + item.baseEmissive.b < 0.025;
          if (front && headlightsEnabled && emissiveIsDark) {
            item.material.emissive.setRGB(0.72, 0.84, 1.0);
          } else if (!front && brakeDemand > 0.08 && emissiveIsDark) {
            item.material.emissive.setRGB(1.0, 0.035, 0.012);
          } else item.material.emissive.copy(item.baseEmissive);
        }
        if ("emissiveIntensity" in item.material) {
          const base = Math.max(0, item.baseIntensity);
          const litBase = base > 0.001 ? base : (front ? 0.72 : 0.55);
          const target = litBase * desired;
          item.material.emissiveIntensity = clamp(target, 0, front ? 2.4 : 2.2);
        }
      });
    }
  }
  function updateVehicleLighting() {
    if (damageHeadlightMaterials.size) applyVehicleLighting();
  }
  function setupVehicleWipers(root, modelId) {
    vehicleWiperPivot = null;
    if (!root || modelId !== "porsche992") return;
    const wiperGroup = root.getObjectByName("WIPER");
    if (!wiperGroup) {
      console.info("Porsche GLB has no WIPER group; windshield wipers are unavailable.");
      return;
    }
    root.updateWorldMatrix(true, true);
    const bounds = new THREE.Box3().setFromObject(wiperGroup);
    if (bounds.isEmpty()) return;
    const pivotWorld = new THREE.Vector3((bounds.min.x + bounds.max.x) * 0.5, bounds.min.y, bounds.max.z);
    const pivotLocal = root.worldToLocal(pivotWorld.clone());
    const originalWorld = wiperGroup.matrixWorld.clone();
    const pivot = new THREE.Group();
    pivot.name = "Porsche_Wiper_Animation_Pivot";
    pivot.position.copy(pivotLocal);
    root.add(pivot);
    root.updateMatrixWorld(true);
    const relative = pivot.matrixWorld.clone().invert().multiply(originalWorld);
    if (wiperGroup.parent) wiperGroup.parent.remove(wiperGroup);
    pivot.add(wiperGroup);
    wiperGroup.matrixAutoUpdate = false;
    wiperGroup.matrix.copy(relative);
    wiperGroup.matrixWorldNeedsUpdate = true;
    root.updateMatrixWorld(true);
    vehicleWiperPivot = pivot;
    console.info("Porsche windshield wiper rig attached to a reversible animation pivot.");
  }
  function updateVehicleWipers(timeMs = 0, dt = 1 / 60) {
    if (!vehicleWiperPivot) return;
    const target = wipersEnabled ? Math.sin(timeMs * 0.0048) * 0.22 : 0;
    vehicleWiperPivot.rotation.x = smooth(vehicleWiperPivot.rotation.x, target, wipersEnabled ? 12 : 5, clamp(dt, 0, 0.05));
  }
  function syncVehicleSystemsButtons() {
    if (headlightsButton) {
      headlightsButton.textContent = `Headlights: ${headlightsEnabled ? "ON" : "OFF"}`;
      headlightsButton.classList.toggle("active", headlightsEnabled);
      headlightsButton.setAttribute("aria-pressed", String(headlightsEnabled));
    }
    if (wipersButton) {
      const supported = activeModelId === "porsche992" || (!activeModelId && carSelector?.value === "porsche992");
      wipersButton.disabled = !supported;
      if (!supported) wipersButton.textContent = "Wipers: N/A";
      else wipersButton.textContent = `Wipers: ${wipersEnabled ? "ON" : "OFF"}`;
      wipersButton.classList.toggle("active", supported && wipersEnabled);
      wipersButton.setAttribute("aria-pressed", String(supported && wipersEnabled));
    }
  }
  function updateDamageHeadlightVisuals() {
    applyVehicleLighting();
  }
  function getImpactWheelIndices(contactPointLocal) {
    if (wheelPhysicsLayout.length !== 4) return [0];
    const point = contactPointLocal || { x: 0, z: 0 };
    const frontZ = Math.max(...wheelPhysicsLayout.filter(wheel => wheel.front).map(wheel => wheel.zM));
    const rearZ = Math.min(...wheelPhysicsLayout.filter(wheel => !wheel.front).map(wheel => wheel.zM));
    if (point.z >= frontZ * 0.55) return wheelPhysicsLayout.map((wheel, index) => wheel.front ? index : -1).filter(index => index >= 0);
    if (point.z <= rearZ * 0.55) return wheelPhysicsLayout.map((wheel, index) => !wheel.front ? index : -1).filter(index => index >= 0);
    if (Math.abs(point.x) > 0.4) {
      return wheelPhysicsLayout.map((wheel, index) => Math.sign(wheel.xM) === Math.sign(point.x) ? index : -1).filter(index => index >= 0);
    }
    let nearest = 0;
    let nearestDistance = Infinity;
    wheelPhysicsLayout.forEach((wheel, index) => {
      const distance = Math.hypot(wheel.xM - point.x, wheel.zM - point.z);
      if (distance < nearestDistance) { nearestDistance = distance; nearest = index; }
    });
    return [nearest];
  }
  function handleCollisionImpact(contactKey, physicsState, contactOptions, vehicleConfig, otherBody = null) {
    const contactPointLocal = contactOptions.contactPointLocal || getVehicleContactPointLocal(
      { x: contactOptions.normalX, z: contactOptions.normalZ },
      physicsState.headingRad,
      contactOptions.halfWidthM ?? 0.98,
      contactOptions.halfLengthM ?? 2.2
    );
    const normalizedContact = {
      ...contactOptions,
      contactPointLocal,
      impactedWheelIndices: contactOptions.impactedWheelIndices || getImpactWheelIndices(contactPointLocal)
    };
    const impact = resolveCollisionEvent(
      collisionDamageState,
      contactKey,
      physicsState,
      normalizedContact,
      vehicleConfig,
      otherBody
    );
    const response = impact.response;
    if (impact.damageResult.applied) {
      vehicleDamage = collisionDamageState.totalDamage;
      updateDamageReadout();
      updateDamageHeadlightVisuals();
      const vibration = clamp(response.closingSpeedMps / 28 + response.impactEnergyJ / 220000, 0.16, 1);
      triggerFeedback(vibration, vibration > 0.6 ? [40, 30, 55] : [18, 14]);
      SND.impact(clamp(response.impactEnergyJ / 180000, 0.08, 1));
    }
    return response;
  }
  function setupDamageSmoke() {
    if (damageSmokeGroup?.parent) damageSmokeGroup.parent.remove(damageSmokeGroup);
    damageSmokeParticles = [];
    if (!damageSmokeTexture) {
      const canvas2 = document.createElement("canvas");
      canvas2.width = canvas2.height = 64;
      const ctx = canvas2.getContext("2d");
      const gradient = ctx.createRadialGradient(32, 32, 2, 32, 32, 31);
      gradient.addColorStop(0, "rgba(45,48,50,0.76)");
      gradient.addColorStop(0.48, "rgba(52,55,57,0.42)");
      gradient.addColorStop(1, "rgba(55,58,60,0)");
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, 64, 64);
      damageSmokeTexture = new THREE.CanvasTexture(canvas2);
    }
    damageSmokeGroup = new THREE.Group();
    damageSmokeGroup.name = "Vehicle damage smoke";
    damageSmokeGroup.visible = false;
    for (let i = 0; i < 9; i++) {
      const material = new THREE.SpriteMaterial(
        {
          map: damageSmokeTexture,
          transparent: true,
          opacity: 0,
          depthWrite: false,
          color: 13027787
        }
      );
      const sprite = new THREE.Sprite(material);
      sprite.position.set(0, 1.1, -1.65);
      sprite.scale.set(0.65, 0.8, 1);
      damageSmokeGroup.add(sprite);
      damageSmokeParticles.push(
        {
          sprite,
          phase: i / 9
        }
      );
    }
    carPivot.add(damageSmokeGroup);
  }
  function updateDamageVisuals(time) {
    if (!damageSmokeGroup) return;
    const engineDamage = collisionDamageState.categories.engine || 0;
    const severity = clamp((engineDamage - 6) / 72, 0, 0.68);
    damageSmokeGroup.visible = severity > 5e-3;
    for (const particle of damageSmokeParticles) {
      const life = (time * 22e-5 + particle.phase) % 1;
      const drift = Math.sin(time * 7e-4 + particle.phase * 8) * (0.22 + life * 0.34);
      particle.sprite.position.set(drift, 1.05 + life * 2.25, -1.75 - life * 0.38);
      const scale = 0.52 + life * (1.1 + severity * 0.55);
      particle.sprite.scale.set(scale, scale * 1.15, 1);
      particle.sprite.material.opacity = severity * (1 - life) * (0.58 + 0.12 * Math.sin(time * 3e-3 + particle.phase * 5));
    }
  }
  function projectedModelLength(root, direction) {
    root.updateMatrixWorld(true);
    const rootInverse = root.matrixWorld.clone().invert();
    let min = Infinity, max = -Infinity;
    const p = new THREE.Vector3();
    root.traverse(
      (object) => {
        if (!object.isMesh || !object.geometry || !object.geometry.attributes.position) return;
        const attr = object.geometry.attributes.position;
        const step = Math.max(1, Math.floor(attr.count / 2200));
        for (let i = 0; i < attr.count; i += step) {
          p.fromBufferAttribute(attr, i).applyMatrix4(object.matrixWorld).applyMatrix4(rootInverse);
          const d = p.dot(direction);
          if (d < min) min = d;
          if (d > max) max = d;
        }
      }
    );
    return Number.isFinite(min) && Number.isFinite(max) ? max - min : 0;
  }
  function setupDriving(root, modelId) {
    root.updateMatrixWorld(true);
    const fwd = new THREE.Vector3(0, 0, 1);
    const fp = new THREE.Vector3(), rp = new THREE.Vector3();
    let nf = 0, nr = 0;
    for (const w of wheelRig) {
      if (w.front) {
        fp.add(w.mount.position);
        nf++;
      } else {
        rp.add(w.mount.position);
        nr++;
      }
    }
    const box0 = new THREE.Box3().setFromObject(root);
    const size0 = box0.getSize(new THREE.Vector3());
    if (nf && nr) {
      fp.divideScalar(nf);
      rp.divideScalar(nr);
      fwd.copy(fp).sub(rp);
    } else if (size0.x > size0.z) fwd.set(1, 0, 0);
    fwd.y = 0;
    if (fwd.lengthSq() < 1e-8) fwd.set(0, 0, 1);
    fwd.normalize();
    const length0 = projectedModelLength(root, fwd) || Math.abs(fwd.x) * size0.x + Math.abs(fwd.z) * size0.z;
    const targetLength = modelId === "porsche992" ? 4.62 : 4.7;
    let s = length0 > 0 ? targetLength / length0 : 1;
    if (Math.abs(s - 1) < 0.06) s = 1;
    carPivot = new THREE.Group();
    carTilt = new THREE.Group();
    scene.remove(root);
    scene.add(carPivot);
    carPivot.add(carTilt);
    carTilt.add(root);
    root.quaternion.setFromUnitVectors(fwd, new THREE.Vector3(0, 0, 1));
    root.scale.setScalar(s);
    root.position.set(0, 0, 0);
    carPivot.updateMatrixWorld(true);
    const b = new THREE.Box3().setFromObject(root);
    const ctr = b.getCenter(new THREE.Vector3());
    root.position.set(-ctr.x, -b.min.y + 4e-3, -ctr.z);
    carPivot.updateMatrixWorld(true);
    setupDamageSmoke();
    const fW = new THREE.Vector3(), rW = new THREE.Vector3(), tmp = new THREE.Vector3();
    let radSum = 0;
    for (const w of wheelRig) {
      w.mount.getWorldPosition(tmp);
      (w.front ? fW : rW).add(tmp);
      const wb = new THREE.Box3().setFromObject(w.spinPivot);
      radSum += (wb.max.y - wb.min.y) / 2;
    }
    if (nf && nr) {
      fW.divideScalar(nf);
      rW.divideScalar(nr);
      wheelBase = clamp(Math.hypot(fW.x - rW.x, fW.z - rW.z), 1.8, 4);
    }
    if (wheelRig.length) wheelRadius = clamp(radSum / wheelRig.length, 0.25, 0.6);
    spawnCarAtOrigin();
  }
  function initializeFourWheelPhysics(modelId) {
    const config = activePhysicsContext?.modelId === modelId
      ? activePhysicsContext.config
      : physicsConfigByModel[modelId];
    if (!config || !carPivot || wheelRig.length !== 4) {
      throw new Error(`Four-wheel physics requires a valid config and four wheel-rig assemblies for ${modelId}.`);
    }
    carPivot.updateMatrixWorld(true);
    wheelPhysicsLayout = wheelRig.map((wheel) => {
      wheel.mount.updateWorldMatrix(true, false);
      const worldPosition = wheel.mount.getWorldPosition(new THREE.Vector3());
      const localPosition = carPivot.worldToLocal(worldPosition);
      return {
        name: wheel.name || wheel.suffix || "wheel",
        front: Boolean(wheel.front),
        xM: localPosition.x,
        yM: localPosition.y,
        zM: localPosition.z,
        wheelRadiusM: wheel.front ? config.wheelRadiusFrontM : config.wheelRadiusRearM,
        mountBaseY: wheel.mount.position.y,
        modelScaleY: Math.max(1e-4, Math.abs(wheel.mount.parent?.scale?.y || 1))
      };
    });
    fourWheelPhysicsState = createVehicleDynamicsState({
      positionM: { x: carPos.x, y: 0, z: carPos.z },
      headingRad: carHeading,
      wheelCount: wheelPhysicsLayout.length
    });
    requestedDriveForceN = 0;
    requestedBrakeForceN = 0;
    requestedWheelDriveTorquesNm = [0, 0, 0, 0];
    powertrainState = createPowertrainState(config);
    engineThermalState = createEngineThermalState(config);
    engineVibrationPhase = 0;
    enduranceState = createEnduranceState(config, {
      enabled: false,
      compound: tyreCompoundControl?.value || config.tyres?.setupCompound || enduranceTyreCompoundControl?.value || config.endurance?.defaultTyreCompound || "medium"
    });
    enduranceState.vehicleId = modelId;
    fuelStarvationTimerSeconds = 0;
    enduranceUiAccumulator = 0;
    physicsTelemetryElapsedSeconds = 0;
    physicsTelemetryPublishAccumulator = 0;
    wheelSpinAngle = 0;
    suspensionRoadHeights = [0, 0, 0, 0];
    wheelRoadSurfaceSamples = Array.from({ length: 4 }, () => ({ surfaceType: 'dry-asphalt', worldX: carPos.x, worldZ: carPos.z }));
    suspensionSurfaceSampleCounter = 0;
    resetPhysicsInterpolation();
    console.info("Four-wheel contact positions (vehicle-local metres):", wheelPhysicsLayout);
  }

  // ---- Fast road-surface sampling -------------------------------------------------
  // Tagged driveable meshes (road ribbon, gravel, kerbs, crossings, ground) are static,
  // so they are indexed once into a 2D grid. Each wheel sample then tests only the few
  // triangles in its own cell instead of raycasting the whole recursive scene.
  let surfaceIndexEntries = [];
  let surfaceFallbackMeshes = [];
  let surfaceIndexSignature = { children: -1, rootUuid: null, rootChildren: -1 };
  function invalidateSurfaceIndex() {
    surfaceIndexSignature = { children: -1, rootUuid: null, rootChildren: -1 };
  }
  function surfaceIndexIsCurrent() {
    const root = circuitMap?.root || null;
    return surfaceIndexSignature.children === scene.children.length
      && surfaceIndexSignature.rootUuid === (root?.uuid ?? null)
      && surfaceIndexSignature.rootChildren === (root?.children?.length ?? -1);
  }
  function rebuildSurfaceIndex() {
    const remoteGroups = new Set([...remoteCarViews.values()].map((view) => view.group));
    const entries = [];
    const fallback = [];
    for (const top of scene.children) {
      if (top === carPivot || remoteGroups.has(top)) continue;
      const name = String(top.name || "").toLowerCase();
      if (name.includes("remote-car") || name.includes("remotevehicle") || name.includes("player-car")) continue;
      const index = new SurfaceHeightIndex();
      top.updateWorldMatrix(true, true);
      top.traverse((object) => {
        if (!object.isMesh || !object.geometry?.attributes?.position) return;
        const surface = findTrackSurfaceMetadata(object);
        if (!surface) return;
        if (object.isInstancedMesh || object.isSkinnedMesh || object.morphTargetInfluences?.length) {
          fallback.push({ top, object });
          return;
        }
        object.updateWorldMatrix(true, false);
        index.addMesh({
          positions: object.geometry.attributes.position.array,
          index: object.geometry.index ? object.geometry.index.array : null,
          matrix: object.matrixWorld.elements,
          doubleSided: Array.isArray(object.material)
            ? object.material.some((m) => m && m.side === THREE.DoubleSide)
            : object.material?.side === THREE.DoubleSide,
          surface
        });
      });
      if (index.triCount > 0) entries.push({ top, index });
    }
    surfaceIndexEntries = entries;
    surfaceFallbackMeshes = fallback;
    const root = circuitMap?.root || null;
    surfaceIndexSignature = {
      children: scene.children.length,
      rootUuid: root?.uuid ?? null,
      rootChildren: root?.children?.length ?? -1
    };
  }
  function sampleSurfaceAt(worldX, worldZ, minY, maxY, rayOriginY) {
    let bestY = -Infinity;
    let bestSurface = null;
    for (const entry of surfaceIndexEntries) {
      if (entry.top.visible === false) continue;
      const hit = entry.index.sample(worldX, worldZ, minY, maxY);
      if (hit && hit.y > bestY) { bestY = hit.y; bestSurface = hit.surface; }
    }
    if (surfaceFallbackMeshes.length) {
      suspensionRayOrigin.set(worldX, rayOriginY, worldZ);
      suspensionRaycaster.set(suspensionRayOrigin, suspensionRayDirection);
      suspensionRaycaster.near = 0.02;
      suspensionRaycaster.far = 3.8;
      for (const { top, object } of surfaceFallbackMeshes) {
        if (top.visible === false) continue;
        const hits = suspensionRaycaster.intersectObject(object, false);
        for (const hit of hits) {
          if (hit.point.y <= maxY && hit.point.y >= minY && hit.point.y > bestY) {
            bestY = hit.point.y;
            bestSurface = findTrackSurfaceMetadata(hit.object);
            break;
          }
        }
      }
    }
    return bestSurface ? { y: bestY, surface: bestSurface } : null;
  }
  function sampleSuspensionRoadHeights(physicsState) {
    if (!scene || wheelPhysicsLayout.length !== 4 || !physicsState) return suspensionRoadHeights;
    // 40 Hz road sampling is sufficient for the 120 Hz suspension solver.
    suspensionSurfaceSampleCounter++;
    if (suspensionSurfaceSampleCounter % 3 !== 0) return suspensionRoadHeights;
    if (!surfaceIndexIsCurrent()) rebuildSurfaceIndex();

    const heading = physicsState.headingRad;
    const forwardX = Math.sin(heading), forwardZ = Math.cos(heading);
    const rightX = Math.cos(heading), rightZ = -Math.sin(heading);

    // A mesh participates only when its author explicitly tagged it as a driveable
    // physics surface. Scenery, guardrails, signals and generic floor-like
    // materials are not silently treated as asphalt.
    const heights = new Array(4);
    for (let index = 0; index < 4; index += 1) {
      const wheel = wheelPhysicsLayout[index];
      const worldX = physicsState.positionM.x + forwardX * wheel.zM + rightX * wheel.xM;
      const worldZ = physicsState.positionM.z + forwardZ * wheel.zM + rightZ * wheel.xM;
      const wheelCentreY = physicsState.positionM.y + wheel.yM;
      const hit = sampleSurfaceAt(worldX, worldZ, wheelCentreY - 1.65, wheelCentreY + 0.22, wheelCentreY + 1.35);
      const previousHeight = suspensionRoadHeights[index] || 0;
      const sample = wheelRoadSurfaceSamples[index] || (wheelRoadSurfaceSamples[index] = {});
      sample.surfaceType = hit?.surface?.type || 'grass';
      sample.surfaceSource = hit?.surface?.source || 'fallback-off-track-grass';
      sample.worldX = worldX;
      sample.worldZ = worldZ;
      sample.sampleValid = Boolean(hit);
      sample.roadHeightM = hit ? hit.y : previousHeight;
      heights[index] = hit ? hit.y : previousHeight;
    }
    suspensionRoadHeights = heights;
    return suspensionRoadHeights;
  }

  function applySuspensionVisuals(roadHeights = suspensionRoadHeights) {
    if (!carPivot || !carTilt || wheelRig.length !== 4 || wheelPhysicsLayout.length !== 4) return;
    const suspension = activePhysicsContext?.config?.suspension || {};
    const bodyRotation = carTilt.rotation;
    for (let index = 0; index < wheelRig.length; index++) {
      const wheel = wheelRig[index];
      const layout = wheelPhysicsLayout[index];
      if (!wheel?.mount || !layout) continue;
      const baseLocal = new THREE.Vector3(layout.xM, layout.yM, layout.zM).applyEuler(bodyRotation);
      const currentWheelY = carPivot.position.y + baseLocal.y;
      // Keep the tyre contact point at the sampled surface while the chassis
      // pitches and rolls. The mount travel is bounded by the vehicle's own
      // damper travel, so large barriers cannot teleport the wheel assemblies.
      const roadHeight = Number.isFinite(roadHeights?.[index]) ? roadHeights[index] : 0;
      const targetWheelY = layout.yM + roadHeight;
      const requestedTravel = targetWheelY - currentWheelY;
      const maxCompression = Math.max(0.025, Number(wheel.front
        ? suspension.frontMaxCompressionM : suspension.rearMaxCompressionM) || 0.10);
      const maxDroop = Math.max(0.02, Number(wheel.front
        ? suspension.frontMaxDroopM : suspension.rearMaxDroopM) || 0.07);
      const travel = clamp(requestedTravel, -maxDroop, maxCompression);
      wheel.mount.position.y = layout.mountBaseY + travel / layout.modelScaleY;
    }
  }
  async function getRemoteCarTemplate(modelId) {
    const id = modelId === "porsche992" ? "porsche992" : "laferrari";
    if (remoteTemplateCache.has(id)) return remoteTemplateCache.get(id);
    const promise = (async () => {
      const blob = await getModelBlob(id);
      if (!loaded) throw new Error("Remote car preparation deferred until the local vehicle finishes loading.");
      const loader = new GLTFLoader();
      const modelBuffer = await blob.arrayBuffer();
      const gltf = await new Promise((resolve, reject) => loader.parse(modelBuffer, "", resolve, reject));
      const root = gltf.scene;
      root.traverse(
        (object) => {
          if (!object.isMesh) return;
          object.castShadow = false;
          object.receiveShadow = false;
        }
      );
      const savedRig = wheelRig;
      const savedStatus = status?.textContent || "";
      let remoteWheels = [];
      wheelRig = [];
      try {
        prepareWheelRig(root, id);
        remoteWheels = wheelRig.slice();
      } finally {
        wheelRig = savedRig;
        if (status) status.textContent = savedStatus;
      }
      const forward = new THREE.Vector3(0, 0, 1);
      const frontAvg = new THREE.Vector3();
      const rearAvg = new THREE.Vector3();
      let frontCount = 0, rearCount = 0;
      for (const wheel of remoteWheels) {
        if (wheel.front) {
          frontAvg.add(wheel.mount.position);
          frontCount++;
        } else {
          rearAvg.add(wheel.mount.position);
          rearCount++;
        }
      }
      const originalBounds = new THREE.Box3().setFromObject(root);
      const originalSize = originalBounds.getSize(new THREE.Vector3());
      if (frontCount && rearCount) {
        forward.copy(frontAvg.divideScalar(frontCount).sub(rearAvg.divideScalar(rearCount)));
      } else if (originalSize.x > originalSize.z) forward.set(1, 0, 0);
      forward.y = 0;
      if (forward.lengthSq() < 1e-8) forward.set(0, 0, 1);
      forward.normalize();
      const targetLength = id === "porsche992" ? 4.62 : 4.7;
      const measuredLength = projectedModelLength(root, forward) || Math.abs(forward.x) * originalSize.x + Math.abs(forward.z) * originalSize.z;
      const scale = measuredLength > 0 ? targetLength / measuredLength : 1;
      const wrapper = new THREE.Group();
      const tilt = new THREE.Group();
      wrapper.add(tilt);
      tilt.add(root);
      root.quaternion.setFromUnitVectors(forward, new THREE.Vector3(0, 0, 1));
      root.scale.setScalar(scale);
      root.position.set(0, 0, 0);
      wrapper.updateMatrixWorld(true);
      const bounds = new THREE.Box3().setFromObject(root);
      const center = bounds.getCenter(new THREE.Vector3());
      root.position.set(-center.x, -bounds.min.y + 4e-3, -center.z);
      wrapper.updateMatrixWorld(true);
      const wheelDescriptors = remoteWheels.map((wheel) => ({
        front: Boolean(wheel.front),
        mountName: wheel.mount.name,
        steerName: wheel.steerPivot.name,
        spinName: wheel.spinPivot.name,
        rotorName: wheel.rotorPivot?.name || null,
        modelType: id
      }));
      return {
        wrapper,
        wheelDescriptors,
        modelId: id
      };
    })();
    remoteTemplateCache.set(id, promise);
    try {
      return await promise;
    } catch (error) {
      remoteTemplateCache.delete(id);
      throw error;
    }
  }
  function makeRemoteNameTag(name, color) {
    const canvasTag = document.createElement("canvas");
    canvasTag.width = 512;
    canvasTag.height = 112;
    const ctx = canvasTag.getContext("2d");
    if (!ctx) return null;
    ctx.clearRect(0, 0, canvasTag.width, canvasTag.height);
    const tagColor = /^#[0-9a-f]{6}$/i.test(color || "") ? color : "#32d5ff";
    ctx.fillStyle = "rgba(7, 11, 17, 0.88)";
    ctx.beginPath();
    ctx.roundRect(8, 8, 496, 96, 28);
    ctx.fill();
    ctx.strokeStyle = tagColor;
    ctx.lineWidth = 7;
    ctx.stroke();
    ctx.save();
    ctx.shadowColor = tagColor;
    ctx.shadowBlur = 13;
    ctx.fillStyle = tagColor;
    ctx.beginPath();
    ctx.arc(54, 56, 15, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    ctx.fillStyle = "#f7f9fc";
    ctx.font = "800 48px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const cleanName = String(name || "Driver").slice(0, 22);
    ctx.fillText(cleanName, 282, 57, 400);
    const texture = new THREE.CanvasTexture(canvasTag);
    texture.colorSpace = THREE.SRGBColorSpace;
    const material = new THREE.SpriteMaterial(
      {
        map: texture,
        transparent: true,
        depthTest: false,
        sizeAttenuation: true
      }
    );
    const sprite = new THREE.Sprite(material);
    sprite.scale.set(3.1, 0.68, 1);
    sprite.position.set(0, 2.65, 0);
    sprite.renderOrder = 4;
    return sprite;
  }
  function normalizeMultiplayerName(value) {
    const cleaned = String(value ?? "").replace(/[\u0000-\u001f\u007f]/g, "").replace(/\s+/g, " ").trim().slice(0, 22);
    return cleaned || "Driver";
  }
  function removeLocalMultiplayerNameTag() {
    if (!localMultiplayerNameTag) return;
    if (localMultiplayerNameTag.parent) localMultiplayerNameTag.parent.remove(localMultiplayerNameTag);
    localMultiplayerNameTag.material?.map?.dispose();
    localMultiplayerNameTag.material?.dispose();
    localMultiplayerNameTag = null;
  }
  function refreshLocalMultiplayerNameTag() {
    // The local driver already occupies the player's own view. Only remote cars
    // receive overhead name tags, avoiding a duplicate name above the player's car.
    removeLocalMultiplayerNameTag();
  }
  function removeRemoteCar(userId) {
    const view = remoteCarViews.get(userId);
    if (!view) return;
    if (view.group.parent) view.group.parent.remove(view.group);
    if (view.nameTag) {
      view.nameTag.material?.map?.dispose();
      view.nameTag.material?.dispose();
    }
    for (const item of view.smokeSprites || []) item.sprite.material?.dispose();
    remoteCarViews.delete(userId);
  }
  async function ensureRemoteCar(userId, profile) {
    if (!userId || !scene || !loaded || userId === mpClient?.userId) return;
    const modelId = profile?.modelId === "porsche992" ? "porsche992" : "laferrari";
    const displayName = String(profile?.name || "Driver").slice(0, 22);
    const color = /^#[0-9a-f]{6}$/i.test(profile?.color || "") ? profile.color : "#45b6a4";
    const existing = remoteCarViews.get(userId);
    if (existing && existing.modelId === modelId) {
      if (existing.name !== displayName || existing.color !== color) {
        if (existing.nameTag) {
          existing.group.remove(existing.nameTag);
          existing.nameTag.material?.map?.dispose();
          existing.nameTag.material?.dispose();
        }
        existing.nameTag = makeRemoteNameTag(displayName, color);
        if (existing.nameTag) existing.group.add(existing.nameTag);
        existing.name = displayName;
        existing.color = color;
      }
      applyRemoteSpawnPosition(existing, profile);
      return;
    }
    const pending = pendingRemoteBuilds.get(userId);
    if (pending === modelId) return;
    pendingRemoteBuilds.set(userId, modelId);
    try {
      const template = await getRemoteCarTemplate(modelId);
      const latestProfile = remoteProfiles[userId];
      if (!latestProfile || mpClient && userId === mpClient.userId) return;
      if ((latestProfile.modelId === "porsche992" ? "porsche992" : "laferrari") !== modelId) return;
      // A profile can change while the model is loading; use the newest name/color.
      const latestName = String(latestProfile.name || "Driver").slice(0, 22);
      const latestColor = /^#[0-9a-f]{6}$/i.test(latestProfile.color || "") ? latestProfile.color : "#45b6a4";
      removeRemoteCar(userId);
      const group = template.wrapper.clone(true);
      group.position.set(0, 0, 0);
      group.rotation.set(0, 0, 0);
      const tilt = group.children[0];
      const wheels = template.wheelDescriptors.map((descriptor) => ({
        ...descriptor,
        steerPivot: group.getObjectByName(descriptor.steerName),
        spinPivot: group.getObjectByName(descriptor.spinName),
        rotorPivot: descriptor.rotorName ? group.getObjectByName(descriptor.rotorName) : null
      })).filter((wheel) => wheel.steerPivot && wheel.spinPivot);
      const nameTag = makeRemoteNameTag(latestName, latestColor);
      if (nameTag) group.add(nameTag);
      const initialSpawnPose = multiplayerSpawnPoseForSlot(Number(latestProfile.spawnSlot));
      if (initialSpawnPose) {
        group.position.set(initialSpawnPose.x, 0, initialSpawnPose.z);
        group.rotation.y = initialSpawnPose.heading;
      }
      const smoke = new THREE.Group();
      const smokeSprites = [];
      if (damageSmokeTexture) {
        for (let i = 0; i < 5; i++) {
          const sprite = new THREE.Sprite(new THREE.SpriteMaterial(
            {
              map: damageSmokeTexture,
              transparent: true,
              opacity: 0,
              depthWrite: false,
              color: 13027787
            }
          ));
          sprite.scale.set(0.6, 0.72, 1);
          smoke.add(sprite);
          smokeSprites.push(
            {
              sprite,
              phase: i / 5
            }
          );
        }
        group.add(smoke);
      }
      scene.add(group);
      remoteCarViews.set(
        userId,
        {
          group,
          tilt,
          wheels,
          modelId,
          name: latestName,
          color: latestColor,
          nameTag,
          smoke,
          smokeSprites,
          hasReceivedState: false
        }
      );
    } catch (error) {
      console.warn(`Could not prepare remote ${modelId} model:`, error);
    } finally {
      if (pendingRemoteBuilds.get(userId) === modelId) pendingRemoteBuilds.delete(userId);
    }
  }
  function syncRemoteProfiles(profiles, selfId) {
    remoteProfiles = profiles || {};
    refreshLocalMultiplayerNameTag();
    for (const userId of [...remoteCarViews.keys()]) {
      if (userId === selfId || !Object.prototype.hasOwnProperty.call(remoteProfiles, userId)) removeRemoteCar(userId);
    }
    for (const [userId, profile] of Object.entries(remoteProfiles)) {
      if (userId !== selfId) ensureRemoteCar(userId, profile);
    }
    renderMultiplayerRoster();
  }
  function updateRemoteCars(remoteStates) {
    const seen = /* @__PURE__ */ new Set();
    for (const remote of remoteStates || []) {
      const userId = remote.userId;
      if (!userId || userId === mpClient?.userId) continue;
      seen.add(userId);
      const profile = remote.profile || remoteProfiles[userId] || {
        name: "Driver",
        modelId: "laferrari",
        color: "#45b6a4"
      };
      const view = remoteCarViews.get(userId);
      if (!view || view.modelId !== (profile.modelId === "porsche992" ? "porsche992" : "laferrari")) {
        ensureRemoteCar(userId, profile);
        continue;
      }
      const state = remote.state;
      view.group.visible = !remote.stale;
      if (remote.stale) continue;
      view.group.position.set(state.x, 0, state.z);
      view.group.rotation.y = state.heading;
      view.hasReceivedState = true;
      if (view.tilt) view.tilt.rotation.set(state.pitch || 0, 0, state.roll || 0);
      if (view.smoke) {
        const severity = clamp(((state.damage || 0) - 18) / 70, 0, 0.58);
        view.smoke.visible = severity > 5e-3;
        for (const particle of view.smokeSprites || []) {
          const life = (performance.now() * 22e-5 + particle.phase) % 1;
          particle.sprite.position.set(
            Math.sin(performance.now() * 7e-4 + particle.phase * 8) * (0.22 + life * 0.34),
            1.05 + life * 2.25,
            -1.75 - life * 0.38
          );
          const scale = 0.52 + life * (1.1 + severity * 0.55);
          particle.sprite.scale.set(scale, scale * 1.15, 1);
          particle.sprite.material.opacity = severity * (1 - life) * 0.58;
        }
      }
      const roadAngle = THREE.MathUtils.degToRad(state.steering / STEERING_WHEEL_LIMIT * STEERING_ROAD_MAX_DEG);
      for (const wheel of view.wheels) {
        if (wheel.modelType === "porsche992") {
          wheel.steerPivot.rotation.set(0, wheel.front ? -roadAngle : 0, 0);
        } else {
          wheel.steerPivot.rotation.set(0, 0, -roadAngle);
        }
        wheel.spinPivot.rotation.set(state.wheelSpin || 0, 0, 0);
        if (wheel.rotorPivot) wheel.rotorPivot.rotation.set(state.wheelSpin || 0, 0, 0);
      }
    }
    for (const [userId, view] of remoteCarViews) {
      if (!seen.has(userId)) view.group.visible = false;
    }
    const mapDrivers = [];
    for (const remote of remoteStates || []) {
      if (!remote || remote.stale || !remote.state || remote.userId === mpClient?.userId) continue;
      const profile = remote.profile || remoteProfiles[remote.userId] || {};
      mapDrivers.push({ id: remote.userId, x: remote.state.x, z: remote.state.z, heading: remote.state.heading || 0, name: profile.name || "Driver", color: profile.color || "#ff4d5e" });
    }
    window.dispatchEvent(new CustomEvent("simulator:remote-positions", { detail: { drivers: mapDrivers } }));
  }
  function setCameraResetVisible(visible) {
    if (resetCameraButton) resetCameraButton.hidden = !visible;
  }
  function resetCameraBehindCar() {
    const off = initialOffset.clone().applyAxisAngle(UP, carHeading);
    orbit.target.set(carPos.x, initialTarget.y, carPos.z);
    camera.position.copy(orbit.target).add(off);
    camera.up.set(0, 1, 0);
    orbit.update();
    setCameraResetVisible(false);
  }
  function resetCameraView() {
    manualOrbitInteraction = false;
    if (cockpit?.active) setCockpit(false, true);
    if (!orbit || !camera) return;
    camera.up.set(0, 1, 0);
    orbit.autoRotate = false;
    autoButton.classList.remove("active");
    autoButton.textContent = "Auto rotate";
    resetCameraBehindCar();
    setChase(true);
    orbit.update();
    setCameraResetVisible(false);
  }
  resetCameraButton?.addEventListener("click", resetCameraView);
  function setChase(on) {
    chaseCam = on;
    const btn = document.getElementById("chaseCam");
    if (btn) btn.classList.toggle("active", on);
  }
  function resetCar() {
    vehicleSpeed = 0;
    prevSpeed = 0;
    odometer = 0;
    resetCollisionDamageState(collisionDamageState);
    vehicleDamage = 0;
    if (activePhysicsContext) {
      const enduranceOptions = readEnduranceOptions();
      const enduranceEnabled = currentExperience === "open-world" && enduranceOptions.enabled;
      enduranceState = resetEnduranceState(enduranceState, activePhysicsContext.config, {
        enabled: enduranceEnabled,
        startFuelFraction: enduranceOptions.startFuelFraction,
        compound: enduranceOptions.compound
      });
      enduranceState.vehicleId = activeModelId;
      fuelStarvationTimerSeconds = 0;
      pitStopState = createPitStopState(pitLaneLayout);
    }
    applyVehicleLighting();
    if (damageSmokeGroup) damageSmokeGroup.visible = false;
    updateDamageReadout();
    longAccelSmooth = 0;
    latAccelSmooth = 0;
    releaseDriveInputs();
    throttle = throttleTarget = 0;
    brake = brakeTarget = 0;
    steeringAngle = steeringTarget = 0;
    steeringPointerId = null;
    steeringLastPointerAngle = null;
    keyboardSteering.clear();
    clutchPos = clutchTarget = 0;
    clutchKey = false;
    clutchPointers.clear();
    acceleratorPointers.clear();
    brakePointers.clear();
    touchRoles.clear();
    autoClutch = false;
    autoShifting = false;
    autoShiftTime = 0;
    autoTarget = 0;
    gear = 0;
    gearOverride = null;
    gearOverrideTimer = 0;
    grindTimer = 0;
    knob.x = 105;
    knob.y = GATE.NY;
    spawnCarAtOrigin();
    if (orbit) {
      resetCameraBehindCar();
      setChase(true);
    }
    renderControlUI();
  }
  // A compact top-view outline is a better match for a real car than the old
  // full-width rectangle. The nose and tail taper, so a car can pass a nearby
  // vehicle without the empty corners of a rectangular hitbox blocking it.
  // Coordinates are local to the vehicle centre: [lateral metres, forward metres].
  const MULTIPLAYER_CAR_HITBOXES = Object.freeze({
    laferrari: Object.freeze([
      [-0.43, 2.30], [0.43, 2.30], [0.68, 2.12], [0.84, 1.72],
      [0.99, 1.12], [0.99, -1.18], [0.90, -1.76], [0.69, -2.13],
      [0.44, -2.30], [-0.44, -2.30], [-0.69, -2.13], [-0.90, -1.76],
      [-0.99, -1.18], [-0.99, 1.12], [-0.84, 1.72], [-0.68, 2.12]
    ]),
    porsche992: Object.freeze([
      [-0.44, 2.31], [0.44, 2.31], [0.70, 2.13], [0.87, 1.74],
      [0.97, 1.14], [0.97, -1.22], [0.91, -1.82], [0.70, -2.16],
      [0.46, -2.31], [-0.46, -2.31], [-0.70, -2.16], [-0.91, -1.82],
      [-0.97, -1.22], [-0.97, 1.14], [-0.87, 1.74], [-0.70, 2.13]
    ])
  });
  function getMultiplayerCarPolygon(x, z, heading, modelId) {
    const outline = MULTIPLAYER_CAR_HITBOXES[modelId] || MULTIPLAYER_CAR_HITBOXES.laferrari;
    const forwardX = Math.sin(heading), forwardZ = Math.cos(heading);
    const rightX = Math.cos(heading), rightZ = -Math.sin(heading);
    return outline.map(([lateral, longitudinal]) => ({
      x: x + rightX * lateral + forwardX * longitudinal,
      z: z + rightZ * lateral + forwardZ * longitudinal
    }));
  }
  function getMultiplayerCarOverlap(ax, az, aHeading, aModelId, bx, bz, bHeading, bModelId, tieBreak = 1) {
    const polygonA = getMultiplayerCarPolygon(ax, az, aHeading, aModelId);
    const polygonB = getMultiplayerCarPolygon(bx, bz, bHeading, bModelId);
    let minimumOverlap = Infinity;
    let normalX = 0, normalZ = 0;
    const axesToCheck = [polygonA, polygonB];
    for (const polygon of axesToCheck) {
      for (let index = 0; index < polygon.length; index++) {
        const first = polygon[index];
        const second = polygon[(index + 1) % polygon.length];
        const edgeX = second.x - first.x;
        const edgeZ = second.z - first.z;
        const edgeLength = Math.hypot(edgeX, edgeZ);
        if (edgeLength < 1e-8) continue;
        const axisX = -edgeZ / edgeLength;
        const axisZ = edgeX / edgeLength;
        let minA = Infinity, maxA = -Infinity;
        let minB = Infinity, maxB = -Infinity;
        for (const point of polygonA) {
          const projection = point.x * axisX + point.z * axisZ;
          minA = Math.min(minA, projection);
          maxA = Math.max(maxA, projection);
        }
        for (const point of polygonB) {
          const projection = point.x * axisX + point.z * axisZ;
          minB = Math.min(minB, projection);
          maxB = Math.max(maxB, projection);
        }
        const overlap = Math.min(maxA, maxB) - Math.max(minA, minB);
        if (overlap <= 0) return null;
        if (overlap < minimumOverlap) {
          minimumOverlap = overlap;
          const centreProjection = (ax - bx) * axisX + (az - bz) * axisZ;
          const sign = Math.abs(centreProjection) > 1e-5 ? Math.sign(centreProjection) : tieBreak;
          normalX = axisX * sign;
          normalZ = axisZ * sign;
        }
      }
    }
    return Number.isFinite(minimumOverlap) ? { depth: minimumOverlap, normalX, normalZ } : null;
  }
  function rebasePhysicsVelocityHeading(physicsState, nextHeadingRad) {
    const previousHeading = Number(physicsState.headingRad) || 0;
    const delta = Math.atan2(Math.sin(nextHeadingRad - previousHeading), Math.cos(nextHeadingRad - previousHeading));
    if (Math.abs(delta) < 1e-9) {
      physicsState.headingRad = nextHeadingRad;
      return;
    }
    const oldCos = Math.cos(previousHeading), oldSin = Math.sin(previousHeading);
    const worldX = oldCos * physicsState.velocityMps.x + oldSin * physicsState.velocityMps.z;
    const worldZ = -oldSin * physicsState.velocityMps.x + oldCos * physicsState.velocityMps.z;
    const nextCos = Math.cos(nextHeadingRad), nextSin = Math.sin(nextHeadingRad);
    physicsState.velocityMps.x = worldX * nextCos - worldZ * nextSin;
    physicsState.velocityMps.z = worldX * nextSin + worldZ * nextCos;
    physicsState.headingRad = nextHeadingRad;
  }
  function resolveMultiplayerCarCollisions(previousX, previousZ, previousHeading, remoteStates, physicsState) {
    if (!mpClient?.room || !mpClient.worldReady || !Array.isArray(remoteStates) || !remoteStates.length) return false;
    const remotes = remoteStates.filter(remote => remote && !remote.stale && remote.state
      && remote.userId && remote.userId !== mpClient.userId).map(remote => ({
        ...remote,
        modelId: remote.profile?.modelId === "porsche992" ? "porsche992" : "laferrari"
      }));
    if (!remotes.length) return false;

    const dx = carPos.x - previousX;
    const dz = carPos.z - previousZ;
    const distance = Math.hypot(dx, dz);
    const steps = Math.max(1, Math.ceil(distance / 0.2));
    const headingDelta = Math.atan2(Math.sin(carHeading - previousHeading), Math.cos(carHeading - previousHeading));
    let safeX = previousX, safeZ = previousZ, safeT = 0;

    for (let step = 0; step <= steps; step++) {
      const t = step / steps;
      const sampleX = previousX + dx * t;
      const sampleZ = previousZ + dz * t;
      const sampleHeading = previousHeading + headingDelta * t;
      let collision = null;
      let collidedRemote = null;
      for (const remote of remotes) {
        const remoteState = remote.state;
        const tieBreak = String(mpClient.userId).localeCompare(String(remote.userId)) < 0 ? -1 : 1;
        // Preserve the vehicle-specific polygon outlines in both broad and
        // narrow phases. Remote cars remain network-driven; this client only
        // applies the reciprocal impulse to its locally simulated vehicle.
        if (Math.hypot(sampleX - remoteState.x, sampleZ - remoteState.z) > 5.15) continue;
        collision = getMultiplayerCarOverlap(
          sampleX, sampleZ, sampleHeading, activeModelId,
          remoteState.x, remoteState.z, remoteState.heading || 0, remote.modelId,
          tieBreak
        );
        if (collision) {
          collidedRemote = remote;
          break;
        }
      }

      if (!collision || !collidedRemote) {
        safeX = sampleX;
        safeZ = sampleZ;
        safeT = t;
        continue;
      }

      const remoteState = collidedRemote.state;
      const remoteHeading = Number(remoteState.heading) || 0;
      if (step === 0) {
        // Correct network interpolation overlap by the minimum SAT separation.
        // This is positional depenetration only; impact forces are resolved
        // below using relative velocity and contact-point angular response.
        let correctedX = sampleX;
        let correctedZ = sampleZ;
        for (let pass = 0; pass < 5; pass++) {
          let separated = true;
          for (const remote of remotes) {
            const state = remote.state;
            const tieBreak = String(mpClient.userId).localeCompare(String(remote.userId)) < 0 ? -1 : 1;
            if (Math.hypot(correctedX - state.x, correctedZ - state.z) > 5.15) continue;
            const overlap = getMultiplayerCarOverlap(
              correctedX, correctedZ, sampleHeading, activeModelId,
              state.x, state.z, state.heading || 0, remote.modelId,
              tieBreak
            );
            if (!overlap) continue;
            correctedX += overlap.normalX * (overlap.depth + 0.035);
            correctedZ += overlap.normalZ * (overlap.depth + 0.035);
            separated = false;
          }
          if (separated) break;
        }
        carPos.set(correctedX, physicsState.positionM.y, correctedZ);
        carHeading = sampleHeading;
      } else {
        // Swept collision stops at the last clear point; it cannot tunnel
        // through a remote car even when a rendered frame spans a long move.
        carPos.set(safeX, physicsState.positionM.y, safeZ);
        carHeading = previousHeading + headingDelta * safeT;
      }

      rebasePhysicsVelocityHeading(physicsState, carHeading);
      const normal = { x: collision.normalX, z: collision.normalZ };
      const localContact = getVehicleContactPointLocal(normal, carHeading, 0.98, 2.31);
      const otherContact = getVehicleContactPointLocal(
        { x: -normal.x, z: -normal.z }, remoteHeading, 0.98, 2.31
      );
      const remoteSpeed = Number.isFinite(remoteState.speed) ? remoteState.speed : 0;
      const remoteConfig = physicsConfigByModel[collidedRemote.modelId] || physicsConfigByModel.laferrari;
      const remoteBody = {
        headingRad: remoteHeading,
        velocityWorld: {
          x: Math.sin(remoteHeading) * remoteSpeed,
          z: Math.cos(remoteHeading) * remoteSpeed
        },
        yawRateRadps: Number(remoteState.yawRate) || 0,
        massKg: remoteConfig.massKg,
        yawInertiaKgM2: remoteConfig.yawInertiaKgM2,
        contactPointLocal: otherContact,
        halfWidthM: 0.98,
        halfLengthM: 2.31
      };
      handleCollisionImpact(`multiplayer:${collidedRemote.userId}`, physicsState, {
        normalX: normal.x,
        normalZ: normal.z,
        contactPointLocal: localContact,
        halfWidthM: 0.98,
        halfLengthM: 2.31,
        positionM: { x: carPos.x, y: carPos.y, z: carPos.z },
        restitution: 0.12,
        frictionCoefficient: 0.42
      }, activePhysicsContext.config, remoteBody);

      physicsState.positionM.x = carPos.x;
      physicsState.positionM.z = carPos.z;
      currentYawRate = physicsState.yawRateRadps;
      const forward = physicsState.velocityMps.z;
      vehicleSpeed = Math.sign(forward || requestedDriveForceN || 1) * Math.hypot(physicsState.velocityMps.x, forward);
      physicsState.speedMps = Math.abs(vehicleSpeed);
      if (circuitMap) {
        const boundary = circuitMap.constrainPosition(carPos.x, carPos.z);
        if (boundary.blocked) carPos.set(boundary.x, carPos.y, boundary.z);
      }
      return true;
    }
    return false;
  }
  function updateMotion(dt, multiplayerRemoteStates = []) {
    if (!carPivot || !fourWheelPhysicsState || !activePhysicsContext || wheelPhysicsLayout.length !== 4) return;
    const physicsStepStartMs = performance.now();
    physicsTelemetryElapsedSeconds += dt;
    const previousX = carPos.x, previousZ = carPos.z;
    const previousHeading = carHeading;
    const previousForwardVelocity = fourWheelPhysicsState.velocityMps.z;
    const physicsState = fourWheelPhysicsState;
    advanceCollisionDamageStep(collisionDamageState, dt);
    const damageEffects = getCollisionDamageEffects(collisionDamageState);
    const roadAngle = THREE.MathUtils.degToRad(steeringAngle * damageEffects.steeringResponseScale / STEERING_WHEEL_LIMIT * STEERING_ROAD_MAX_DEG)
      + damageEffects.steeringBiasRad;
    const sampledRoadHeights = sampleSuspensionRoadHeights(physicsState);
    const wheelStepInputs = wheelPhysicsLayout.map((wheel, index) => ({
      ...wheel,
      roadHeightM: sampledRoadHeights[index] || 0,
      surfaceType: wheelRoadSurfaceSamples[index]?.surfaceType || 'dry-asphalt',
      surfaceWorldX: wheelRoadSurfaceSamples[index]?.worldX ?? carPos.x,
      surfaceWorldZ: wheelRoadSurfaceSamples[index]?.worldZ ?? carPos.z
    }));
    // Slider/checkbox values change at human speed. Re-reading them from the DOM on
    // every 120 Hz substep is wasted work, so sample them at most every 100 ms.
    const environmentNow = performance.now();
    if (environmentNow - environmentInputsReadAt > 100 || !environmentInputsCache) {
      environmentInputsReadAt = environmentNow;
      cachedEnvironmentControls ||= {
        rain: document.getElementById('rainIntensity'),
        wing: document.getElementById('rearWingAdjustment'),
        drying: document.getElementById('weatherDrying')
      };
      const { rain, wing, drying } = cachedEnvironmentControls;
      environmentInputsCache = {
        rainIntensity: rain ? clamp(Number(rain.value) / 100, 0, 1) : 0,
        rearWingAdjustment: wing ? clamp(Number(wing.value) / 100, 0, 1) : undefined,
        dryingEnabled: drying ? drying.checked : true,
        assist: readDriverAssistSettings()
      };
    }
    const environmentInputs = {
      rainIntensity: environmentInputsCache.rainIntensity,
      rearWingAdjustment: environmentInputsCache.rearWingAdjustment,
      dryingEnabled: environmentInputsCache.dryingEnabled,
      trackSeed: circuitMap?.seed ?? 0,
      wheelSurfaceSamples: wheelRoadSurfaceSamples
    };

    stepVehicleDynamics(
      physicsState,
      {
        wheelPositionsM: wheelStepInputs,
        steeringAngleRad: -roadAngle,
        driveForceN: requestedDriveForceN,
        wheelDriveTorquesNm: requestedWheelDriveTorquesNm,
        brakeForceN: requestedBrakeForceN,
        brake: brake / 100,
        throttle: throttle / 100,
        ...environmentInputsCache.assist,
        ...environmentInputs,
        tyreConditions: getTyreConditionInputs(enduranceState, collisionDamageState.wheelDamage, {
          includeWhenDisabled: true,
          wheelStates: physicsState.wheels,
          vehicleConfig: activePhysicsContext.config
        }),
        enduranceEnabled: currentExperience === "open-world" && Boolean(enduranceState?.enabled),
        damageEffects,
        driveTorqueScaleApplied: clamp(Number(physicsState.assistState?.driveTorqueScale ?? 1), 0.1, 1)
      },
      activePhysicsContext.config,
      dt
    );
    updatePhysicsDrivenFeedback(physicsState);
    if (currentExperience === "open-world" && enduranceState?.enabled) {
      advanceTyreEndurance(enduranceState, physicsState.wheels, dt, activePhysicsContext.config);
    }

    const syncChassisPose = () => {
      carPos.set(physicsState.positionM.x, physicsState.positionM.y, physicsState.positionM.z);
      carHeading = physicsState.headingRad;
      currentYawRate = physicsState.yawRateRadps;
      const forwardSpeed = physicsState.velocityMps.z;
      const speedSign = Math.sign(forwardSpeed || requestedDriveForceN || 1);
      vehicleSpeed = speedSign * Math.hypot(physicsState.velocityMps.x, forwardSpeed);
      physicsState.speedMps = Math.abs(vehicleSpeed);
    };
    syncChassisPose();

    // Generated-corridor boundaries return an inward collision normal. The
    // force solver now resolves the velocity/rotation from the impact instead
    // of multiplying vehicle speed by a fixed constant.
    if (circuitMap) {
      const boundary = circuitMap.constrainPosition(carPos.x, carPos.z);
      if (boundary.blocked) {
        const correctionX = boundary.x - carPos.x;
        const correctionZ = boundary.z - carPos.z;
        const normalLength = Math.hypot(boundary.normal?.x ?? correctionX, boundary.normal?.z ?? correctionZ) || 1;
        const normalX = boundary.normal?.x ?? correctionX / normalLength;
        const normalZ = boundary.normal?.z ?? correctionZ / normalLength;
        const contactLocal = getVehicleContactPointLocal({ x: normalX, z: normalZ }, carHeading, 0.98, 2.2);
        handleCollisionImpact(`corridor:${boundary.contact?.side || 'edge'}`, physicsState, {
          normalX, normalZ, contactPointLocal: contactLocal,
          halfWidthM: 0.98, halfLengthM: 2.2,
          positionM: { x: carPos.x, y: physicsState.positionM.y, z: carPos.z },
          restitution: 0.035, frictionCoefficient: 0.42
        }, activePhysicsContext.config);
        carPos.set(boundary.x, physicsState.positionM.y, boundary.z);
        physicsState.positionM.x = boundary.x;
        physicsState.positionM.z = boundary.z;
        syncChassisPose();
      }
    }

    // Keep swept oriented-box detection for barriers, poles and signal parts.
    // Collider vertical bounds are tested before contact, preserving the
    // existing clearance below the elevated traffic-light gantry crossbar.
    const componentBoundary = resolveRegisteredTrackComponentCollisions({
      position: { x: carPos.x, z: carPos.z },
      previousPosition: { x: previousX, z: previousZ },
      heading: carHeading,
      halfWidth: 0.98,
      halfLength: 2.2,
      bottom: 0.04,
      height: 1.5,
      sweepStep: 0.18,
      padding: 0.015
    });
    if (componentBoundary.blocked) {
      const normal = componentBoundary.normal || { x: 0, z: -1 };
      const contactLocal = getVehicleContactPointLocal(normal, carHeading, 0.98, 2.2);
      const colliderKind = componentBoundary.contact?.colliderKind || componentBoundary.collider?.kind || 'track-component';
      handleCollisionImpact(`track:${componentBoundary.contact?.colliderId || 'component'}`, physicsState, {
        normalX: normal.x, normalZ: normal.z,
        contactPointLocal: contactLocal,
        halfWidthM: 0.98, halfLengthM: 2.2,
        positionM: { x: componentBoundary.contact?.impactPosition?.x ?? carPos.x, y: physicsState.positionM.y, z: componentBoundary.contact?.impactPosition?.z ?? carPos.z },
        restitution: colliderKind.includes('traffic-light') ? 0.045 : 0.075,
        frictionCoefficient: 0.34
      }, activePhysicsContext.config);
      carPos.set(componentBoundary.x, physicsState.positionM.y, componentBoundary.z);
      physicsState.positionM.x = componentBoundary.x;
      physicsState.positionM.z = componentBoundary.z;
      syncChassisPose();
    }

    resolveMultiplayerCarCollisions(previousX, previousZ, previousHeading, multiplayerRemoteStates, physicsState);
    physicsState.positionM.x = carPos.x;
    physicsState.positionM.z = carPos.z;
    // Multiplayer/track collision helpers operate in the XZ plane. Keep the
    // suspension-derived chassis heave when those helpers reposition a car.
    carPos.y = physicsState.positionM.y;
    physicsState.headingRad = carHeading;
    physicsState.yawRateRadps = currentYawRate;
    const finalForwardVelocity = physicsState.velocityMps.z;
    const signedSpeed = Math.sign(finalForwardVelocity || requestedDriveForceN || 1);
    vehicleSpeed = signedSpeed * Math.hypot(physicsState.velocityMps.x, finalForwardVelocity);
    physicsState.speedMps = Math.abs(vehicleSpeed);

    odometer += Math.hypot(carPos.x - previousX, carPos.z - previousZ);
    const forwardAcceleration = dt > 0 ? (finalForwardVelocity - previousForwardVelocity) / dt : 0;
    longAccelSmooth = smooth(longAccelSmooth, forwardAcceleration, 6, dt);
    latAccelSmooth = smooth(latAccelSmooth, physicsState.accelerationMps2.x, 6, dt);
    // Chassis attitude now comes from the four suspension corner deflections,
    // anti-roll forces and damped sprung-body response rather than the old
    // acceleration-only visual carTilt approximation.
    pitchAngle = physicsState.suspensionState.body.pitchRad;
    rollAngle = physicsState.suspensionState.body.rollRad;
    prevSpeed = vehicleSpeed;

    const wheelAngles = physicsState.wheels.map(wheel => wheel.rotationAngleRad);
    wheelSpinAngle = wheelAngles.length
      ? wheelAngles.reduce((sum, angle) => sum + angle, 0) / wheelAngles.length
      : wheelSpinAngle;

    const physicsStepCostMs = Math.max(0, performance.now() - physicsStepStartMs);
    const diagnosticSnapshot = inspectPhysicsFrame(physicsDiagnosticsState, {
      state: physicsState,
      powertrainState,
      dtSeconds: dt,
      stepCostMs: physicsStepCostMs
    });
    physicsTelemetryPublishAccumulator += dt;
    physicsTelemetryOverlayEl ||= document.getElementById('physicsTestingOverlay');
    const telemetryInterval = physicsTelemetryOverlayEl && !physicsTelemetryOverlayEl.hidden ? 0.05 : 0.25;
    if (physicsTelemetryPublishAccumulator >= telemetryInterval) {
      physicsTelemetryPublishAccumulator %= telemetryInterval;
      const telemetry = createPhysicsTelemetrySnapshot({
        state: physicsState,
        powertrainState,
        vehicleConfig: activePhysicsContext.config,
        modelId: activeModelId,
        gear,
        controls: {
          throttle,
          brake,
          clutch: clutchPos,
          steeringAngleDeg: roadAngle * 180 / Math.PI,
          wheelLayout: wheelPhysicsLayout
        },
        damage: collisionDamageState.categories,
        vehicleDamage,
        enduranceState,
        engineThermalState,
        elapsedSeconds: physicsTelemetryElapsedSeconds,
        stepCostMs: physicsStepCostMs,
        diagnostics: diagnosticSnapshot
      });
      window.dispatchEvent(new CustomEvent("simulator:physics-telemetry", { detail: telemetry }));
    }
  }

  function setRange(r) {
    if (!["D", "N", "R"].includes(r)) return;
    autoRange = r;
    const b = document.getElementById("rangeBtn");
    if (b) b.textContent = "Range: " + r;
    for (const button of document.querySelectorAll("[data-auto-range]")) {
      const active = button.dataset.autoRange === r;
      button.classList.toggle("active", active);
      button.setAttribute("aria-pressed", String(active));
    }
  }
  function autoPickGear() {
    const speedMps = Math.abs(vehicleSpeed);
    const maxGear = getConfiguredGearCount();
    if (autoRange === "N") return 0;
    if (autoRange === "R" && vehicleSpeed > AUTO_RANGE_CHANGE_SPEED) return gear > 0 ? gear : 0;
    if (autoRange === "D" && vehicleSpeed < -AUTO_RANGE_CHANGE_SPEED) return gear < 0 ? gear : 0;
    if (autoRange === "R") return -1;
    if (gear < 0 && vehicleSpeed < -AUTO_RANGE_CHANGE_SPEED) return gear;
    let selected = gear;
    if (selected <= 0) return 1;
    const metrics = getDrivenWheelMetrics();
    const wheelRadius = metrics.wheelRadiusM || activePhysicsContext?.config?.wheelRadiusRearM || 0.35;
    const upshiftRpm = getRedlineRPM() * 0.88;
    const downshiftRpm = getRedlineRPM() * 0.48;
    const currentSpeedAtUpshift = getGearSpeedAtRPM(activePhysicsContext.config, selected, wheelRadius, upshiftRpm);
    if (selected < maxGear && speedMps > currentSpeedAtUpshift) return selected + 1;
    if (selected > 1) {
      const targetDownshiftRpm = getEngineRPMFromWheelSpeedFallback(speedMps, selected - 1, wheelRadius);
      const currentGearRpm = getEngineRPMFromWheelSpeedFallback(speedMps, selected, wheelRadius);
      if (currentGearRpm < downshiftRpm && targetDownshiftRpm < getRedlineRPM() * 0.92) return selected - 1;
    }
    return selected;
  }
  function getEngineRPMFromWheelSpeedFallback(speedMps, selectedGear, wheelRadiusM) {
    const ratio = Math.abs(getGearRatio(activePhysicsContext?.config, selectedGear));
    const finalDrive = Math.max(0.1, getActiveTransmissionSpec().finalDriveRatio || 1);
    return Math.abs(speedMps) / Math.max(0.05, wheelRadiusM) * ratio * finalDrive * 60 / (Math.PI * 2);
  }
  function updateAuto(dt) {
    if (!autoGear) {
      autoClutch = false;
      autoShifting = false;
      return;
    }
    if (!engineRunning || engineStalled) {
      autoClutch = false;
      autoShifting = false;
      return;
    }
    if (autoShifting) {
      autoShiftTime += dt;
      autoClutch = true;
      if (clutchPos > 60 && gear !== autoTarget && !gearOverride) requestGear(autoTarget);
      if (gear === autoTarget && autoShiftTime > 0.25 || autoShiftTime > 1.1) {
        autoShifting = false;
        autoClutch = false;
      }
      return;
    }
    autoClutch = false;
    const want = autoPickGear();
    if (want !== gear) {
      autoShifting = true;
      autoShiftTime = 0;
      autoTarget = want;
      autoClutch = true;
    }
  }
  function applyWheelRotations(spinAngles = wheelSpinAngle) {
    const damageEffects = getCollisionDamageEffects(collisionDamageState);
    const roadAngle = THREE.MathUtils.degToRad(steeringAngle * damageEffects.steeringResponseScale / STEERING_WHEEL_LIMIT * STEERING_ROAD_MAX_DEG)
      + damageEffects.steeringBiasRad;
    const perWheelAngles = Array.isArray(spinAngles) ? spinAngles : null;
    for (let index = 0; index < wheelRig.length; index++) {
      const wheel = wheelRig[index];
      const wheelSpin = perWheelAngles && Number.isFinite(perWheelAngles[index])
        ? perWheelAngles[index]
        : Number.isFinite(spinAngles) ? spinAngles : wheelSpinAngle;
      const wheelSteerAngle = (wheel.front ? roadAngle : 0) + damageEffects.wheelAlignmentOffsetRad[index];
      if (wheel.modelType === "porsche992") {
        const steerAxis = wheel.steerAxis || new THREE.Vector3(0, 1, 0);
        wheelSteerQuaternion.setFromAxisAngle(steerAxis, -wheelSteerAngle);
        wheel.steerPivot.quaternion.copy(wheelSteerQuaternion);
        const spinAxis = wheel.spinAxis || new THREE.Vector3(1, 0, 0);
        wheelSpinQuaternion.setFromAxisAngle(spinAxis, wheelSpin);
        wheel.spinPivot.quaternion.copy(wheelSpinQuaternion);
      } else {
        wheel.steerPivot.rotation.set(0, 0, -wheelSteerAngle);
        wheelSpinQuaternion.setFromAxisAngle(wheelSpinAxis, wheelSpin);
        wheel.spinPivot.quaternion.copy(wheelSpinQuaternion);
        if (wheel.rotorPivot) wheel.rotorPivot.quaternion.copy(wheelSpinQuaternion);
      }
    }
  }
  function isMultiplayerGridPreparation() {
    return currentExperience === "multiplayer"
      && Boolean(mpClient?.room)
      && !mpClient?.hostDisconnected
      && appShell?.classList.contains("mp-grid-prestart")
      && !multiplayerRaceStarted;
  }
  function toggleLocalMultiplayerReady() {
    if (!mpClient?.room || mpClient.hostDisconnected || currentExperience !== "multiplayer" || !mpClient.gameStarted || mpClient.sessionStarted
      || multiplayerCountdownActive || multiplayerRaceStarted || multiplayerRaceFinished) return false;
    if (!engineRunning || engineStarting || engineStalled) {
      if (driveMsg) {
        driveMsg.textContent = "START THE ENGINE BEFORE PRESSING READY";
        driveMsg.className = "drive-msg show warn";
      }
      renderMultiplayerStats();
      return false;
    }
    const nextReady = !mpClient.localReady;
    if (!mpClient.setReady(nextReady)) {
      renderMultiplayerStatus("Could not update your ready status. Check the room connection.");
      return false;
    }
    if (driveMsg) {
      driveMsg.textContent = nextReady ? "READY · WAITING FOR THE OTHER DRIVERS" : "READY STATUS CLEARED";
      driveMsg.className = "drive-msg show warn";
    }
    renderMultiplayerStats();
    renderMultiplayerRoster();
    return true;
  }
  // Write-through DOM caches: setting identical text/attributes still invalidates style
  // and layout in some engines, so the HUD (refreshed 20x per second) only writes changes.
  const domWriteCache = new WeakMap();
  let clutchCaptionEl = null;
  function domCacheFor(el) {
    let entry = domWriteCache.get(el);
    if (!entry) { entry = Object.create(null); domWriteCache.set(el, entry); }
    return entry;
  }
  function setTextIfChanged(el, value) {
    if (!el) return;
    const next = String(value);
    const cache = domCacheFor(el);
    if (cache.text === next && el.isConnected) return;
    cache.text = next;
    el.textContent = next;
  }
  function setAttrIfChanged(el, name, value) {
    if (!el) return;
    const next = String(value);
    const cache = domCacheFor(el);
    const key = "a:" + name;
    if (cache[key] === next) return;
    cache[key] = next;
    el.setAttribute(name, next);
  }
  function setStylePropIfChanged(el, name, value, direct = false) {
    if (!el) return;
    const next = String(value);
    const cache = domCacheFor(el);
    const key = "s:" + name;
    if (cache[key] === next) return;
    cache[key] = next;
    if (direct) el.style[name] = next;
    else el.style.setProperty(name, next);
  }
  function renderControlUI() {
    setStylePropIfChanged(steeringWheel, "transform", `rotate(${steeringAngle.toFixed(1)}deg)`, true);
    setAttrIfChanged(steeringWheel, "aria-valuenow", String(Math.round(steeringAngle)));
    setTextIfChanged(steerValue, `${Math.round(steeringAngle)}°`);
    setStylePropIfChanged(accelerator, "--throttle", `${throttle.toFixed(0)}%`);
    accelerator.classList.toggle("pressed", throttleTarget > 0);
    setAttrIfChanged(accelerator, "aria-pressed", throttleTarget > 0 ? "true" : "false");
    setTextIfChanged(throttleValue, `${Math.round(throttle)}%`);
    setStylePropIfChanged(brakePedal, "--brake", `${brake.toFixed(0)}%`);
    brakePedal.classList.toggle("pressed", brakeTarget > 0);
    setAttrIfChanged(brakePedal, "aria-pressed", brakeTarget > 0 ? "true" : "false");
    setTextIfChanged(brakeValue, `${Math.round(brake)}%`);
    const speedKmh = Math.abs(vehicleSpeed) * 3.6;
    setTextIfChanged(speedValue, `${Math.round(speedKmh)} km/h`);
    updateDamageReadout();
    setTextIfChanged(rpmValue, engineStarting ? "STARTING" : engineStalled ? "STALLED" : engineRunning ? `${Math.round(engineRPM).toLocaleString()} RPM` : "ENGINE OFF");
    setStylePropIfChanged(rpmValue, "color", engineStarting ? "#ffd08a" : engineStalled ? "#ff7777" : !engineRunning ? "#aeb9c8" : engineRPM > 8200 ? "#ff6b6b" : "#7ed8b3", true);
    const gl = gearLabel(gear);
    setTextIfChanged(gearValue, autoGear && gear > 0 ? "D" + gl : gl);
    setTextIfChanged(knobLabel, gl);
    setAttrIfChanged(gearKnob, "transform", `translate(${knob.x.toFixed(1)} ${knob.y.toFixed(1)})`);
    gearBox.classList.toggle("grind", grindTimer > 0);
    if (gearPod && gearPod.dataset.engineRunning !== String(engineRunning)) {
      gearPod.dataset.engineRunning = String(engineRunning);
    }
    setStylePropIfChanged(clutchPedal, "--clutch", `${clutchPos.toFixed(0)}%`);
    clutchPedal.classList.toggle("pressed", clutchTarget > 4);
    setAttrIfChanged(clutchPedal, "aria-pressed", clutchTarget > 4 ? "true" : "false");
    setAttrIfChanged(clutchPedal, "aria-label", "Press and hold clutch; slide finger upward to release gradually");
    clutchCaptionEl ||= clutchPedal.closest(".pedal-column")?.querySelector(".control-caption") || null;
    const clutchCaption = clutchCaptionEl;
    if (clutchCaption) clutchCaption.textContent = isTouchDevice ? "HOLD + SLIDE UP" : "CLUTCH";
    setTextIfChanged(clutchValue, `${Math.round(clutchPos)}%`);
    setTextIfChanged(distValue, odometer < 1e3 ? `${Math.round(odometer)} m` : `${(odometer / 1e3).toFixed(2)} km`);
    const engineStartKeyLabel = formatKeyboardCode(getBoundKeyCode("startEngine"));
    const clutchKeyLabel = formatKeyboardCode(getBoundKeyCode("clutch"));
    const engineStartHelp = gear === 0
      ? `In neutral, press ${engineStartKeyLabel} to start. If a gear is engaged, hold ${clutchKeyLabel} while pressing ${engineStartKeyLabel}.`
      : `Hold ${clutchKeyLabel} while pressing ${engineStartKeyLabel} to start in gear.`;
    const engineButtonLabel = engineStarting ? "Starting…" : engineRunning ? "Engine: ON" : engineStalled ? `Restart engine (${engineStartKeyLabel})` : `Start engine (${engineStartKeyLabel})`;
    if (startEngineButton) {
      startEngineButton.title = engineStartHelp;
      startEngineButton.disabled = !loaded || engineStarting || engineRunning;
      setTextIfChanged(startEngineButton, engineButtonLabel);
      startEngineButton.classList.toggle("active", engineRunning);
    }
    if (startEngineDriveButton) {
      const multiplayerGridPreparation = isMultiplayerGridPreparation();
      const waitingForStartSignal = multiplayerGridPreparation && Boolean(mpClient?.sessionStarted);
      const canMarkReady = multiplayerGridPreparation && engineRunning && !engineStarting && !engineStalled;
      if (multiplayerGridPreparation) {
        startEngineDriveButton.hidden = false;
        startEngineDriveButton.disabled = !loaded || engineStarting || waitingForStartSignal;
        startEngineDriveButton.textContent = waitingForStartSignal
          ? "RACE STARTING"
          : canMarkReady
            ? (mpClient?.localReady ? "READY ✓ · CANCEL" : "READY")
            : engineStalled ? `RESTART ENGINE (${engineStartKeyLabel})` : `START ENGINE (${engineStartKeyLabel})`;
        startEngineDriveButton.title = waitingForStartSignal
          ? "All drivers are ready. The synchronized race start sequence is running."
          : canMarkReady
            ? `Press ${engineStartKeyLabel} on PC or tap this button to confirm/cancel Ready.`
            : `${engineStartHelp} After the engine starts, press ${engineStartKeyLabel} again to mark Ready.`;
        startEngineDriveButton.classList.toggle("active", canMarkReady && Boolean(mpClient?.localReady));
        startEngineDriveButton.classList.toggle("is-ready", canMarkReady && Boolean(mpClient?.localReady));
      } else {
        startEngineDriveButton.title = engineStartHelp;
        startEngineDriveButton.disabled = !loaded || engineStarting || engineRunning;
        setTextIfChanged(startEngineDriveButton, engineButtonLabel);
        startEngineDriveButton.classList.toggle("active", engineRunning);
        startEngineDriveButton.classList.remove("is-ready");
        startEngineDriveButton.hidden = engineRunning;
      }
    }
    if (mpReadyButton && currentExperience === "multiplayer" && mpClient?.room) {
      mpReadyButton.disabled = Boolean(mpClient.sessionStarted) || !engineRunning || engineStarting || engineStalled;
    }
    if (engineStarting) {
      driveMsg.textContent = engineStartRequiresClutch
        ? `STARTING ENGINE — KEEP ${clutchKeyLabel} PRESSED`
        : "STARTING ENGINE — KEEP THE GEARBOX IN NEUTRAL";
      driveMsg.className = "drive-msg show warn";
    } else if (engineStalled) {
      driveMsg.textContent = (isTouchDevice ? "ENGINE STALLED — HOLD CLUTCH + TAP RESTART ENGINE" : `ENGINE STALLED — HOLD ${clutchKeyLabel} + PRESS ${engineStartKeyLabel} / START ENGINE`);
      driveMsg.className = "drive-msg show danger";
    } else if (!engineRunning) {
      driveMsg.textContent = gear === 0
        ? `ENGINE OFF — PRESS ${engineStartKeyLabel} TO START IN NEUTRAL`
        : `ENGINE OFF — HOLD ${clutchKeyLabel} + PRESS ${engineStartKeyLabel}`;
      driveMsg.className = "drive-msg show warn";
    } else if (grindTimer > 0) {
      driveMsg.textContent = ("PRESS CLUTCH FULLY TO SHIFT");
      driveMsg.className = "drive-msg show danger";
    } else if (engineLugging && engineRunning && !autoGear) {
      driveMsg.textContent = ("ENGINE LUGGING — DOWNSHIFT OR PRESS CLUTCH");
      driveMsg.className = "drive-msg show danger";
    } else if (!autoGear && gear === 0 && throttle > 25 && Math.abs(vehicleSpeed) < 0.5) {
      driveMsg.textContent = ("NEUTRAL — HOLD CLUTCH, SELECT GEAR 1, THEN RELEASE GRADUALLY + ACCEL");
      driveMsg.className = "drive-msg show warn";
    } else driveMsg.className = "drive-msg";
    syncTransmissionModeUI();
  }
  function clutchIsCommanded() {
    return clutchKey || autoClutch || clutchPos >= 45 || Array.from(clutchPointers.values()).some((pointer) => pointer.target >= 45);
  }
  function requestEngineStart() {
    if (engineRunning || engineStarting) return;
    if (currentExperience === "open-world" && enduranceState?.enabled && enduranceState.fuel.remainingL <= 1e-6) {
      driveMsg.textContent = "FUEL EMPTY — REQUEST A PIT STOP TO REFUEL";
      driveMsg.className = "drive-msg show danger";
      triggerFeedback(0.18, [18]);
      return;
    }
    // A real car can start in neutral without pressing the clutch. If the
    // driver has selected a gear, require the clutch and keep it held while cranking.
    engineStartRequiresClutch = gear !== 0;
    if (engineStartRequiresClutch && !clutchIsCommanded()) {
      driveMsg.textContent = `HOLD ${formatKeyboardCode(getBoundKeyCode("clutch"))} BEFORE STARTING IN GEAR`;
      driveMsg.className = "drive-msg show danger";
      triggerFeedback(0.22, [18]);
      engineStartRequiresClutch = false;
      return;
    }
    const restarting = engineStalled;
    engineStarting = true;
    engineStartTimer = restarting ? 1.75 : 2.35;
    engineStartTimer = Math.max(0.5, engineStartTimer);
    // The engine simulation must not be blocked while audio files are still
    // decoding. SND queues the starter sound and plays it when ready.
    if (typeof SND !== "undefined") SND.startEngine(restarting ? "restart" : "cold");
    triggerFeedback(0.18, [12, 22, 12]);
    renderControlUI();
  }
  const SND = (() => {
    const MIX = {
      master: 0.78,
      engine: 0.88,
      load: 0.14,
      overrun: 0.24,
      gearbox: 0.38,
      whine: 0.16,
      brakes: 0.3,
      tyres: 0.25,
      skid: 0.32,
      wind: 0.16,
      oneShot: 0.78
    };
    const RPM_LAYERS = [
      ["Engine_Idle_Loop", 1e3],
      ["Engine_Low_RPM_Loop", 2600],
      ["Engine_Mid_RPM_Loop", 4600],
      ["Engine_High_RPM_Loop", 6800],
      ["Engine_Redline_Maximum_RPM_Loop", 8800]
    ];
    const PACK_OF = (id) => id === "porsche992" ? "p" : "f";
    let ctx = null, bus = null, master = null, manifest = null;
    let enabled = true, unlocked = false, started = false, ready = false;
    let token = 0, carId = null;
    const decoded = {};
    let buffers = {}, loops = {}, lastPlay = {}, oneShotTrim = {};
    let procedural = null, lastSignals = {};
    let engineLevel = 0, startGate = Infinity, prevAlive = false, prevGear = 0, clutchDown = false;
    let prevTT = 0, prevLong = 0, prevKmh = 0, prevBrake = 0, prevLat = 0, popTimer = 0, sweepCool = 0, biteCool = 0;
    let pendingStartKind = null, audioFailed = false;
    const btn = () => document.getElementById("soundBtn");
    const sstep = (a, b, x) => {
      const t = clamp((x - a) / (b - a), 0, 1);
      return t * t * (3 - 2 * t);
    };
    const bell = (a, b, c, d, x) => Math.min(sstep(a, b, x), 1 - sstep(c, d, x));
    function refreshButton() {
      const b = btn();
      if (!b) return;
      b.textContent = !enabled ? "Sound: OFF" : unlocked ? "Sound: ON" : "Sound: tap to start";
      b.classList.toggle("active", enabled && unlocked);
    }
    function setupProceduralBed() {
      if (!ctx || procedural) return;
      const length = Math.max(1, Math.floor(ctx.sampleRate * 1.5));
      const noise = ctx.createBuffer(1, length, ctx.sampleRate);
      const data = noise.getChannelData(0);
      let seed = 0x6d2b79f5;
      for (let index = 0; index < data.length; index++) {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        data[index] = ((seed / 4294967296) * 2 - 1) * 0.45;
      }
      const source = ctx.createBufferSource();
      source.buffer = noise;
      source.loop = true;
      const windFilter = ctx.createBiquadFilter();
      windFilter.type = "lowpass";
      windFilter.frequency.value = 850;
      const windGain = ctx.createGain();
      windGain.gain.value = 0;
      source.connect(windFilter);
      windFilter.connect(windGain);
      windGain.connect(bus);
      const tyreFilter = ctx.createBiquadFilter();
      tyreFilter.type = "bandpass";
      tyreFilter.frequency.value = 1250;
      tyreFilter.Q.value = 0.7;
      const tyreGain = ctx.createGain();
      tyreGain.gain.value = 0;
      source.connect(tyreFilter);
      tyreFilter.connect(tyreGain);
      tyreGain.connect(bus);
      // Porsche has no high-speed tyre-roll recording. This restrained,
      // physics-speed-driven low-passed layer fills only that missing channel.
      const rollingFilter = ctx.createBiquadFilter();
      rollingFilter.type = "lowpass";
      rollingFilter.frequency.value = 390;
      const rollingGain = ctx.createGain();
      rollingGain.gain.value = 0;
      source.connect(rollingFilter);
      rollingFilter.connect(rollingGain);
      rollingGain.connect(bus);
      // A subtle procedural HY-KERS tone is available only when the Ferrari
      // physics model reports real motor torque/power. It is not a substituted
      // recording and remains silent on the naturally aspirated Porsche.
      const hybridOscillator = ctx.createOscillator();
      hybridOscillator.type = "sawtooth";
      hybridOscillator.frequency.value = 190;
      const hybridFilter = ctx.createBiquadFilter();
      hybridFilter.type = "lowpass";
      hybridFilter.frequency.value = 1150;
      const hybridGain = ctx.createGain();
      hybridGain.gain.value = 0;
      hybridOscillator.connect(hybridFilter);
      hybridFilter.connect(hybridGain);
      hybridGain.connect(bus);
      hybridOscillator.start(0);
      source.start(0);
      const absOscillator = ctx.createOscillator();
      absOscillator.type = "square";
      absOscillator.frequency.value = 72;
      const absGate = ctx.createGain();
      absGate.gain.value = 0;
      absOscillator.connect(absGate);
      absGate.connect(bus);
      absOscillator.start(0);
      procedural = { source, windFilter, windGain, tyreFilter, tyreGain, rollingFilter, rollingGain, hybridOscillator, hybridFilter, hybridGain, absOscillator, absGate };
    }
    function playImpactTransient(severity = 0.4) {
      if (!ctx || !bus || ctx.state !== "running" || !ready) return;
      const level = clamp(severity, 0.05, 1);
      const now = ctx.currentTime;
      const oscillator = ctx.createOscillator();
      const gain = ctx.createGain();
      const filter = ctx.createBiquadFilter();
      oscillator.type = "triangle";
      oscillator.frequency.setValueAtTime(95 + level * 38, now);
      oscillator.frequency.exponentialRampToValueAtTime(38, now + 0.13);
      filter.type = "lowpass";
      filter.frequency.value = 240 + level * 350;
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(0.12 * level, now + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.18 + level * 0.08);
      oscillator.connect(filter);
      filter.connect(gain);
      gain.connect(bus);
      oscillator.start(now);
      oscillator.stop(now + 0.28);
      oscillator.onended = () => { oscillator.disconnect(); filter.disconnect(); gain.disconnect(); };
    }
    function playAbsTick(level = 0.3) {
      if (!ctx || !bus || ctx.state !== "running" || !ready) return;
      const now = ctx.currentTime;
      const oscillator = ctx.createOscillator();
      const gain = ctx.createGain();
      oscillator.type = "square";
      oscillator.frequency.setValueAtTime(420, now);
      oscillator.frequency.exponentialRampToValueAtTime(220, now + 0.035);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(0.025 * clamp(level, 0.1, 1), now + 0.003);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.045);
      oscillator.connect(gain);
      gain.connect(bus);
      oscillator.start(now);
      oscillator.stop(now + 0.05);
      oscillator.onended = () => { oscillator.disconnect(); gain.disconnect(); };
    }
    function ensureContext() {
      if (ctx) return true;
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      try {
        ctx = new AC();
      } catch (error) {
        console.warn("AudioContext is unavailable:", error);
        return false;
      }
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -16;
      comp.knee.value = 18;
      comp.ratio.value = 4.5;
      comp.attack.value = 8e-3;
      comp.release.value = 0.24;
      master = ctx.createGain();
      master.gain.value = enabled ? MIX.master : 0;
      bus = ctx.createGain();
      bus.gain.value = 0.72;
      bus.connect(comp);
      comp.connect(master);
      master.connect(ctx.destination);
      setupProceduralBed();
      return true;
    }
    const decodeBuf = (ab) => new Promise(
      (res, rej) => {
        const p = ctx.decodeAudioData(ab, res, rej);
        if (p && p.catch) p.catch(rej);
      }
    );
    function measureRms(buffer) {
      let sum = 0, count = 0;
      for (let c = 0; c < buffer.numberOfChannels; c++) {
        const data = buffer.getChannelData(c);
        const stride = Math.max(1, Math.floor(data.length / 18e3));
        for (let i = 0; i < data.length; i += stride) {
          sum += data[i] * data[i];
          count++;
        }
      }
      return Math.sqrt(sum / Math.max(1, count));
    }
    async function setCar(id) {
      stopCar();
      carId = id;
      audioFailed = false;
      const my = ++token;
      try {
        if (!ensureContext()) {
          audioFailed = true;
          renderControlUI();
          return;
        }
        if (!manifest) {
          manifest = (await import("./audio-manifest.js")).default;
        }
        const own = PACK_OF(id);
        for (const cacheKey of Object.keys(decoded)) {
          if (!cacheKey.startsWith(own + ":")) delete decoded[cacheKey];
        }
        const keys = Object.keys(manifest[own] || {});
        const map = {}, isLoop = {};
        // Each vehicle loads only clips authored for its own sound pack. Missing
        // Porsche tyre/aero recordings remain absent and are covered by subtle
        // physics-driven procedural effects rather than incorrect Ferrari clips.
        await Promise.all(keys.map(async (key) => {
          const ck = own + ":" + key;
          if (decoded[ck]) return;
          const clipResponse = await fetch(manifest[own][key].src);
          if (!clipResponse.ok) throw new Error(`Could not load audio clip ${key}\n (${clipResponse.status}\n).`);
          decoded[ck] = await decodeBuf(await clipResponse.arrayBuffer());
        }));
        if (my !== token) return;
        for (const key of keys) {
          const ck = own + ":" + key;
          const buffer = decoded[ck];
          map[key] = buffer;
          isLoop[key] = !!manifest[own][key].l;
          const rms = measureRms(buffer);
          oneShotTrim[key] = clamp(0.22 / Math.max(rms, 0.02), 0.58, 1.65);
        }
        buffers = map;
        loops = {};
        for (const key of keys) {
          if (!isLoop[key]) continue;
          const src = ctx.createBufferSource();
          src.buffer = map[key];
          src.loop = true;
          const g = ctx.createGain();
          g.gain.value = 0;
          src.connect(g);
          g.connect(bus);
          src.start(0, Math.random() * map[key].duration);
          loops[key] = {
            src,
            g,
            cur: 0,
            tgt: 0
          };
        }
        prevGear = gear;
        prevAlive = engineRunning && !engineStalled;
        ready = true;
        if (pendingStartKind && ctx.state === "running") {
          const kind = pendingStartKind;
          pendingStartKind = null;
          beginStart(kind);
        }
        renderControlUI();
      } catch (err) {
        if (my !== token) return;
        audioFailed = true;
        console.warn("Car audio could not be prepared:", err);
        renderControlUI();
      }
    }
    function stopCar() {
      token++;
      ready = false;
      started = false;
      engineLevel = 0;
      startGate = Infinity;
      pendingStartKind = null;
      prevAlive = false;
      oneShotTrim = {};
      for (const k in loops) {
        try {
          loops[k].src.stop();
          loops[k].src.disconnect();
          loops[k].g.disconnect();
        } catch (e) {
        }
      }
      loops = {};
      buffers = {};
      lastPlay = {};
      lastSignals = {};
      if (procedural && ctx) {
        procedural.windGain.gain.setTargetAtTime(0, ctx.currentTime, 0.04);
        procedural.tyreGain.gain.setTargetAtTime(0, ctx.currentTime, 0.04);
        procedural.rollingGain.gain.setTargetAtTime(0, ctx.currentTime, 0.04);
        procedural.hybridGain.gain.setTargetAtTime(0, ctx.currentTime, 0.04);
        procedural.absGate.gain.setTargetAtTime(0, ctx.currentTime, 0.02);
      }
    }
    function play(key, vol = 1, rate2 = 1, delay = 0, cooldown = 0) {
      const buf = buffers[key];
      if (!ready || !buf) return;
      const now = ctx.currentTime;
      if (cooldown && lastPlay[key] && now - lastPlay[key] < cooldown) return;
      lastPlay[key] = now;
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.playbackRate.value = rate2;
      const trim = oneShotTrim[key] || 1;
      const g = ctx.createGain();
      g.gain.value = clamp(vol * MIX.oneShot * trim, 0, 0.95);
      src.connect(g);
      g.connect(bus);
      src.start(now + delay);
      src.onended = () => {
        try {
          src.disconnect();
          g.disconnect();
        } catch (e) {
        }
      };
    }
    function beginStart(kind) {
      if (!ctx || ctx.state !== "running" || !ready) return;
      const now = ctx.currentTime;
      started = true;
      play("Engine_Ignition_Electrical_Wakeup_Click", 0.68);
      if (kind === "cold") {
        play("Engine_Cold_Start", 0.62, 1, 0.12);
        startGate = now + 2.25;
      } else {
        play("Engine_Starter_Motor_Cranking", 0.62, 1, 0.08);
        play("Engine_Start_Catch", 0.68, 1, 1.02);
        startGate = now + 1.68;
      }
    }
    function cancelStart() {
      pendingStartKind = null;
      if (started) play("Engine_Shutdown", 0.32);
      started = false;
      engineLevel = 0;
      startGate = Infinity;
    }
    function startEngine(kind = "cold") {
      if (!ensureContext()) {
        audioFailed = true;
        return false;
      }
      pendingStartKind = kind;
      if (ctx.state !== "running") {
        ctx.resume().then(
          () => {
            unlocked = true;
            if (ready && pendingStartKind) {
              const pending = pendingStartKind;
              pendingStartKind = null;
              beginStart(pending);
            }
            refreshButton();
          }
        ).catch(
          () => {
            audioFailed = true;
            renderControlUI();
          }
        );
      } else {
        unlocked = true;
        if (ready) {
          pendingStartKind = null;
          beginStart(kind);
        }
        refreshButton();
      }
      return true;
    }
    function unlock() {
      if (!ensureContext()) {
        audioFailed = true;
        renderControlUI();
        return;
      }
      if (ctx.state !== "running") ctx.resume().then(
        () => {
          unlocked = true;
          if (pendingStartKind && ready) {
            const pending = pendingStartKind;
            pendingStartKind = null;
            beginStart(pending);
          }
          refreshButton();
        }
      ).catch(
        () => {
        }
      );
      else {
        unlocked = true;
        if (pendingStartKind && ready) {
          const pending = pendingStartKind;
          pendingStartKind = null;
          beginStart(pending);
        }
        refreshButton();
      }
    }
    const unlockEvents = ["pointerdown", "keydown", "touchend"];
    const unlockHandler = (event) => {
      if (event && event.target && event.target.closest && event.target.closest("#soundBtn")) return;
      unlock();
      if (ctx && ctx.state === "running") unlockEvents.forEach((ev) => window.removeEventListener(ev, unlockHandler, true));
    };
    unlockEvents.forEach((ev) => window.addEventListener(ev, unlockHandler, true));
    function setEnabled(v) {
      enabled = v;
      if (master) master.gain.value = enabled ? MIX.master : 0;
      refreshButton();
      if (enabled) unlock();
    }
    document.addEventListener(
      "visibilitychange",
      () => {
        if (!ctx) return;
        if (document.hidden) ctx.suspend();
        else if (unlocked) ctx.resume();
      }
    );
    window.addEventListener(
      "keydown",
      (e) => {
        if (e.code === getBoundKeyCode("toggleSound") && !e.repeat && !e.defaultPrevented && !document.getElementById("toolsPanel")?.classList.contains("is-open")) setEnabled(!enabled);
      }
    );
    document.addEventListener("DOMContentLoaded", refreshButton);
    refreshButton();
    function layer(key, target) {
      const l = loops[key];
      if (l) l.tgt = target;
    }
    function rate(key, r) {
      const l = loops[key];
      if (l) l.src.playbackRate.value = r;
    }
    function update(dt, physicsState = null, livePowertrain = null, vehicleConfig = null, thermalState = null) {
      if (!ready || !ctx || ctx.state !== "running") return;
      const now = ctx.currentTime;
      const alive = engineRunning && !engineStalled;
      const signals = derivePhysicsAudioSignals({
        physicsState, powertrainState: livePowertrain, vehicleConfig,
        throttlePct: throttle, brakePct: brake, clutchPct: clutchPos,
        speedMps: vehicleSpeed, engineRunning, engineStalled, engineTemperature: thermalState
      });
      const transitions = getPhysicsAudioTransitionSignals(lastSignals, signals);
      if (transitions.absStarted) playAbsTick(Math.max(0.2, signals.absLevel));
      if (transitions.strongSuspensionCompression) {
        play("Suspension_Compression", 0.28, 1, 0, 0.8);
      }
      if (transitions.strongSuspensionRebound) {
        play("Suspension_Rebound", 0.22, 1, 0, 0.8);
      }
      if (transitions.kerbStarted) play("Suspension_Compression", 0.19, 0.94, 0, 0.32);
      lastSignals = {
        wheelLocked: signals.lockedWheelCount > 0,
        wheelSpinning: signals.wheelSpinCount > 0,
        kerbWheelCount: signals.kerbWheelCount,
        absActive: signals.absActive,
        suspensionCompressionRateMps: signals.suspensionCompressionRateMps,
        suspensionReboundRateMps: signals.suspensionReboundRateMps
      };
      const thr = throttle / 100, brk = brake / 100, ped = clutchPos / 100;
      const eng = clamp((0.8 - ped) / 0.6, 0, 1);
      const dir = gear > 0 ? 1 : gear < 0 ? -1 : 0;
      const kmh = Math.abs(vehicleSpeed) * 3.6, along = vehicleSpeed * dir;
      const coupled = alive && dir !== 0 && eng > 0.05;
      const lat = Math.abs(latAccelSmooth), long = longAccelSmooth;
      const quiet = autoGear ? 0.55 : 1;
      sweepCool -= dt;
      biteCool -= dt;
      if (started && prevAlive && !alive) {
        play("Engine_Shutdown", 0.58);
        startGate = Infinity;
        started = false;
      }
      prevAlive = alive;
      const eTarget = started && alive && now >= startGate ? 1 : 0;
      engineLevel = smooth(engineLevel, eTarget, eTarget ? 3 : 25, dt);
      const E = engineLevel * MIX.engine;
      if (gear !== prevGear) {
        const from = prevGear, to = gear;
        play("Gearbox_Gear_Lever_Shifter_Movement", 0.38 * quiet);
        triggerFeedback(0.18, [9]);
        if (to === 0) play("Gearbox_Neutral_Engagement", 0.42 * quiet, 1, 0.07);
        else if (to < 0) play("Gearbox_Reverse_Engagement", 0.48 * quiet, 1, 0.07);
        else play("Gearbox_" + ["", "1st", "2nd", "3rd", "4th", "5th", "6th"][to] + "_Gear_Engagement", 0.48 * quiet, 1, 0.07);
        if (from > 0 && to > 0) {
          if (to > from) play("Gearbox_Upshift", MIX.gearbox * quiet, 1, 0.05);
          else {
            play("Gearbox_Downshift", MIX.gearbox * quiet, 1, 0.05);
            if (autoGear || thr > 0.2 || throttleTarget > 20) play("Gearbox_Downshift_Rev_Match_Throttle_Blip", 0.34 * quiet, 1, 0.02);
          }
        }
        prevGear = gear;
      }
      if (!clutchDown && clutchPos > 50) {
        clutchDown = true;
        play("Clutch_Pedal_Press", 0.32 * quiet);
        triggerFeedback(0.12, [9]);
      } else if (clutchDown && clutchPos < 25) {
        clutchDown = false;
        play("Clutch_Pedal_Release", 0.3 * quiet);
      }
      if (clutchDown === false && !autoGear && gear !== 0 && alive && biteCool <= 0 && ped < 0.6 && ped > 0.45 && kmh < 40 && throttleTarget > 5) {
        play("Clutch_Bite_Point_Engagement", 0.38);
        triggerFeedback(0.25, [14, 10, 14]);
        biteCool = 1.2;
      }
      const TT = throttleTarget;
      if (!coupled && alive && started) {
        if (TT >= 80 && prevTT < 30 && sweepCool <= 0) {
          play("Engine_Rev_Up_Sweep", 0.35);
          sweepCool = 1.5;
        }
        if (TT < 20 && prevTT >= 60 && engineRPM > 4500 && sweepCool <= 0) {
          play("Engine_Rev_Down_Sweep", 0.35);
          sweepCool = 1.5;
        }
      }
      if (coupled && TT < 20 && prevTT >= 60 && engineRPM > 4500) {
        play("Engine_Throttle_Lift_Overrun", 0.28, 1, 0, 0.7);
        if (engineRPM > 6e3) play("Exhaust_Crackles_On_Overrun", 0.2, 1, 0.05, 2.2);
      }
      prevTT = TT;
      const overrun = coupled && thr < 0.1 && along > 2 && eng > 0.5 && signals.engineBraking > 0.02;
      if (overrun && engineRPM > 5e3) {
        popTimer -= dt;
        if (popTimer <= 0) {
          play("Exhaust_Pops", 0.16 + Math.random() * 0.08, 0.9 + Math.random() * 0.2);
          popTimer = 0.55 + Math.random() * 1;
        }
      }
      const r = engineRPM, wts = [0, 0, 0, 0, 0];
      if (r <= RPM_LAYERS[0][1]) wts[0] = 1;
      else if (r >= RPM_LAYERS[4][1]) wts[4] = 1;
      else for (let i = 0; i < 4; i++) {
        if (r < RPM_LAYERS[i + 1][1]) {
          const t = (r - RPM_LAYERS[i][1]) / (RPM_LAYERS[i + 1][1] - RPM_LAYERS[i][1]);
          wts[i] = 1 - t;
          wts[i + 1] = t;
          break;
        }
      }
      const loadFactor = clamp(signals.engineLoad, 0, 1);
      const vol = (overrun ? 0.15 : 0.19) + 0.38 * Math.pow(clamp(thr, 0, 1), 1.35) + 0.14 * loadFactor;
      RPM_LAYERS.forEach(
        ([key, c], i) => {
          layer(key, wts[i] * vol * E);
          rate(key, i === 0 ? clamp(r / 1e3, 0.75, 1.25) : clamp(r / c, 0.8, 1.3));
        }
      );
      const rpmN = clamp(r / 9e3, 0, 1);
      layer("Exhaust_Under_Load", Math.max(thr * 0.45, loadFactor) * sstep(2e3, 6e3, r) * MIX.load * E);
      rate("Exhaust_Under_Load", clamp(0.7 + rpmN * 0.6, 0.7, 1.3));
      layer("Engine_Full_Throttle_Acceleration", coupled ? sstep(0.76, 0.98, thr) * MIX.load * 0.55 * E : 0);
      layer("Engine_Partial_Throttle_Acceleration", coupled ? bell(0.16, 0.38, 0.68, 0.9, thr) * MIX.load * 0.55 * E : 0);
      rate("Engine_Full_Throttle_Acceleration", clamp(r / 5500, 0.8, 1.3));
      rate("Engine_Partial_Throttle_Acceleration", clamp(r / 5e3, 0.8, 1.3));
      layer("Engine_Steady_Speed_Cruising_Loop", coupled && thr > 0.06 && thr < 0.4 && kmh > 30 ? 0.14 * E : 0);
      rate("Engine_Steady_Speed_Cruising_Loop", clamp(r / 4e3, 0.8, 1.3));
      layer("Engine_Braking", overrun ? (0.18 + 0.55 * rpmN * signals.engineBraking) * MIX.overrun * E : 0);
      rate("Engine_Braking", clamp(r / 5e3, 0.8, 1.3));
      layer("Engine_Stationary_Revving_Neutral", !coupled && alive && thr > 0.1 ? Math.pow(thr, 1.2) * 0.18 * E : 0);
      rate("Engine_Stationary_Revving_Neutral", clamp(r / 5e3, 0.7, 1.4));
      layer("Engine_Rev_Limiter_Ignition_Cut", alive && r > 8700 && thr > 0.4 ? 0.55 * E : 0);
      layer("Exhaust_Idle_Burble", alive && r < 1800 && thr < 0.1 ? 0.09 * E : 0);
      layer("Gearbox_Transmission_Whine", dir !== 0 && kmh > 5 ? sstep(5, 120, kmh) * MIX.whine * (0.4 + 0.6 * eng) : 0);
      rate("Gearbox_Transmission_Whine", clamp(0.5 + kmh / 150, 0.5, 1.7));
      const sf = sstep(2, 25, kmh);
      const brakeWork = clamp(Math.sqrt(signals.brakeThermalPowerW / 85000), 0, 1);
      const effectiveBrake = Math.max(brk, brakeWork * 0.75);
      layer("Brakes_Normal_Brake_Application_Friction", sf * clamp(effectiveBrake / 0.5, 0, 1) * (1 - clamp((effectiveBrake - 0.5) / 0.35, 0, 1)) * MIX.brakes);
      layer("Brakes_Hard_Braking", sf * bell(0.45, 0.65, 0.85, 0.97, effectiveBrake) * MIX.brakes * 1.05);
      layer("Brakes_Emergency_Maximum_Braking", sstep(0.85, 0.99, effectiveBrake) * sstep(30, 60, kmh) * MIX.brakes * 1.1);
      layer("Brakes_Brake_Pad_Disc_Squeal", brakeWork > 0.15 && signals.maxWheelBrakeTempC > 120 ? brakeWork * sstep(120, 450, signals.maxWheelBrakeTempC) * 0.24 : 0);
      const brakeRate = clamp(0.9 + kmh / 250, 0.9, 1.25);
      rate("Brakes_Normal_Brake_Application_Friction", brakeRate);
      rate("Brakes_Hard_Braking", brakeRate);
      if (prevBrake > 0.45 && brk < 0.12 && kmh > 5) play("Brakes_Brake_Release", 0.32, 1, 0, 0.5);
      prevBrake = brk;
      layer("Tyres_Rolling_Low_Speed", bell(1, 8, 25, 70, kmh) * MIX.tyres);
      layer("Tyres_Rolling_Medium_Speed", bell(25, 60, 100, 150, kmh) * MIX.tyres);
      layer("Tyres_Rolling_High_Speed", sstep(100, 170, kmh) * MIX.tyres);
      const rollRate = clamp(0.8 + kmh / 220, 0.8, 1.3);
      ["Tyres_Rolling_Low_Speed", "Tyres_Rolling_Medium_Speed", "Tyres_Rolling_High_Speed"].forEach((k) => rate(k, rollRate));
      layer("Tyres_Friction_On_Asphalt", sstep(10, 100, kmh) * clamp(signals.maxFrictionUsage, 0, 1) * 0.13);
      layer("Tyres_Cornering_Tyre_Scrub", signals.tyreScrub * sf * MIX.skid * 0.68);
      layer("Tyres_Light_Tyre_Squeal", signals.tyreSqueal * sf * MIX.skid * 0.52);
      layer("Tyres_Heavy_Tyre_Squeal", clamp((signals.tyreSqueal - 0.58) / 0.42, 0, 1) * sf * MIX.skid * 0.48);
      layer("Tyres_Skid_Slide", clamp((signals.maxFrictionUsage - 0.85) / 0.5, 0, 1) * signals.tyreScrub * sf * MIX.skid * 0.45);
      layer("Tyres_Lockup", signals.wheelLock * sstep(20, 50, kmh) * 0.22);
      layer("Tyres_Wheelspin", signals.wheelSpin * (coupled ? 1 : 0) * 0.24);
      layer("Aero_Low_Speed_Airflow", bell(5, 25, 50, 100, kmh) * MIX.wind * 0.65);
      layer("Aero_Medium_Speed_Airflow", bell(50, 90, 130, 190, kmh) * MIX.wind * clamp(signals.aeroNoise, 0, 1));
      layer("Aero_High_Speed_Airflow", sstep(130, 230, kmh) * MIX.wind * clamp(signals.aeroNoise, 0, 1));
      if (procedural) {
        const porscheMissingTyres = carId === "porsche992";
        const porscheMissingAero = carId === "porsche992";
        procedural.windGain.gain.setTargetAtTime(porscheMissingAero ? signals.aeroNoise * 0.055 : 0, now, 0.12);
        const porscheTyreActivity = Math.max(signals.tyreSqueal, signals.wheelSpin * 0.76, signals.wheelLock * 0.68);
        procedural.tyreGain.gain.setTargetAtTime(porscheMissingTyres ? porscheTyreActivity * sf * 0.065 : 0, now, 0.06);
        procedural.rollingGain.gain.setTargetAtTime(porscheMissingTyres ? sstep(70, 180, kmh) * 0.022 : 0, now, 0.18);
        procedural.hybridOscillator.frequency.setTargetAtTime(155 + clamp(signals.motorSpeedRPM / 8500, 0, 1) * 760, now, 0.045);
        procedural.hybridGain.gain.setTargetAtTime(carId === "laferrari"
          ? clamp(signals.hybridMotorActivity * 0.028 + signals.hybridRegenActivity * 0.009, 0, 0.035)
          : 0, now, 0.08);
        procedural.absGate.gain.setTargetAtTime(signals.absActive ? 0.008 + signals.absLevel * 0.014 : 0, now, 0.02);
      }
      prevLat = lat;
      prevLong = long;
      prevKmh = kmh;
      for (const k in loops) {
        const l = loops[k];
        l.cur = smooth(l.cur, l.tgt, 16, dt);
        l.g.gain.value = l.cur < 5e-4 ? 0 : l.cur;
        l.tgt = 0;
      }
    }
    return {
      setCar,
      stopCar,
      update,
      impact: playImpactTransient,
      startEngine,
      cancelStart,
      canStart: () => ready || audioFailed || !window.AudioContext && !window.webkitAudioContext,
      toggle: () => {
        if (!unlocked) {
          unlock();
          return;
        }
        setEnabled(!enabled);
      },
      unlock
    };
  })();
  let lastMultiplayerRosterMarkup = null;
  function renderMultiplayerRoster() {
    if (!mpRoster || !mpClient) return;
    const profiles = mpClient.getProfiles();
    const rows = [];
    if (mpClient.userId) {
      const selfProfile = profiles[mpClient.userId] || {
        name: document.getElementById("mpPlayerName")?.value || "You",
        modelId: activeModelId
      };
      const selfRole = mpClient.isHost ? "HOST · YOU" : "YOU";
      const selfColor = /^#[0-9a-f]{6}$/i.test(selfProfile.color || "") ? selfProfile.color : "#ff4d5e";
      rows.push(`<div class="mp-roster-item"><span class="mp-roster-driver"><i class="mp-driver-swatch" style="--driver-color:${selfColor}"></i><span><strong>${escapeMpText(selfProfile.name || "You")}</strong><br><small>${selfRole} · ${selfProfile.modelId === "porsche992" ? "Porsche 992 GT3 R" : "LaFerrari"}</small></span></span><small>${mpClient.gameStarted ? (selfProfile.ready === true ? "READY" : "NOT READY") : "CONNECTED"}</small></div>`);
    }
    for (const [userId, profile] of Object.entries(profiles)) {
      if (userId === mpClient.userId) continue;
      const isHostProfile = userId === mpClient.hostUserId;
      const driverColor = /^#[0-9a-f]{6}$/i.test(profile.color || "") ? profile.color : "#32d5ff";
      rows.push(`<div class="mp-roster-item"><span class="mp-roster-driver"><i class="mp-driver-swatch" style="--driver-color:${driverColor}"></i><span><strong>${escapeMpText(profile.name || "Driver")}</strong><br><small>${isHostProfile ? "HOST" : "DRIVER"} · ${profile.modelId === "porsche992" ? "Porsche 992 GT3 R" : "LaFerrari"}</small></span></span><small>${mpClient.gameStarted ? (profile.ready === true ? "READY" : "NOT READY") : "CONNECTED"}</small></div>`);
    }
    const markup = rows.length ? rows.join("") : '<div class="mp-roster-empty">No other drivers connected.</div>';
    if (markup !== lastMultiplayerRosterMarkup) {
      mpRoster.innerHTML = markup;
      lastMultiplayerRosterMarkup = markup;
    }
  }
  function escapeMpText(value) {
    return String(value ?? "").replace(/[&<>"']/g, (ch) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    })[ch]);
  }
  function renderMultiplayerStats(stats = null) {
    const s = stats || mpClient?.getStats?.() || {
      peerCount: 0,
      playerCount: 1,
      readyCount: 0,
      averagePing: null,
      latencies: {}
    };
    const playerCount = Number(s.playerCount ?? (s.peerCount + 1));
    const readyCount = Number(s.readyCount ?? 0);
    const directLinks = Object.values(s.latencies || {}).filter((item) => item.direct).length;
    const ping = s.averagePing === null ? "measuring connection…" : `${s.averagePing} ms average ping`;
    if (mpStats) {
      mpStats.textContent = `${s.peerCount} other driver${s.peerCount === 1 ? "" : "s"} connected · ${ping}${s.peerCount ? ` · ${directLinks} direct link${directLinks === 1 ? "" : "s"}` : ""}`;
    }
    if (mpPlayerCount) mpPlayerCount.textContent = `${playerCount} / 4`;
    const gameStarted = Boolean(mpClient?.gameStarted);
    const isRoomHost = Boolean(mpClient?.isHost);
    const canHostStart = Boolean(mpClient?.canStartGame?.());
    if (mpStartGameButton) {
      mpStartGameButton.hidden = !mpClient?.room || !isRoomHost || gameStarted;
      mpStartGameButton.disabled = !canHostStart;
      mpStartGameButton.textContent = canHostStart ? "START GAME" : "WAITING FOR DRIVERS";
    }
    if (mpReadyButton) {
      const localReady = Boolean(mpClient?.localReady);
      const hostUnavailableBeforeRace = Boolean(mpClient?.hostDisconnected && !mpClient?.sessionStarted);
      mpReadyButton.hidden = !gameStarted || hostUnavailableBeforeRace;
      mpReadyButton.disabled = !gameStarted || !mpClient?.room || Boolean(mpClient?.sessionStarted) || !engineRunning || engineStarting || engineStalled;
      mpReadyButton.textContent = mpClient?.sessionStarted ? "RACE STARTING" : localReady ? "READY ✓ · CANCEL" : "READY";
      mpReadyButton.classList.toggle("is-ready", localReady);
      mpReadyButton.setAttribute("aria-pressed", String(localReady));
    }
    if (mpLobbyReady) {
      if (!mpClient?.room) mpLobbyReady.textContent = "Connecting to the room…";
      else if (mpClient?.hostDisconnected && !mpClient?.sessionStarted) mpLobbyReady.textContent = "HOST DISCONNECTED · This race cannot start. Leave the room and create or join another room.";
      else if (!gameStarted && isRoomHost && playerCount < 2) mpLobbyReady.textContent = `Room is open. Share the code and wait for drivers to join (${playerCount}/4 connected).`;
      else if (!gameStarted && isRoomHost && !canHostStart) mpLobbyReady.textContent = `${playerCount} drivers connected. Waiting for everyone to finish loading and receive a starting position.`;
      else if (!gameStarted && isRoomHost) mpLobbyReady.textContent = `${playerCount} drivers are ready in the lobby. Start the game when everyone is connected.`;
      else if (!gameStarted) mpLobbyReady.textContent = "You are connected. Wait for the host to press Start Game.";
      else if (mpClient?.sessionStarted) mpLobbyReady.textContent = "All drivers are ready. The red → yellow → green start sequence is running.";
      else if (playerCount < 2) mpLobbyReady.textContent = `Ready ${readyCount}/${playerCount}. Waiting for at least one more driver. A race needs 2–4 players.`;
      else if (mpClient?.localReady) mpLobbyReady.textContent = `${readyCount} of ${playerCount} drivers ready. Your car stays locked until green.`;
      else mpLobbyReady.textContent = `Ready ${readyCount}/${playerCount}. Start your engine before pressing Ready. Cars cannot move until the green light.`;
    }
    if (multiplayerToggle) multiplayerToggle.textContent = s.peerCount ? `Online ${playerCount}` : "Multiplayer";
    const copyButton = document.getElementById("mpCopyInvite");
    if (copyButton) copyButton.disabled = !mpClient?.room;
    const leaveButton = document.getElementById("mpLeaveRoom");
    if (leaveButton) leaveButton.disabled = !mpClient?.room;
    const createButton = document.getElementById("mpCreateRoom");
    if (createButton) createButton.disabled = Boolean(mpClient?.room);
    const joinButton = document.getElementById("mpJoinRoom");
    if (joinButton) joinButton.disabled = Boolean(mpClient?.room);
  }
  function renderMultiplayerStatus(message) {
    if (mpStatus) mpStatus.textContent = message;
  }
  function setMultiplayerView(view) {
    const views = {
      options: mpOptionsView,
      create: mpCreateView,
      join: mpJoinView,
      lobby: mpRoomLobbyView
    };
    for (const [key, element] of Object.entries(views)) {
      if (element) element.hidden = key !== view;
    }
    // Keep the Join screen focused on its single required input. Advanced
    // network settings remain available from the first two screens and retain
    // their values when the user moves into the room-code form.
    if (mpAdvancedSettings) mpAdvancedSettings.hidden = view === "join" || view === "lobby";
  }
  function openMultiplayerPanel(open) {
    if (!multiplayerPanel) return;
    const shouldOpen = open === void 0 ? multiplayerPanel.hidden : Boolean(open);
    if (shouldOpen && currentExperience !== "multiplayer") return;
    multiplayerPanel.hidden = !shouldOpen;
    multiplayerToggle?.setAttribute("aria-expanded", String(shouldOpen));
  }
  function syncAutoGearButton() {
    const button = document.getElementById("autoGear");
    if (button) {
      button.classList.toggle("active", autoGear);
      button.textContent = autoGear ? "Auto gears: ON" : "Auto gears: OFF";
    }
    const range = document.getElementById("rangeBtn");
    if (range) range.style.display = autoGear ? "" : "none";
    const hudRange = document.getElementById("autoRangeSelector");
    if (hudRange) hudRange.hidden = !autoGear;
  }
  function applyRenderProfile(driveMode) {
    if (!renderer) return;
    const devicePixelRatio = Math.max(1, window.devicePixelRatio || 1);
    const coarsePointer = Boolean(window.matchMedia?.("(pointer: coarse)")?.matches);
    const mobileLike = coarsePointer || /Android|iPhone|iPad|iPod/i.test(navigator.userAgent || "");
    // Sharp by default, adaptive under load: the drawing buffer starts at a high ratio and
    // updateAdaptiveRenderScale() lowers it only when frames actually get slow.
    const cap = driveMode ? mobileLike ? 1.75 : 2 : mobileLike ? 1.5 : 1.75;
    renderPixelRatioCap = Math.min(devicePixelRatio, cap);
    renderPixelRatioFloor = Math.min(renderPixelRatioCap, mobileLike ? 1 : 1.15);
    const pixelRatio = renderPixelRatioCap;
    if (Math.abs(renderer.getPixelRatio() - pixelRatio) > 0.01) renderer.setPixelRatio(pixelRatio);
    if (camera) {
      camera.far = driveMode ? DRIVE_CAMERA_FAR_M : 2500;
      // A larger near plane multiplies depth-buffer precision ~3x for the whole road, which
      // stops distant surfaces/barricade feet from shimmering (z-fighting). The cockpit camera
      // sets its own tiny near plane and is restored here only when it is not active.
      if (!(cockpit && cockpit.active)) camera.near = driveMode ? DRIVE_CAMERA_NEAR_M : 0.1;
      camera.updateProjectionMatrix();
    }
    // Use the open-air sky and a light atmospheric fade only while driving.
    // The menu keeps its original dark studio backdrop and no fog.
    if (scene) {
      if (driveMode) {
        scene.background = racingSkyTexture || new THREE.Color(0x9cbfce);
        scene.fog = new THREE.Fog(0xcbd9d5, DRIVE_FOG_NEAR_M, DRIVE_FOG_FAR_M);
      } else {
        scene.background = new THREE.Color(0x111820);
        scene.fog = null;
      }
    }
    frameTimeEmaMs = 16.7;
    lastPerformanceScaleAt = 0;
  }
  let lastResolutionDropAt = 0;
  function updateAdaptiveRenderScale(time, frameDeltaMs) {
    if (!renderer || currentExperience === "menu" || trackComponentsViewerActive) return;
    const sample = Math.min(60, Math.max(4, frameDeltaMs));
    frameTimeEmaMs += (sample - frameTimeEmaMs) * 0.08;
    if (time - lastPerformanceScaleAt < 1200) return;
    lastPerformanceScaleAt = time;
    const current = renderer.getPixelRatio();
    let next = current;
    if (frameTimeEmaMs > 19.5 && current > renderPixelRatioFloor + 0.015) {
      // Slow frames: drop resolution quickly.
      next = Math.max(renderPixelRatioFloor, current - 0.12);
      lastResolutionDropAt = time;
    } else if (
      // A 60 Hz display is vsync-limited to ~16.7 ms, so "fast" must include that value.
      // Recovery waits 10 s after the last drop so resolution does not ping-pong.
      frameTimeEmaMs < 17.6 &&
      time - lastResolutionDropAt > 10000 &&
      current < renderPixelRatioCap - 0.015
    ) {
      next = Math.min(renderPixelRatioCap, current + 0.05);
    }
    if (Math.abs(next - current) >= 0.04) {
      renderer.setPixelRatio(next);
      // The CSS size is unchanged; only the drawing-buffer resolution is scaled.
      renderer.setSize(Math.max(1, stage.clientWidth), Math.max(1, stage.clientHeight), false);
    }
  }
  function setWorldLoading(progress, title, subtitle) {
    loading.classList.remove("done", "failed");
    progressBar.style.width = `${Math.max(0, Math.min(100, progress))}%`;
    loadTitle.textContent = title;
    loadSub.textContent = subtitle;
  }
  function setMultiplayerWorldProgress(progress, title, subtitle) {
    if (!mpWorldProgress) return;
    const value = Math.max(0, Math.min(100, Number(progress) || 0));
    mpWorldProgress.hidden = false;
    if (mpWorldProgressTitle) mpWorldProgressTitle.textContent = title;
    if (mpWorldProgressValue) mpWorldProgressValue.textContent = `${Math.round(value)}%`;
    if (mpWorldProgressBar) mpWorldProgressBar.style.width = `${value}%`;
    if (mpWorldProgressText) mpWorldProgressText.textContent = subtitle;
  }
  function hideMultiplayerWorldProgress() {
    if (mpWorldProgress) mpWorldProgress.hidden = true;
  }
  function setMultiplayerWorldRole(role) {
    if (!mpWorldSetup) return;
    const isJoining = role === "join";
    mpWorldSetup.hidden = isJoining;
    if (mpRandomTrackLength) mpRandomTrackLength.disabled = false;
  }
  function createMultiplayerWorldSeed() {
    const value = new Uint32Array(1);
    crypto.getRandomValues(value);
    return value[0] || 1;
  }
  async function prepareMultiplayerWorld(rawConfig) {
    const mapChoice = rawConfig?.mapChoice === "random" ? "random" : null;
    const lengthKm = Number(rawConfig?.lengthKm);
    const seed = Number(rawConfig?.seed);
    if (mapChoice !== "random" || !Number.isInteger(lengthKm) || lengthKm < 1 || lengthKm > 20 || !Number.isInteger(seed) || seed < 1 || seed > 4294967295) {
      throw new Error("The multiplayer host supplied invalid generated-track settings. Ask the host to recreate the room.");
    }
    releaseDriveInputs();
    throttle = throttleTarget = 0;
    brake = brakeTarget = 0;
    vehicleSpeed = 0;
    setMultiplayerWorldProgress(3, "Preparing shared multiplayer circuit…", "Synchronizing the host-selected generated track.");
    await carAudioLoadPromise;
    if (currentExperience !== "multiplayer") throw new Error("Multiplayer world preparation was cancelled.");

    setMultiplayerWorldProgress(12, "Preparing generated circuit…", `All players are building the same ${lengthKm} km layout from seed ${seed}.`);
    const generatedMap = await createRandomCircuitMap(scene, THREE, lengthKm, {
      seed,
      onProgress: ({ phase, completed, total, message }) => {
        if (phase === "assets") {
          setMultiplayerWorldProgress(18, "Loading modular track assets…", message);
        } else if (phase === "building") {
          const ratio = total ? completed / total : 1;
          setMultiplayerWorldProgress(22 + ratio * 68, `Building shared ${lengthKm} km circuit…`, message);
        } else if (phase === "ready") {
          setMultiplayerWorldProgress(94, "Registering collision and map alignment…", message);
        }
      }
    });
    if (currentExperience !== "multiplayer") {
      generatedMap.dispose();
      throw new Error("Multiplayer world preparation was cancelled.");
    }
    if (rawConfig.layoutHash && generatedMap.layoutHash !== rawConfig.layoutHash) {
      generatedMap.dispose();
      throw new Error("This device generated a different circuit layout. Update all players to the same game build before joining.");
    }
    setActiveGeneratedCircuitMap(generatedMap);

    setMultiplayerWorldProgress(98, "Placing your car…", "Preparing the shared start/finish and local spawn position.");
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    setMultiplayerWorldProgress(100, "Multiplayer circuit ready", `${lengthKm} km circuit is ready. Every player has identical track geometry and collision data.`);
    await new Promise((resolve) => requestAnimationFrame(resolve));
    hideMultiplayerWorldProgress();
    return Object.freeze({ protocol: 4, mapChoice: "random", lengthKm, seed, layoutHash: generatedMap.layoutHash });
  }
  function showOpenWorldPicker() {
    if (currentExperience !== "menu") return;
    if (modeGrid) modeGrid.hidden = true;
    if (worldPicker) worldPicker.hidden = false;
    if (worldPickerError) {
      worldPickerError.hidden = true;
      worldPickerError.textContent = "";
    }
  }
  function hideOpenWorldPicker() {
    if (worldPicker) worldPicker.hidden = true;
    if (modeGrid) modeGrid.hidden = false;
  }
  function setActiveGeneratedCircuitMap(generatedMap) {
    removeSoloAiOpponents();
    invalidateSurfaceIndex();
    if (!generatedMap?.root || generatedMap.generated !== true) {
      throw new Error("The generated circuit could not be activated.");
    }
    if (randomCircuitMap && randomCircuitMap !== generatedMap) {
      randomCircuitMap.dispose();
    }
    randomCircuitMap = generatedMap;
    circuitMap = generatedMap;
    raceTrackGeometry = normaliseTrackGeometry({
      name: generatedMap.name,
      roadAlignment: generatedMap.roadAlignment,
      centerline: generatedMap.centerline,
      roadWidth: generatedMap.roadWidth,
      spawn: generatedMap.spawn,
      corners: generatedMap.corners,
      start: generatedMap.start,
      startFinishS: generatedMap.startLineDistance,
      closed: true
    });
    soloRaceGeometry = raceTrackGeometry;
    configureSoloPitLane();
    raceProgressTracker = null;
    raceProgressDistance = 0;
    publishActiveRoadAlignment(generatedMap);
  }

  function formatRaceTime(milliseconds) {
    if (!Number.isFinite(Number(milliseconds)) || milliseconds < 0) return "—";
    const total = Math.floor(Number(milliseconds));
    const minutes = Math.floor(total / 60000);
    const seconds = Math.floor((total % 60000) / 1000);
    const millis = total % 1000;
    return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}.${String(millis).padStart(3, "0")}`;
  }

  function readSoloStorage(key) {
    try {
      const value = localStorage.getItem(key);
      return value ? JSON.parse(value) : null;
    } catch (error) {
      console.warn("Could not read a saved single-player race record:", error);
      return null;
    }
  }

  function writeSoloStorage(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch (error) {
      console.warn("Could not save a single-player race record:", error);
      if (soloRaceStatus) soloRaceStatus.textContent = "LOCAL RECORD STORAGE FULL";
      return false;
    }
  }

  function removeSoloGhostVehicle() {
    if (soloRaceGhostVehicle?.parent) soloRaceGhostVehicle.parent.remove(soloRaceGhostVehicle);
    for (const material of soloRaceGhostMaterials) material?.dispose?.();
    soloRaceGhostMaterials = [];
    soloRaceGhostWheelRig = [];
    soloRaceGhostTilt = null;
    soloRaceGhostVehicle = null;
  }

  function createSoloGhostVehicle() {
    removeSoloGhostVehicle();
    if (!scene || !carTilt || !soloRaceGhostSamples?.length) return false;
    soloRaceGhostVehicle = new THREE.Group();
    soloRaceGhostVehicle.name = "single-player-best-lap-ghost";
    soloRaceGhostTilt = carTilt.clone(true);
    soloRaceGhostTilt.name = "single-player-ghost-chassis";
    soloRaceGhostVehicle.add(soloRaceGhostTilt);
    soloRaceGhostTilt.traverse((object) => {
      if (!object.isMesh || !object.material) return;
      const cloneMaterial = (material) => {
        const cloned = material.clone();
        cloned.transparent = true;
        cloned.opacity = 0.28;
        cloned.depthWrite = false;
        cloned.depthTest = true;
        if (cloned.color) cloned.color.lerp(new THREE.Color(0x70dff4), 0.62);
        if (cloned.emissive) cloned.emissive.lerp(new THREE.Color(0x12485c), 0.55);
        cloned.needsUpdate = true;
        soloRaceGhostMaterials.push(cloned);
        return cloned;
      };
      object.material = Array.isArray(object.material) ? object.material.map(cloneMaterial) : cloneMaterial(object.material);
      object.castShadow = false;
      object.receiveShadow = false;
      object.renderOrder = 8;
    });
    soloRaceGhostWheelRig = wheelRig.map((wheel) => ({
      modelType: wheel.modelType,
      spinAxis: wheel.spinAxis?.clone?.() || null,
      steerAxis: wheel.steerAxis?.clone?.() || null,
      spinPivot: soloRaceGhostTilt.getObjectByName(wheel.spinPivot?.name || ""),
      steerPivot: soloRaceGhostTilt.getObjectByName(wheel.steerPivot?.name || ""),
      rotorPivot: wheel.rotorPivot ? soloRaceGhostTilt.getObjectByName(wheel.rotorPivot.name) : null
    }));
    soloRaceGhostVehicle.visible = false;
    soloRaceGhostVehicle.userData.nonCollidable = true;
    scene.add(soloRaceGhostVehicle);
    return true;
  }

  function loadSoloRaceRecord(vehicleId, circuitId) {
    const record = readSoloStorage(createSoloRaceRecordKey(vehicleId, circuitId));
    return record && Number.isFinite(Number(record.bestLapMs)) ? record : null;
  }

  function loadSoloGhost(vehicleId, circuitId) {
    const record = readSoloStorage(createSoloGhostKey(vehicleId, circuitId));
    return Array.isArray(record?.samples) && record.samples.length >= 2 ? record.samples : [];
  }

  function persistSoloValidLap(session, lap) {
    if (!lap?.valid || !session) return { saved: false, isBest: false };
    const recordKey = createSoloRaceRecordKey(session.vehicleId, session.circuitId);
    const ghostKey = createSoloGhostKey(session.vehicleId, session.circuitId);
    const previous = loadSoloRaceRecord(session.vehicleId, session.circuitId);
    const isBest = !previous || lap.durationMs < Number(previous.bestLapMs);
    const nextRecord = {
      version: 1,
      vehicleId: session.vehicleId,
      circuitId: session.circuitId,
      trackSeed: session.trackSeed,
      bestLapMs: isBest ? lap.durationMs : Number(previous.bestLapMs),
      lastValidLapMs: lap.durationMs,
      bestUpdatedAt: isBest ? new Date().toISOString() : previous.bestUpdatedAt,
      lastUpdatedAt: new Date().toISOString(),
      completedLaps: Number(previous?.completedLaps || 0) + 1
    };
    const saved = writeSoloStorage(recordKey, nextRecord);
    if (isBest && lap.samples?.length >= 2) {
      writeSoloStorage(ghostKey, {
        version: 1,
        vehicleId: session.vehicleId,
        circuitId: session.circuitId,
        trackSeed: session.trackSeed,
        bestLapMs: lap.durationMs,
        samples: lap.samples
      });
      soloRaceGhostSamples = lap.samples;
      createSoloGhostVehicle();
    }
    return { saved, isBest, bestLapMs: nextRecord.bestLapMs };
  }

  function clearSoloAiVisuals() {
    for (const visual of soloAiVisuals) {
      if (visual.root?.parent) visual.root.parent.remove(visual.root);
    }
    soloAiVisuals = [];
  }

  function removeSoloAiOpponents() {
    stopAiRaceField(soloAiField);
    clearSoloAiVisuals();
    soloAiField = null;
    soloAiPlayerProgressM = 0;
  }

  function createSoloAiVisuals() {
    clearSoloAiVisuals();
    if (!scene || !carPivot || !soloAiField?.opponents?.length) return false;
    soloAiVisuals = soloAiField.opponents.map((opponent) => {
      // Object3D.clone shares the already-loaded GLB geometries and materials;
      // no extra model fetch, GLTF parse or independent asset allocation is needed.
      const root = carPivot.clone(true);
      root.name = `solo-ai-vehicle-${opponent.id}`;
      root.position.set(opponent.x, opponent.y, opponent.z);
      root.rotation.y = opponent.heading;
      root.visible = true;
      root.userData.isSoloAiOpponent = true;
      root.userData.nonCollidable = true;
      let tilt = null;
      if (carTilt?.name) tilt = root.getObjectByName(carTilt.name);
      root.traverse((object) => {
        if (object.isMesh) {
          object.castShadow = false;
          object.receiveShadow = false;
        }
        if (/damage.?smoke|smoke.?particle/i.test(object.name || "")) object.visible = false;
      });
      scene.add(root);
      const wheels = wheelRig.map((wheel) => ({
        front: Boolean(wheel.front),
        modelType: wheel.modelType,
        spinAxis: wheel.spinAxis?.clone?.() || null,
        steerAxis: wheel.steerAxis?.clone?.() || null,
        spinPivot: root.getObjectByName(wheel.spinPivot?.name || ""),
        steerPivot: root.getObjectByName(wheel.steerPivot?.name || ""),
        rotorPivot: wheel.rotorPivot ? root.getObjectByName(wheel.rotorPivot.name) : null,
      }));
      return { id: opponent.id, root, tilt, wheels };
    });
    renderSoloAiOpponents(1);
    return true;
  }

  function renderSoloAiOpponents(alpha = 1) {
    if (!soloAiField || !soloAiVisuals.length) return;
    const t = clamp(Number(alpha) || 0, 0, 1);
    soloAiVisuals.forEach((visual) => {
      const opponent = soloAiField.opponents.find(item => item.id === visual.id);
      if (!opponent) return;
      const x = opponent.previousX + (opponent.x - opponent.previousX) * t;
      const z = opponent.previousZ + (opponent.z - opponent.previousZ) * t;
      const headingDelta = Math.atan2(Math.sin(opponent.heading - opponent.previousHeading), Math.cos(opponent.heading - opponent.previousHeading));
      const heading = opponent.previousHeading + headingDelta * t;
      visual.root.position.set(x, opponent.y, z);
      visual.root.rotation.y = heading;
      if (visual.tilt) visual.tilt.rotation.set(0, 0, 0);
      visual.wheels.forEach((wheel, index) => {
        const angle = Number(opponent.wheelAngles[index]) || 0;
        const wheelSteer = wheel.modelType === "porsche992" ? -opponent.steering * 0.28 : -opponent.steering * 0.28;
        if (wheel.modelType === "porsche992") {
          if (wheel.steerPivot && wheel.steerAxis) wheel.steerPivot.quaternion.setFromAxisAngle(wheel.steerAxis, wheel.front ? wheelSteer : 0);
          if (wheel.spinPivot && wheel.spinAxis) wheel.spinPivot.quaternion.setFromAxisAngle(wheel.spinAxis, angle);
        } else {
          if (wheel.steerPivot) wheel.steerPivot.rotation.set(0, 0, wheel.front ? wheelSteer : 0);
          if (wheel.spinPivot) wheel.spinPivot.quaternion.setFromAxisAngle(wheelSpinAxis, angle);
          if (wheel.rotorPivot) wheel.rotorPivot.quaternion.setFromAxisAngle(wheelSpinAxis, angle);
        }
      });
      visual.root.visible = Boolean(soloAiField.phase !== "stopped");
    });
  }

  function stepSoloAiRacing(dtSeconds) {
    if (currentExperience !== "open-world" || !soloAiField || !soloRaceSession) return;
    if (soloAiField.phase !== "running" && soloAiField.phase !== "finished") return;
    let playerProgressM = soloRaceSession.completedLaps * soloRaceSession.trackLengthM
      + (soloRaceSession.phase !== "finished" && soloRaceSession.currentLapStarted ? soloRaceSession.currentLapDistanceM : 0);
    if (soloRaceSession.mode === "free-drive") {
      // Free Drive has no lap-progress tracker. Use the local forward odometer
      // for standings without performing another full-route nearest-segment
      // search inside the 120 Hz simulation step.
      soloAiPlayerProgressM += Math.max(0, Number(vehicleSpeed) || 0) * Math.max(0, Number(dtSeconds) || 0);
      playerProgressM = soloAiPlayerProgressM;
    }
    const playerFinished = soloRaceSession.phase === "finished";
    const playerFinishedAtSeconds = playerFinished && soloRaceSession.finishedAtMs !== null
      ? Math.max(0, (soloRaceSession.finishedAtMs - soloRaceSession.startedAtMs) / 1000) : null;
    const rain = document.getElementById("rainIntensity");
    updateAiRaceField(soloAiField, {
      geometry: soloRaceGeometry,
      dtSeconds,
      rainIntensity: rain ? Number(rain.value) / 100 : 0,
      player: {
        x: carPos.x,
        z: carPos.z,
        speedMps: vehicleSpeed,
        progressM: playerProgressM,
        finished: playerFinished,
        finishedAtSeconds: playerFinishedAtSeconds,
      },
    });
  }
  function setSoloGhostEnabled(enabled) {
    const value = Boolean(enabled);
    if (soloRaceSession) soloRaceSession.ghostEnabled = value;
    try { localStorage.setItem("fp-solo-ghost-enabled-v1", value ? "1" : "0"); } catch (_) {}
    if (soloGhostToggle) {
      soloGhostToggle.textContent = value ? "GHOST ON" : "GHOST OFF";
      soloGhostToggle.setAttribute("aria-pressed", String(value));
    }
    if (soloGhostEnabledControl) soloGhostEnabledControl.checked = value;
    if (soloRaceGhostVehicle) soloRaceGhostVehicle.visible = value && Boolean(soloRaceSession?.currentLapStarted);
  }

  function updateSoloRaceHUD(nowMs = performance.now()) {
    const session = soloRaceSession;
    if (!soloRaceHUD || !session || session.mode === "free-drive") {
      if (soloRaceHUD) soloRaceHUD.hidden = true;
      return;
    }
    soloRaceHUD.hidden = false;
    const lapInProgress = session.currentLapStarted && session.phase === "running";
    const lapMs = lapInProgress ? Math.max(0, nowMs - session.currentLapStartedAtMs) : 0;
    const bestMs = soloRaceCurrentRecord?.bestLapMs ?? session.bestLapMs;
    const currentLap = session.phase === "finished" ? session.completedLaps : session.completedLaps + 1;
    if (soloRaceModeLabel) soloRaceModeLabel.textContent = session.mode.replaceAll("-", " ").toUpperCase();
    if (soloRaceGridLabel) {
      const aiCount = soloAiField?.opponents?.length || 0;
      if (aiCount && session.mode !== "free-drive") {
        const place = soloAiField.playerPosition || 1;
        const finishLabel = session.phase === "finished" ? "FINISHED · " : "POSITION · ";
        soloRaceGridLabel.textContent = `${finishLabel}P${place}/${aiCount + 1}`;
      } else {
        soloRaceGridLabel.textContent = session.phase === "finished" ? "FINISHED · P1" : "GRID · P1";
      }
    }
    if (soloRaceLapNumber) soloRaceLapNumber.textContent = String(Math.max(1, currentLap));
    if (soloRaceLapTotal) soloRaceLapTotal.textContent = session.mode === "practice" ? "∞" : String(session.lapCount);
    if (soloRaceCurrentTime) soloRaceCurrentTime.textContent = lapInProgress ? formatRaceTime(lapMs) : "00:00.000";
    if (soloRaceBestTime) soloRaceBestTime.textContent = formatRaceTime(bestMs);
    if (soloRacePreviousTime) {
      const previous = session.previousLap;
      soloRacePreviousTime.textContent = previous
        ? `PREVIOUS ${formatRaceTime(previous.durationMs)}${previous.valid ? "" : " · INVALID"}`
        : "PREVIOUS —";
    }
    if (soloRaceSectorTimes) {
      const splits = session.previousLap?.sectorTimesMs || [];
      soloRaceSectorTimes.textContent = splits.length === 3
        ? `S1 ${formatRaceTime(splits[0])} · S2 ${formatRaceTime(splits[1])} · S3 ${formatRaceTime(splits[2])}`
        : "S1 — · S2 — · S3 —";
    }
    if (soloRaceStatus) {
      if (session.phase === "countdown" || session.phase === "ready") soloRaceStatus.textContent = "WAITING FOR LIGHTS";
      else if (session.phase === "finished") {
        const position = soloAiField && session.mode !== "free-drive" ? ` · P${soloAiField.playerPosition}/${soloAiField.opponents.length + 1}` : "";
        soloRaceStatus.textContent = `SESSION FINISHED${position} · TOTAL ${formatRaceTime(session.raceElapsedMs)}`;
      }
      else if (session.currentLapStarted && !session.lapValid) soloRaceStatus.textContent = `INVALID LAP · ${session.lapInvalidReasons.map(reason => reason.replaceAll("-", " ")).join(" · ")}`;
      else if (session.currentLapStarted) soloRaceStatus.textContent = `LAP ${session.completedLaps + 1} · TOTAL ${formatRaceTime(session.raceElapsedMs)}`;
      else soloRaceStatus.textContent = `APPROACH START LINE · TOTAL ${formatRaceTime(session.raceElapsedMs)}`;
    }
    if (soloGhostToggle) {
      soloGhostToggle.textContent = session.ghostEnabled ? "GHOST ON" : "GHOST OFF";
      soloGhostToggle.setAttribute("aria-pressed", String(session.ghostEnabled));
    }
  }

  function startSoloRaceForCurrentCircuit({ mode, lapCount, ghostEnabled, aiCount = 0, aiDifficulty = "normal" } = {}) {
    abandonSoloRaceSession(soloRaceSession, performance.now());
    removeSoloGhostVehicle();
    removeSoloAiOpponents();
    const vehicleId = activeModelId || carSelector?.value || "laferrari";
    const circuitId = String(circuitMap?.layoutHash || `${circuitMap?.seed || 0}-${circuitMap?.targetLength || circuitMap?.length || 0}`);
    const selectedGhost = Boolean(ghostEnabled);
    soloRaceSession = createSoloRaceSession({
      mode,
      lapCount,
      geometry: soloRaceGeometry,
      vehicleId,
      circuitId,
      trackSeed: circuitMap?.seed ?? null,
      ghostEnabled: selectedGhost,
      startPosition: { x: carPos.x, z: carPos.z },
      startLineOffsetM: Number(circuitMap?.startLineDistance) || 0,
      nowMs: performance.now()
    });
    soloRaceCurrentRecord = loadSoloRaceRecord(vehicleId, circuitId);
    if (soloRaceCurrentRecord) soloRaceSession.bestLapMs = Number(soloRaceCurrentRecord.bestLapMs);
    soloRaceGhostSamples = selectedGhost ? loadSoloGhost(vehicleId, circuitId) : [];
    if (soloRaceGhostSamples.length) createSoloGhostVehicle();
    const selectedAiCount = clamp(Math.round(Number(aiCount) || 0), 0, 6);
    if (selectedAiCount > 0 && soloRaceGeometry && activePhysicsContext?.config) {
      soloAiField = createAiRaceField({
        geometry: soloRaceGeometry,
        count: selectedAiCount,
        difficulty: aiDifficulty,
        vehicleId,
        vehicleConfig: activePhysicsContext.config,
        playerStart: { x: carPos.x, z: carPos.z },
        seed: circuitMap?.seed ?? 1,
        lapCount: soloRaceSession.lapCount,
        continuous: mode === "free-drive" || mode === "practice",
      });
      createSoloAiVisuals();
      soloAiPlayerProgressM = 0;
      if (mode === "free-drive") startAiRaceField(soloAiField);
    }
    soloRaceGridLocked = mode !== "free-drive";
    soloRaceCountdownActive = mode !== "free-drive";
    soloRaceCountdownStartedAt = performance.now();
    soloRaceCountdownPhase = "";
    if (raceStartOverlay) raceStartOverlay.hidden = mode === "free-drive";
    setSoloGhostEnabled(selectedGhost);
    if (soloRaceHUD) soloRaceHUD.hidden = mode === "free-drive";
    updateSoloRaceHUD(performance.now());
    if (mode === "free-drive") {
      circuitMap?.setTrafficLightState?.("off");
      if (soloRaceStatus) soloRaceStatus.textContent = "FREE DRIVE";
      showPhysicsProfileToast();
      return;
    }
    circuitMap?.setTrafficLightState?.("red");
    soloRaceSession.phase = "countdown";
    if (soloRaceStatus) soloRaceStatus.textContent = "WAITING FOR LIGHTS";
  }

  function setSoloRaceStartPhase(phase) {
    if (!raceSignal || !soloRaceSession) return;
    soloRaceCountdownPhase = phase;
    circuitMap?.setTrafficLightState?.(phase);
    raceSignal.dataset.phase = phase;
    if (raceStartKicker) raceStartKicker.textContent = `${soloRaceSession.mode.replaceAll("-", " ").toUpperCase()} · ${soloRaceSession.lapCount} LAP${soloRaceSession.lapCount === 1 ? "" : "S"}`;
    if (raceStartTitle) raceStartTitle.textContent = phase === "red" ? "RED LIGHT" : phase === "yellow" ? "YELLOW LIGHT" : "GREEN LIGHT";
    if (raceStartSubtitle) raceStartSubtitle.textContent = phase === "red" ? "3 · HOLD YOUR POSITION" : phase === "yellow" ? "2 · GET READY" : "1 · GO!";
    if (phase === "green" && soloRaceSession.phase === "countdown") {
      showPhysicsProfileToast();
      startSoloRaceSession(soloRaceSession, performance.now());
      startAiRaceField(soloAiField);
      soloRaceGridLocked = false;
      if (driveMsg) {
        driveMsg.textContent = `${soloRaceSession.mode.replaceAll("-", " ").toUpperCase()} STARTED`;
        driveMsg.className = "drive-msg show warn";
      }
    }
  }

  function updateSoloRaceCountdown(now) {
    if (!soloRaceCountdownActive) return;
    if (raceStartOverlay?.hidden) raceStartOverlay.hidden = false;
    const elapsed = Math.max(0, now - soloRaceCountdownStartedAt);
    const phase = elapsed < 1000 ? "red" : elapsed < 2000 ? "yellow" : elapsed < 3000 ? "green" : "done";
    if (phase !== "done" && phase !== soloRaceCountdownPhase) setSoloRaceStartPhase(phase);
    if (phase === "done") {
      soloRaceCountdownActive = false;
      circuitMap?.setTrafficLightState?.("off");
      if (raceStartOverlay) raceStartOverlay.hidden = true;
      updateSoloRaceHUD(now);
    }
  }

  function updateSoloRaceProgress(now) {
    if (currentExperience !== "open-world" || !soloRaceSession || soloRaceSession.phase !== "running" || !soloRaceGeometry) return;
    const state = fourWheelPhysicsState;
    const sample = {
      x: carPos.x,
      y: carPos.y,
      z: carPos.z,
      heading: carHeading,
      speedMps: vehicleSpeed,
      velocityX: state?.velocityMps?.x ?? 0,
      velocityZ: state?.velocityMps?.z ?? 0,
      pitch: pitchAngle,
      roll: rollAngle,
      steeringAngleRad: steeringAngle * Math.PI / 180,
      wheelAngles: state?.wheels?.map(wheel => wheel.rotationAngleRad) || []
    };
    const events = updateSoloRaceSession(soloRaceSession, soloRaceGeometry, sample, now);
    for (const event of events) {
      if (event.type === "lap-complete") {
        soloRaceLastLapEventAt = now;
        if (event.lap.valid) {
          const persisted = persistSoloValidLap(soloRaceSession, event.lap);
          if (persisted.isBest) {
            soloRaceCurrentRecord = loadSoloRaceRecord(soloRaceSession.vehicleId, soloRaceSession.circuitId);
            soloRaceSession.bestLapMs = persisted.bestLapMs;
          }
          if (driveMsg) {
            driveMsg.textContent = persisted.isBest ? `NEW PERSONAL BEST · ${formatRaceTime(event.lap.durationMs)}` : `VALID LAP · ${formatRaceTime(event.lap.durationMs)}`;
            driveMsg.className = "drive-msg show warn";
          }
        } else if (driveMsg) {
          driveMsg.textContent = `LAP INVALID · ${event.lap.invalidReasons.map(reason => reason.replaceAll("-", " ")).join(", ")}`;
          driveMsg.className = "drive-msg show danger";
        }
      }
      if (event.type === "session-finished") {
        soloRaceGridLocked = false;
        if (driveMsg) {
          driveMsg.textContent = "SESSION FINISHED · RETURN TO MENU OR CONTINUE FREE DRIVING";
          driveMsg.className = "drive-msg show warn";
        }
      }
    }
    updateSoloRaceHUD(now);
  }

  function updateSoloGhostRender(now) {
    if (!soloRaceGhostVehicle || !soloRaceSession || !soloRaceSession.ghostEnabled || !soloRaceSession.currentLapStarted || soloRaceSession.phase !== "running") {
      if (soloRaceGhostVehicle) soloRaceGhostVehicle.visible = false;
      return;
    }
    const elapsed = Math.max(0, now - soloRaceSession.currentLapStartedAtMs);
    const pose = interpolateGhostPose(soloRaceGhostSamples, elapsed);
    if (!pose) {
      soloRaceGhostVehicle.visible = false;
      return;
    }
    soloRaceGhostVehicle.visible = true;
    soloRaceGhostVehicle.position.set(pose.x, pose.y, pose.z);
    soloRaceGhostVehicle.rotation.y = pose.heading;
    if (soloRaceGhostTilt) soloRaceGhostTilt.rotation.set(pose.pitch || 0, 0, pose.roll || 0);
    soloRaceGhostVehicle.userData.speedMps = pose.speedMps;
    const angles = pose.wheelAngles || [];
    soloRaceGhostWheelRig.forEach((wheel, index) => {
      const spin = Number(angles[index]) || 0;
      if (wheel.modelType === "porsche992") {
        if (wheel.spinPivot && wheel.spinAxis) wheel.spinPivot.quaternion.setFromAxisAngle(wheel.spinAxis, spin);
        if (wheel.steerPivot && wheel.steerAxis) wheel.steerPivot.quaternion.setFromAxisAngle(wheel.steerAxis, -(pose.steeringAngleRad || 0));
      } else {
        if (wheel.spinPivot) wheel.spinPivot.quaternion.setFromAxisAngle(wheelSpinAxis, spin);
        if (wheel.steerPivot) wheel.steerPivot.rotation.set(0, 0, -(pose.steeringAngleRad || 0));
        if (wheel.rotorPivot) wheel.rotorPivot.quaternion.setFromAxisAngle(wheelSpinAxis, spin);
      }
    });
  }
  async function setExperienceMode(mode, options = {}) {
    if (currentExperience !== "menu") return;
    if (!["test", "open-world", "multiplayer"].includes(mode)) return;
    currentExperience = mode;
    const driveMode = mode !== "test";
    const multiplayer = mode === "multiplayer";
    if (modeHome) modeHome.hidden = true;
    if (returnHomeButton) returnHomeButton.hidden = false;
    appShell.dataset.mode = mode;
    appShell.classList.toggle("driving-mode", driveMode);
    if (multiplayerToggle) {
      multiplayerToggle.hidden = !multiplayer;
      multiplayerToggle.setAttribute("aria-expanded", "false");
    }
    if (multiplayer) {
      appShell.classList.add("mp-lobby-active");
      setMultiplayerView(mpRoomCode?.value ? "join" : "options");
      openMultiplayerPanel(true);
      renderMultiplayerStatus(mpRoomCode?.value ? "Enter the room code to join your friend's session." : "Choose Create room or Join room to continue.");
    } else {
      appShell.classList.remove("mp-lobby-active");
      openMultiplayerPanel(false);
    }
    if (driveMode) {
      autoGear = false;
      autoClutch = false;
      autoShifting = false;
      autoShiftTime = 0;
      autoTarget = 0;
      autoRange = "D";
      setRange("D");
    } else {
      autoGear = false;
    }
    syncAutoGearButton();
    applyRenderProfile(driveMode);
    // Request fullscreen synchronously within the originating user gesture,
    // before any asynchronous asset or track-generation work begins.
    if (driveMode && !multiplayer && !document.fullscreenElement && appShell.requestFullscreen) {
      try {
        await appShell.requestFullscreen();
        drivingModeOwnsFullscreen = true;
      } catch (_) {
        drivingModeOwnsFullscreen = false;
      }
    } else if (!driveMode && drivingModeOwnsFullscreen && document.fullscreenElement === appShell) {
      try {
        await document.exitFullscreen();
      } catch (_) {
      }
      drivingModeOwnsFullscreen = false;
    }
    requestAnimationFrame(() => resize());
    if (mode === "open-world") {
      const lengthKm = Number(options.lengthKm || randomTrackLength?.value || 5);
      const soloMode = ["free-drive", "practice", "time-trial", "circuit-race", "hot-lap-challenge"].includes(options.raceMode)
        ? options.raceMode : "free-drive";
      const soloLaps = clamp(Math.round(Number(options.lapCount || soloRaceLapsControl?.value || 3)), 1, 20);
      const requestedSeed = options.seed === undefined || options.seed === null || options.seed === "" ? undefined : Number(options.seed) >>> 0;
      if (!Number.isInteger(lengthKm) || lengthKm < 1 || lengthKm > 20) {
        currentExperience = "menu";
        if (worldPickerError) {
          worldPickerError.textContent = "Choose a circuit length between 1 km and 20 km.";
          worldPickerError.hidden = false;
        }
        return;
      }
      releaseDriveInputs();
      throttle = throttleTarget = 0;
      brake = brakeTarget = 0;
      vehicleSpeed = 0;
      setWorldLoading(6, "Preparing generated circuit…", `Building your ${lengthKm} km racing circuit, vehicle and driving systems.`);
      try {
        if (!loaded) {
          setWorldLoading(10, "Loading your car…", "Preparing vehicle geometry, wheel assemblies and the driving camera.");
          await loadCarModel(carSelector.value || "laferrari");
        } else {
          setWorldLoading(18, "Checking vehicle systems…", "The selected car is ready. Verifying sound and driving resources.");
          await carAudioLoadPromise;
        }
        setWorldLoading(24, "Preparing modular track…", `Building a closed ${lengthKm} km circuit from reusable road modules.`);
        const generatedMap = await createRandomCircuitMap(scene, THREE, lengthKm, {
          ...(requestedSeed === undefined ? {} : { seed: requestedSeed }),
          onProgress: ({ phase, completed, total, message }) => {
            if (phase === "assets") {
              setWorldLoading(28, "Loading track assets…", message);
            } else if (phase === "building") {
              const ratio = total ? completed / total : 1;
              setWorldLoading(30 + ratio * 58, `Building ${lengthKm} km circuit…`, message);
            } else if (phase === "ready") {
              setWorldLoading(92, "Finalizing generated circuit…", message);
            }
          }
        });
        if (currentExperience !== "open-world") {
          generatedMap.dispose();
          return;
        }
        setActiveGeneratedCircuitMap(generatedMap);
        if (soloTrackSeedControl) soloTrackSeedControl.value = String(generatedMap.seed);
        setWorldLoading(96, "Placing your car…", "Aligning the vehicle with the generated circuit start position.");
        applySessionVehiclePhysicsSetup(`solo:${generatedMap.seed ?? "track"}:${Date.now()}`);
        resetCar();
        setChase(true);
        publishTrackPlayerPosition();
        const ghostPreference = options.ghostEnabled === undefined
          ? (soloGhostEnabledControl?.checked !== false)
          : Boolean(options.ghostEnabled);
        const aiCount = clamp(Math.round(Number(options.aiCount ?? soloAiCountControl?.value ?? 3) || 0), 0, 6);
        const aiDifficulty = ["easy", "normal", "hard", "professional"].includes(options.aiDifficulty)
          ? options.aiDifficulty : soloAiDifficultyControl?.value || "normal";
        startSoloRaceForCurrentCircuit({ mode: soloMode, lapCount: soloLaps, ghostEnabled: ghostPreference, aiCount, aiDifficulty });
        progressBar.style.width = "100%";
        loadTitle.textContent = "Circuit ready";
        loadSub.textContent = `${lengthKm} km generated circuit assembled. Enjoy your drive.`;
        await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        loading.classList.add("done");
        hideOpenWorldPicker();
      } catch (error) {
        console.error("Generated circuit preparation failed:", error);
        currentExperience = "menu";
        appShell.dataset.mode = "menu";
        appShell.classList.remove("driving-mode", "mp-lobby-active");
        if (modeHome) modeHome.hidden = false;
        if (returnHomeButton) returnHomeButton.hidden = true;
        if (worldPicker) worldPicker.hidden = false;
        if (modeGrid) modeGrid.hidden = true;
        if (worldPickerError) {
          worldPickerError.textContent = `The generated circuit could not be prepared: ${error?.message || error}. Try again with another track length.`;
          worldPickerError.hidden = false;
        }
        if (drivingModeOwnsFullscreen && document.fullscreenElement === appShell) {
          try {
            await document.exitFullscreen();
          } catch (_) {
          }
          drivingModeOwnsFullscreen = false;
        }
      }
      return;
    }
    // A multiplayer lobby does not load a second map. The host generates the
    // selected 1–20 km circuit and every joining client rebuilds that same map.
    if (mode === "multiplayer") {
      setMultiplayerWorldRole("host");
      hideMultiplayerWorldProgress();
    }
    if (loaded) {
      resetCar();
      if (driveMode) setChase(true);
    }
  }
  async function returnToModeMenu() {
    if (currentExperience === "menu") return;
    const leavingMultiplayer = currentExperience === "multiplayer";
    stopMultiplayerRaceTracking();
    throttleTarget = 0;
    brakeTarget = 0;
    releaseDriveInputs();
    currentExperience = "menu";
    abandonSoloRaceSession(soloRaceSession, performance.now());
    soloRaceSession = null;
    soloRaceGridLocked = false;
    soloRaceCountdownActive = false;
    soloRaceCountdownPhase = "";
    circuitMap?.setTrafficLightState?.("off");
    soloRaceCurrentRecord = null;
    soloRaceGhostSamples = [];
    removeSoloGhostVehicle();
    removeSoloAiOpponents();
    if (soloRaceHUD) soloRaceHUD.hidden = true;
    if (enduranceHUD) enduranceHUD.hidden = true;
    removePitLaneVisuals();
    pitLaneLayout = null;
    pitStopState = createPitStopState(null);
    if (enduranceState) enduranceState.enabled = false;
    fuelStarvationTimerSeconds = 0;
    multiplayerStartInProgress = false;
    setMultiplayerView("options");
    appShell.classList.remove("mp-lobby-active", "mp-grid-active", "mp-grid-prestart", "mp-grid-race-started");
    multiplayerGridLocked = false;
    multiplayerCountdownActive = false;
    multiplayerRaceStarted = false;
    multiplayerRaceFinished = false;
    multiplayerCountdownPhase = "";
    if (raceStartOverlay) raceStartOverlay.hidden = true;
    if (raceLapPanel) raceLapPanel.hidden = true;
    appShell.dataset.mode = "menu";
    appShell.classList.remove("driving-mode");
    if (modeHome) modeHome.hidden = false;
    if (worldPicker) worldPicker.hidden = true;
    if (modeGrid) modeGrid.hidden = false;
    if (worldPickerError) worldPickerError.hidden = true;
    if (returnHomeButton) returnHomeButton.hidden = true;
    if (multiplayerToggle) {
      multiplayerToggle.hidden = true;
      multiplayerToggle.setAttribute("aria-expanded", "false");
    }
    openMultiplayerPanel(false);
    if (mpClient?.room) {
      try {
        await mpClient.disconnect();
      } catch (_) {
      }
      for (const userId of [...remoteCarViews.keys()]) removeRemoteCar(userId);
      remoteProfiles = {};
      removeLocalMultiplayerNameTag();
      multiplayerSpawnSlot = -1;
      if (mpClient?.setWorldReady) mpClient.setWorldReady(false);
      hideMultiplayerWorldProgress();
      renderMultiplayerStatus("Disconnected. Choose Multiplayer from the Menu to create or join a room.");
      renderMultiplayerStats();
      const createButton = document.getElementById("mpCreateRoom");
      const joinButton = document.getElementById("mpJoinRoom");
      if (createButton) createButton.disabled = false;
      if (joinButton) joinButton.disabled = false;
    }
    if (leavingMultiplayer) {
      if (mpClient?.setWorldReady) mpClient.setWorldReady(false);
      hideMultiplayerWorldProgress();
      // Also recover the lobby controls when the user cancels during map building,
      // before a WebRTC room object exists and there is nothing to disconnect.
      const createButton = document.getElementById("mpCreateRoom");
      const joinButton = document.getElementById("mpJoinRoom");
      if (createButton) createButton.disabled = false;
      if (joinButton) joinButton.disabled = false;
      if (mpRandomTrackLength) mpRandomTrackLength.disabled = false;
      setMultiplayerWorldRole("host");
    }
    autoGear = false;
    syncAutoGearButton();
    applyRenderProfile(false);
    if (loaded) resetCar();
    if (drivingModeOwnsFullscreen && document.fullscreenElement === appShell) {
      try {
        await document.exitFullscreen();
      } catch (_) {
      }
      drivingModeOwnsFullscreen = false;
    }
    requestAnimationFrame(() => resize());
  }
  function ordinalRacePosition(position) {
    const value = Number(position) || 1;
    const lastTwo = value % 100;
    if (lastTwo >= 11 && lastTwo <= 13) return `${value}TH`;
    if (value % 10 === 1) return `${value}ST`;
    if (value % 10 === 2) return `${value}ND`;
    if (value % 10 === 3) return `${value}RD`;
    return `${value}TH`;
  }
  function captureMultiplayerRaceParticipants(participants = []) {
    if (!mpClient?.room) return;
    const profiles = mpClient.getProfiles?.() || {};
    const supplied = Array.isArray(participants) ? participants : [];
    const ids = supplied.map(item => item?.userId).filter(id => typeof id === "string" && id.length);
    // The host's countdown participant list is the immutable official grid.
    // Do not merge in users who join the room after the race has been released.
    const discovered = ids.length ? [] : [...Object.keys(profiles), mpClient.userId].filter(Boolean);
    raceParticipantIds = [...new Set(ids.length ? ids : discovered)];
    const snapshots = new Map();
    for (const id of raceParticipantIds) {
      const suppliedProfile = supplied.find(item => item?.userId === id) || {};
      const liveProfile = profiles[id] || {};
      snapshots.set(id, {
        ...suppliedProfile,
        ...liveProfile,
        name: String(liveProfile.name || suppliedProfile.name || (id === mpClient.userId ? "You" : "Driver")),
        modelId: liveProfile.modelId === "porsche992" || suppliedProfile.modelId === "porsche992" ? "porsche992" : "laferrari",
        color: liveProfile.color || suppliedProfile.color || "#8ca3b2",
        spawnSlot: Number.isInteger(liveProfile.spawnSlot) ? liveProfile.spawnSlot : Number.isInteger(suppliedProfile.spawnSlot) ? suppliedProfile.spawnSlot : -1
      });
    }
    if (mpClient.userId && !snapshots.has(mpClient.userId)) {
      snapshots.set(mpClient.userId, { name: "You", modelId: activeModelId || "laferrari", spawnSlot: multiplayerSpawnSlot });
    }
    raceParticipantSnapshots = snapshots;
    raceDriverCount = Math.max(1, raceParticipantIds.length);
  }
  function startMultiplayerRaceTracking() {
    raceTrackingActive = Boolean(raceTrackGeometry && mpClient?.room);
    raceProgressDistance = 0;
    racePosition = 1;
    racePositionsByUser = new Map();
    const profiles = mpClient?.getProfiles?.() || {};
    // Participants are captured when the countdown is received, not at green.
    // This retains a driver as DNF if they disconnect during red/yellow.
    if (!raceParticipantIds.length) captureMultiplayerRaceParticipants();
    for (const [userId, profile] of Object.entries(profiles)) {
      if (!raceParticipantIds.includes(userId)) continue;
      const previous = raceParticipantSnapshots.get(userId) || {};
      raceParticipantSnapshots.set(userId, { ...previous, ...profile });
    }
    raceDriverCount = Math.max(1, raceParticipantIds.length);
    multiplayerRaceResultsComplete = false;
    multiplayerRaceStartAtPerf = multiplayerCountdownStartedAt + 2000;
    if (mpRaceResultsOverlay) mpRaceResultsOverlay.hidden = true;
    if (mpRaceResultsButton) {
      mpRaceResultsButton.hidden = true;
      mpRaceResultsButton.setAttribute("aria-expanded", "false");
    }
    lastRaceStandingsAt = 0;
    lastRaceProgressAt = 0;
    raceProgressTracker = raceTrackingActive
      ? createRaceProgressTracker(raceTrackGeometry, { x: carPos.x, z: carPos.z }, performance.now())
      : null;
    updateRacePositionHUD();
  }
  function stopMultiplayerRaceTracking() {
    raceTrackingActive = false;
    raceProgressTracker = null;
    raceProgressDistance = 0;
    lastRaceProgressAt = 0;
    racePosition = 1;
    raceDriverCount = 1;
    racePositionsByUser.clear();
    raceParticipantIds = [];
    raceParticipantSnapshots.clear();
    multiplayerRaceResultsComplete = false;
    multiplayerRaceStartAtPerf = 0;
    if (raceLapPanel) raceLapPanel.hidden = true;
    if (mpRaceResultsOverlay) mpRaceResultsOverlay.hidden = true;
    if (mpRaceResultsButton) {
      mpRaceResultsButton.hidden = true;
      mpRaceResultsButton.setAttribute("aria-expanded", "false");
    }
    updateRacePositionHUD();
  }
  function updateLocalRaceProgress(now) {
    if (!raceTrackingActive || !raceProgressTracker || !raceTrackGeometry || now - lastRaceProgressAt < 32) return;
    lastRaceProgressAt = now;
    raceProgressDistance = updateRaceProgressTracker(raceProgressTracker, raceTrackGeometry, {
      x: carPos.x,
      z: carPos.z,
      speed: vehicleSpeed
    }, now);
    const trackLength = Math.max(1, Number(raceTrackGeometry.length) || 1);
    const progressFromStartFinish = (Number(raceProgressTracker.startProgressM) || 0) + raceProgressDistance;
    const finishDistance = trackLength * multiplayerRaceLapCount;
    if (!multiplayerRaceFinished && progressFromStartFinish >= finishDistance) {
      multiplayerRaceFinished = true;
      const finishTimeMs = Math.max(0, now - (multiplayerRaceStartAtPerf || now));
      vehicleSpeed = 0;
      throttleTarget = 0;
      releaseDriveInputs();
      mpClient?.setRaceFinished?.(true, finishTimeMs);
      if (driveMsg) {
        driveMsg.textContent = `FINISHED · ${formatRaceTime(finishTimeMs)}`;
        driveMsg.className = "drive-msg show warn";
      }
    }
    updateRaceLapHUD();
  }
  function updateRacePositionHUD() {
    const active = raceTrackingActive && currentExperience === "multiplayer" && Boolean(mpClient?.room && mpClient.worldReady);
    if (racePositionPanel) racePositionPanel.hidden = !active;
    if (!active) return;
    if (racePositionValue) racePositionValue.textContent = ordinalRacePosition(racePosition);
    if (racePositionCount) racePositionCount.textContent = `OF ${raceDriverCount}`;
    const profile = mpClient?.getProfiles?.()?.[mpClient?.userId] || {};
    if (racePositionPanel) racePositionPanel.style.setProperty("--race-player-color", profile.color || "#ff4d5e");
  }
  function rememberMultiplayerRaceProfiles(profiles = {}) {
    if (!raceTrackingActive || !profiles || typeof profiles !== "object") return;
    for (const [userId, profile] of Object.entries(profiles)) {
      if (!raceParticipantIds.includes(userId)) continue;
      const previousSnapshot = raceParticipantSnapshots.get(userId);
      // Preserve the latest replicated profile immediately when it arrives,
      // including an immutable finish time before a peer can disconnect.
      raceParticipantSnapshots.set(userId, { ...(previousSnapshot || {}), ...profile });
    }
  }
  function updateRaceStandings(now, remoteStates = []) {
    if (!raceTrackingActive || !mpClient?.room || !mpClient.worldReady || now - lastRaceStandingsAt < 100) return;
    lastRaceStandingsAt = now;
    const profiles = mpClient.getProfiles?.() || {};
    // Profiles replicate independently of vehicle snapshots. Include any
    // roster entries that arrived just after the green-light frame.
    rememberMultiplayerRaceProfiles(profiles);
    const remoteByUser = new Map((remoteStates || []).filter(item => item?.userId && item.state).map(item => [item.userId, item]));
    const participants = [];
    const selfId = mpClient.userId;
    const ownProfile = profiles[selfId] || {};
    const localProgress = (Number(raceProgressTracker?.startProgressM) || 0) + raceProgressDistance;
    if (selfId) {
      participants.push({
        id: selfId,
        progress: localProgress,
        slot: Number.isInteger(ownProfile.spawnSlot) ? ownProfile.spawnSlot : 0,
        finished: ownProfile.finished === true,
        finishTimeMs: ownProfile.finishTimeMs
      });
    }
    for (const [userId, profile] of Object.entries(profiles)) {
      if (userId === selfId || !raceParticipantIds.includes(userId)) continue;
      const remote = remoteByUser.get(userId);
      participants.push({
        id: userId,
        progress: Number(remote?.state?.raceProgress) || 0,
        slot: Number.isInteger(profile?.spawnSlot) ? profile.spawnSlot : 99,
        finished: profile?.finished === true,
        finishTimeMs: profile?.finishTimeMs
      });
    }
    const departedUsers = mpClient.getDepartedUsers?.() || new Set();
    for (const userId of raceParticipantIds) {
      if (userId === selfId || profiles[userId] || !departedUsers.has(userId)) continue;
      const snapshot = raceParticipantSnapshots.get(userId) || {};
      participants.push({
        id: userId,
        progress: -1e9,
        slot: Number.isInteger(snapshot.spawnSlot) ? snapshot.spawnSlot : 99,
        finished: false,
        finishTimeMs: null,
        dnf: true
      });
    }
    if (!participants.length && selfId) participants.push({ id: selfId, progress: raceProgressDistance, slot: 0 });
    const ranked = rankRaceParticipants(participants);
    racePositionsByUser = new Map(ranked.map(entry => [entry.id, entry.position]));
    racePosition = racePositionsByUser.get(selfId) || 1;
    raceDriverCount = Math.max(1, raceParticipantIds.length, ranked.length);
    updateRacePositionHUD();
    updateRaceLapHUD();
    maybeShowMultiplayerRaceResults(profiles);
  }
  function maybeShowMultiplayerRaceResults(profiles = mpClient?.getProfiles?.() || {}) {
    if (multiplayerRaceResultsComplete || !mpClient?.room || !raceParticipantIds.length) return false;
    const departed = mpClient.getDepartedUsers?.() || new Set();
    if (!areMultiplayerRaceResultsComplete(raceParticipantIds, profiles, departed)) return false;
    const results = buildMultiplayerRaceResults(raceParticipantIds, profiles, departed, raceParticipantSnapshots);
    renderMultiplayerRaceResults(results);
    multiplayerRaceResultsComplete = true;
    if (mpRaceResultsButton) {
      mpRaceResultsButton.hidden = false;
      mpRaceResultsButton.setAttribute("aria-expanded", "true");
    }
    if (mpRaceResultsOverlay) mpRaceResultsOverlay.hidden = false;
    return true;
  }
  function renderMultiplayerRaceResults(results) {
    if (!mpRaceResultsRows) return;
    mpRaceResultsRows.replaceChildren();
    const finishers = results.filter(entry => entry.finished);
    const dnfCount = results.length - finishers.length;
    if (mpRaceResultsTitle) mpRaceResultsTitle.textContent = finishers.length ? `${ordinalRacePosition(1)} · ${finishers[0].name}` : "RACE COMPLETE";
    if (mpRaceResultsSubtitle) {
      mpRaceResultsSubtitle.textContent = `${multiplayerRaceLapCount} LAP${multiplayerRaceLapCount === 1 ? "" : "S"} · ${finishers.length} FINISHED${dnfCount ? ` · ${dnfCount} DNF` : ""}`;
    }
    for (const entry of results) {
      const row = document.createElement("tr");
      const place = document.createElement("td");
      const driver = document.createElement("td");
      const car = document.createElement("td");
      const time = document.createElement("td");
      const state = document.createElement("td");
      place.textContent = entry.position ? ordinalRacePosition(entry.position) : "—";
      driver.textContent = entry.name;
      driver.style.setProperty("--result-player-color", entry.color);
      car.textContent = entry.modelId === "porsche992" ? "Porsche 911 GT3 R" : "Ferrari LaFerrari";
      time.textContent = entry.finished ? formatRaceTime(entry.finishTimeMs) : "—";
      state.textContent = entry.status;
      state.className = entry.finished ? "race-result-finished" : "race-result-dnf";
      row.append(place, driver, car, time, state);
      mpRaceResultsRows.append(row);
    }
  }
  function startRaceCameraTransition(worldPosition, worldTarget, durationMs = 440, onComplete = null) {
    if (!camera || !orbit || !worldPosition || !worldTarget) return false;
    const base = carPos.clone();
    raceCameraTransition = {
      startedAt: performance.now(),
      durationMs: Math.max(120, Number(durationMs) || 440),
      fromPositionOffset: camera.position.clone().sub(base),
      toPositionOffset: worldPosition.clone().sub(base),
      fromTargetOffset: orbit.target.clone().sub(base),
      toTargetOffset: worldTarget.clone().sub(base),
      onComplete: typeof onComplete === "function" ? onComplete : null
    };
    orbit.enabled = false;
    orbit.autoRotate = false;
    return true;
  }
  function updateRaceCameraTransition(now) {
    const transition = raceCameraTransition;
    if (!transition || !camera || !orbit) return;
    const linear = clamp((now - transition.startedAt) / transition.durationMs, 0, 1);
    const eased = linear * linear * (3 - 2 * linear);
    const positionOffset = transition.fromPositionOffset.clone().lerp(transition.toPositionOffset, eased);
    const targetOffset = transition.fromTargetOffset.clone().lerp(transition.toTargetOffset, eased);
    camera.position.copy(carPos).add(positionOffset);
    orbit.target.copy(carPos).add(targetOffset);
    camera.lookAt(orbit.target);
    if (linear >= 1) {
      const onComplete = transition.onComplete;
      raceCameraTransition = null;
      onComplete?.();
    }
  }
  function setRaceStartPhase(phase) {
    if (!phase || !raceSignal) return;
    multiplayerCountdownPhase = phase;
    raceSignal.dataset.phase = phase;
    if (raceStartKicker) raceStartKicker.textContent = `RACE START · ${multiplayerRaceLapCount} LAP${multiplayerRaceLapCount === 1 ? "" : "S"}`;
    if (phase === "red") {
      if (raceStartTitle) raceStartTitle.textContent = "RED LIGHT";
      if (raceStartSubtitle) raceStartSubtitle.textContent = "3 · HOLD YOUR POSITION";
      setCockpit(false, true);
      chaseCam = false;
      if (orbit) { orbit.enabled = false; orbit.autoRotate = false; }
      const sideX = -Math.cos(carHeading);
      const sideZ = Math.sin(carHeading);
      const target = new THREE.Vector3(carPos.x, 0.9, carPos.z);
      const position = new THREE.Vector3(carPos.x + sideX * 7.2, 2.55, carPos.z + sideZ * 7.2);
      // Camera 1: smooth exterior side shot for the red-light hold.
      startRaceCameraTransition(position, target, 440);
      return;
    }
    if (phase === "yellow") {
      if (raceStartTitle) raceStartTitle.textContent = "YELLOW LIGHT";
      if (raceStartSubtitle) raceStartSubtitle.textContent = "2 · GET READY";
      raceCameraTransition = null;
      if (!setCockpit(true, true)) {
        // Camera 2 fallback for a car without a usable cockpit node: a close,
        // low front three-quarter view still gives the yellow phase its own shot.
        const forwardX = Math.sin(carHeading);
        const forwardZ = Math.cos(carHeading);
        const sideX = -Math.cos(carHeading);
        const sideZ = Math.sin(carHeading);
        const target = new THREE.Vector3(carPos.x, 0.9, carPos.z);
        const position = new THREE.Vector3(
          carPos.x + forwardX * 4.6 + sideX * 1.15,
          1.35,
          carPos.z + forwardZ * 4.6 + sideZ * 1.15
        );
        chaseCam = false;
        startRaceCameraTransition(position, target, 360);
      }
      return;
    }
    if (phase === "green") {
      showPhysicsProfileToast();
      multiplayerGreenShownAt = performance.now();
      if (raceStartTitle) raceStartTitle.textContent = "GREEN LIGHT";
      if (raceStartSubtitle) raceStartSubtitle.textContent = "1 · GO!";
      // Green is the official race start. Restore the complete driving dock
      // and smoothly return to the normal chase camera while the grid unlocks.
      appShell.classList.remove("mp-grid-prestart");
      appShell.classList.add("mp-grid-race-started");
      const previousPosition = camera.position.clone();
      const previousTarget = orbit?.target.clone();
      setCockpit(false, true);
      const chasePosition = camera.position.clone();
      const chaseTarget = orbit?.target.clone();
      if (previousTarget && orbit) orbit.target.copy(previousTarget);
      camera.position.copy(previousPosition);
      chaseCam = false;
      if (orbit) orbit.enabled = false;
      startRaceCameraTransition(chasePosition, chaseTarget, 520, () => {
        if (orbit) orbit.enabled = true;
        setChase(true);
      });
      multiplayerGridLocked = false;
      multiplayerRaceStarted = true;
      if (!raceTrackingActive) startMultiplayerRaceTracking();
      if (raceLapPanel) raceLapPanel.hidden = false;
      updateRaceLapHUD();
      driveMsg.textContent = `RACE STARTED · ${multiplayerRaceLapCount} LAP${multiplayerRaceLapCount === 1 ? "" : "S"}`;
      driveMsg.className = "drive-msg show warn";
      setTimeout(() => driveMsg.classList.remove("show"), 2800);
    }
  }
  function updateMultiplayerCountdown(now) {
    if (!multiplayerCountdownActive) return;
    if (now < multiplayerCountdownStartedAt) return;
    if (raceStartOverlay?.hidden) raceStartOverlay.hidden = false;
    const elapsed = Math.max(0, now - multiplayerCountdownStartedAt);
    // Always advance monotonically through the signal phases. If a mobile
    // browser drops a long frame or resumes from background after the nominal
    // three seconds, the previous implementation could jump straight to
    // "done" without ever applying green, leaving every car grid-locked.
    const desiredPhase = elapsed < 1000 ? "red" : elapsed < 2000 ? "yellow" : "green";
    const phaseOrder = { "": -1, red: 0, yellow: 1, green: 2 };
    if ((phaseOrder[desiredPhase] ?? -1) > (phaseOrder[multiplayerCountdownPhase] ?? -1)) {
      setRaceStartPhase(desiredPhase);
    }
    // Show green for at least 700 ms on a device that resumes late, while
    // preserving the normal one-second green window when frames are healthy.
    const greenVisibleFor = now - multiplayerGreenShownAt;
    if (elapsed >= 3000 && multiplayerCountdownPhase === "green" && greenVisibleFor >= 700) {
      multiplayerCountdownActive = false;
      if (raceStartOverlay) raceStartOverlay.hidden = true;
      if (raceLapPanel) raceLapPanel.hidden = !raceTrackingActive;
    }
  }
  function enterMultiplayerGrid() {
    if (currentExperience !== "multiplayer" || !mpClient?.room || !mpClient.gameStarted) return false;
    if (!multiplayerGridPrepared) {
      multiplayerGridStartPending = true;
      return false;
    }
    if (appShell.classList.contains("mp-grid-prestart") || appShell.classList.contains("mp-grid-race-started")) return true;
    multiplayerGridStartPending = false;
    mpClient.setWorldReady(true);
    appShell.classList.remove("mp-lobby-active");
    appShell.classList.add("mp-grid-active", "mp-grid-prestart");
    appShell.classList.remove("dock-collapsed", "mp-grid-race-started");
    openMultiplayerPanel(false);
    setMultiplayerView("lobby");
    if (mpStartGameButton) mpStartGameButton.hidden = true;
    if (mpReadyButton) {
      mpReadyButton.hidden = false;
      mpReadyButton.disabled = true;
    }
    if (mpLobbyKicker) mpLobbyKicker.textContent = "RACE GRID";
    if (mpLobbyTitle) mpLobbyTitle.textContent = "Prepare your car.";
    if (mpLobbySubtitle) mpLobbySubtitle.textContent = "Start your engine, then press Ready when you are set. Cars stay locked until green.";
    if (raceLapTotal) raceLapTotal.textContent = String(multiplayerRaceLapCount);
    renderMultiplayerStats();
    renderMultiplayerRoster();
    renderControlUI();
    renderMultiplayerStatus("Game started by the host. Start your engine and get ready on the grid.");
    requestAnimationFrame(() => resize());
    return true;
  }
  async function beginMultiplayerCountdown(config = {}) {
    if (currentExperience !== "multiplayer" || !mpClient?.room || multiplayerCountdownActive || multiplayerRaceStarted) return;
    multiplayerStartInProgress = true;
    try {
      // Apply the selected Custom / Random vehicle setup at the official
      // session start, not merely when the player first joins the lobby.
      // The room code yields the same deterministic Random profile for peers
      // choosing the same vehicle in this room.
      applySessionVehiclePhysicsSetup(`multiplayer:${mpRoomCode?.value || mpClient.room?.code || "room"}`);
      multiplayerRaceLapCount = Math.max(1, Math.min(20, Math.round(Number(config.laps || multiplayerRaceLapCount || 3))));
      captureMultiplayerRaceParticipants(config.participants || []);
      multiplayerGridLocked = true;
      multiplayerRaceFinished = false;
      multiplayerRaceStarted = false;
      multiplayerCountdownActive = true;
      multiplayerCountdownPhase = "";
      multiplayerGreenShownAt = 0;
      const hostScheduledStartAt = Number(config.startAt);
      const mappedStartAt = Number.isFinite(hostScheduledStartAt)
        ? mpClient?.getLocalTimeForHostTimestamp?.(hostScheduledStartAt)
        : Date.now();
      const scheduledStartAt = Number.isFinite(mappedStartAt) ? mappedStartAt : hostScheduledStartAt;
      const startDelay = Number.isFinite(scheduledStartAt) ? Math.max(0, Math.min(5000, scheduledStartAt - Date.now())) : 0;
      multiplayerCountdownStartedAt = performance.now() + startDelay;
      if (mpReadyButton) {
        mpReadyButton.disabled = true;
        mpReadyButton.textContent = "ALL DRIVERS READY";
      }
      appShell.classList.remove("mp-grid-active", "mp-lobby-active");
      openMultiplayerPanel(false);
      if (raceStartOverlay) raceStartOverlay.hidden = startDelay > 0;
      if (!startDelay) setRaceStartPhase("red");
      renderMultiplayerStatus(`Race starting · ${multiplayerRaceLapCount} lap${multiplayerRaceLapCount === 1 ? "" : "s"}.`);
      if (!document.fullscreenElement && appShell.requestFullscreen) {
        try {
          await appShell.requestFullscreen();
          drivingModeOwnsFullscreen = true;
        } catch (_) {
          drivingModeOwnsFullscreen = false;
        }
      }
      requestAnimationFrame(() => resize());
    } finally {
      multiplayerStartInProgress = false;
    }
  }
  function updateRaceLapHUD() {
    if (!raceLapPanel || !raceTrackGeometry || !mpClient?.room) return;
    const trackLength = Math.max(1, Number(raceTrackGeometry.length) || 1);
    const startFinishProgress = (Number(raceProgressTracker?.startProgressM) || 0) + raceProgressDistance;
    const completedLaps = clamp(Math.floor(Math.max(0, startFinishProgress) / trackLength), 0, multiplayerRaceLapCount);
    const currentLap = Math.min(multiplayerRaceLapCount, completedLaps + 1);
    if (raceLapNumber) raceLapNumber.textContent = String(currentLap);
    if (raceLapTotal) raceLapTotal.textContent = String(multiplayerRaceLapCount);
    raceLapPanel.hidden = !multiplayerRaceStarted;
  }
  async function startMultiplayer(isHost) {
    if (currentExperience !== "multiplayer") return;
    if (!loaded || !scene) {
      renderMultiplayerStatus("Please wait until the car finishes loading, then try again.");
      return;
    }
    const name = normalizeMultiplayerName(document.getElementById("mpPlayerName")?.value);
    if (mpPlayerNameInput) mpPlayerNameInput.value = name;
    const code = isHost ? null : mpRoomCode?.value || "";
    const turnUrlsRaw = document.getElementById("mpTurnUrls")?.value || "";
    const turnUrls = turnUrlsRaw.split(/[\s,;]+/).map((value) => value.trim()).filter(Boolean);
    const turnUsername = document.getElementById("mpTurnUser")?.value?.trim() || "";
    const turnCredential = document.getElementById("mpTurnCredential")?.value || "";
    if (turnUrls.length && (turnUsername && !turnCredential || turnCredential && !turnUsername)) {
      renderMultiplayerStatus("Enter both TURN username and credential, or leave both blank if your TURN server does not require them.");
      return;
    }
    if (!isHost && String(code).replace(/[^a-z0-9]/gi, "").length < 6) {
      renderMultiplayerStatus("Enter a valid room code with at least 6 letters or numbers.");
      mpRoomCode?.focus();
      return;
    }
    let roomWorldConfig = null;
    if (isHost) {
      const lengthKm = Number(mpRandomTrackLength?.value || 5);
      if (!Number.isInteger(lengthKm) || lengthKm < 1 || lengthKm > 20) {
        renderMultiplayerStatus("Choose a circuit length between 1 km and 20 km.");
        return;
      }
      const laps = Number(mpLapCount?.value || 3);
      if (!Number.isInteger(laps) || laps < 1 || laps > 20) {
        renderMultiplayerStatus("Choose a race length between 1 and 20 laps.");
        return;
      }
      roomWorldConfig = {
        protocol: 4,
        mapChoice: "random",
        lengthKm,
        laps,
        seed: createMultiplayerWorldSeed(),
        layoutHash: null
      };
      setMultiplayerWorldRole("host");
      if (mpRandomTrackLength) mpRandomTrackLength.disabled = true;
    } else {
      setMultiplayerWorldRole("join");
      renderMultiplayerStatus("Connecting to the room. The host's track will load automatically.");
    }
    multiplayerGridPrepared = false;
    multiplayerGridStartPending = false;
    const createButton = document.getElementById("mpCreateRoom");
    const joinButton = document.getElementById("mpJoinRoom");
    if (createButton) createButton.disabled = true;
    if (joinButton) joinButton.disabled = true;
    try {
      const ClientClass = await loadMultiplayerClientClass();
      if (currentExperience !== "multiplayer") return;
      const roomCode = isHost ? ClientClass.createRoomCode() : code;
      if (isHost && mpDisplayCode) mpDisplayCode.textContent = roomCode;
      if (!mpClient) {
        mpClient = new ClientClass({
          onStatus: renderMultiplayerStatus,
          onStats: renderMultiplayerStats,
          onProfiles: (profiles, selfId) => {
            syncRemoteProfiles(profiles, selfId);
            rememberMultiplayerRaceProfiles(profiles);
            renderMultiplayerStats();
          },
          onGameStart: () => { enterMultiplayerGrid(); },
          onGameAlreadyStarted: ({ message } = {}) => renderMultiplayerStatus(message || "This room has already started. Please join a new room."),
          onHostLeft: ({ raceInProgress } = {}) => {
            if (raceInProgress) {
              renderMultiplayerStatus("The host disconnected after the countdown. Continue racing; the host will appear as DNF unless their finish was already recorded.");
              return;
            }
            multiplayerGridLocked = true;
            multiplayerCountdownActive = false;
            multiplayerRaceStarted = false;
            multiplayerRaceFinished = false;
            multiplayerCountdownPhase = "";
            multiplayerGreenShownAt = 0;
            raceCameraTransition = null;
            if (orbit) orbit.enabled = true;
            if (raceStartOverlay) raceStartOverlay.hidden = true;
            if (raceLapPanel) raceLapPanel.hidden = true;
            appShell.classList.remove("mp-grid-active", "mp-grid-prestart", "mp-grid-race-started");
            appShell.classList.add("mp-lobby-active");
            openMultiplayerPanel(true);
            setMultiplayerView("lobby");
            if (mpStartGameButton) mpStartGameButton.hidden = true;
            if (mpReadyButton) mpReadyButton.hidden = true;
            if (mpLobbyKicker) mpLobbyKicker.textContent = "ROOM CLOSED";
            if (mpLobbyTitle) mpLobbyTitle.textContent = "The host left the room.";
            if (mpLobbySubtitle) mpLobbySubtitle.textContent = "The race was cancelled before the countdown. Leave this room and create or join another room.";
            renderMultiplayerStats();
            renderMultiplayerRoster();
          },
          onCountdown: (config) => { void beginMultiplayerCountdown(config); }
        });
      }
      if (isHost) {
        const label = `the shared ${roomWorldConfig.lengthKm} km generated circuit`;
        renderMultiplayerStatus(`Preparing ${label} before creating the room…`);
        roomWorldConfig = await prepareMultiplayerWorld(roomWorldConfig);
        if (currentExperience !== "multiplayer") return;
      }
      const connected = await mpClient.connect({
        code: roomCode,
        isHost,
        name,
        modelId: activeModelId || carSelector.value,
        worldConfig: roomWorldConfig,
        lapCount: Number(roomWorldConfig?.laps || mpLapCount?.value || 3),
        turn: turnUrls.length ? { urls: turnUrls, username: turnUsername, credential: turnCredential } : null
      });
      if (currentExperience !== "multiplayer") return;
      if (mpClient.joinRejected) throw new Error("This room has already started. Leave this room and join the next race.");
      if (!isHost) {
        const peerDeadline = Date.now() + 15e3;
        while (currentExperience === "multiplayer" && Date.now() < peerDeadline && mpClient.getStats().peerCount === 0) {
          await new Promise((resolve) => setTimeout(resolve, 250));
        }
        if (currentExperience !== "multiplayer") return;
        if (mpClient.getStats().peerCount === 0) {
          throw new Error("No active room host found. Check the room code and make sure the host has created the room.");
        }
        renderMultiplayerStatus("Host found. Receiving the shared track settings…");
        const receivedWorldConfig = await mpClient.requestWorldConfig(25e3);
        if (currentExperience !== "multiplayer") return;
        if (mpClient.joinRejected) throw new Error("This room has already started. Leave this room and join the next race.");
        renderMultiplayerStatus("Building the host's track on this device…");
        await prepareMultiplayerWorld(receivedWorldConfig);
        if (currentExperience !== "multiplayer") return;
        if (mpClient.joinRejected) throw new Error("This room has already started. Leave this room and join the next race.");
      }
      mpClient.setWorldReady(false);
      mpRoomCode.value = connected.code;
      if (mpDisplayCode) mpDisplayCode.textContent = connected.code;
      renderMultiplayerStatus(isHost ? "Assigning the host starting position…" : "Receiving your unique starting position from the host…");
      multiplayerSpawnSlot = await mpClient.requestSpawnSlot();
      if (currentExperience !== "multiplayer") return;
      mpClient.setSpawnSlot(multiplayerSpawnSlot);
      resetCar();
      refreshLocalMultiplayerNameTag();
      resetCameraBehindCar();
      setChase(true);
      const activeWorldConfig = isHost ? mpClient.worldConfig : mpClient.receivedWorldConfig;
      multiplayerRaceLapCount = Number(activeWorldConfig?.laps || 3);
      multiplayerGridLocked = true;
      multiplayerCountdownActive = false;
      multiplayerRaceStarted = false;
      multiplayerRaceFinished = false;
      multiplayerCountdownPhase = "";
      multiplayerGreenShownAt = 0;
      raceCameraTransition = null;
      raceTrackingActive = false;
      if (raceLapPanel) raceLapPanel.hidden = true;
      if (raceStartOverlay) raceStartOverlay.hidden = true;
      // Joining the room is a distinct lobby phase. The host must explicitly
      // start the game; only then do all drivers enter the compact race grid.
      mpClient.setWorldReady(false);
      appShell.classList.remove("mp-grid-active", "mp-grid-prestart", "mp-grid-race-started");
      appShell.classList.add("mp-lobby-active");
      appShell.classList.remove("dock-collapsed");
      openMultiplayerPanel(true);
      setMultiplayerView("lobby");
      if (mpStartGameButton) mpStartGameButton.hidden = !isHost;
      if (mpReadyButton) {
        mpReadyButton.hidden = true;
        mpReadyButton.disabled = true;
      }
      if (mpLobbyKicker) mpLobbyKicker.textContent = isHost ? "HOST LOBBY" : "ROOM LOBBY";
      if (mpLobbyTitle) mpLobbyTitle.textContent = isHost ? "Your room is open." : "You joined the room.";
      if (mpLobbySubtitle) mpLobbySubtitle.textContent = isHost
        ? "Share the room code. Start Game becomes available after every driver has loaded and spawned."
        : "Wait for the host to start the game. Your car will move to the starting grid after the host begins.";
      if (mpRaceConfigLine) mpRaceConfigLine.textContent = `Generated circuit · ${activeWorldConfig.lengthKm} km · ${multiplayerRaceLapCount} lap${multiplayerRaceLapCount === 1 ? "" : "s"}`;
      if (raceLapTotal) raceLapTotal.textContent = String(multiplayerRaceLapCount);
      multiplayerGridPrepared = true;
      renderMultiplayerStats();
      renderMultiplayerRoster();
      renderControlUI();
      const worldLabel = `Generated circuit · ${activeWorldConfig.lengthKm} km · ${multiplayerRaceLapCount} lap${multiplayerRaceLapCount === 1 ? "" : "s"}`;
      renderMultiplayerStatus(isHost
        ? `Room ${connected.code} created · ${worldLabel}. Share the code and press Start Game when all drivers are ready.`
        : `Joined room ${connected.code} · ${worldLabel}. Waiting for the host to start the game.`);
      if (mpClient.gameStarted || multiplayerGridStartPending) enterMultiplayerGrid();
    } catch (error) {
      if (currentExperience !== "multiplayer") return;
      console.error("Multiplayer setup failed:", error);
      if (mpClient?.setWorldReady) mpClient.setWorldReady(false);
      if (mpClient?.room) {
        try {
          await mpClient.disconnect();
        } catch (_) {
        }
      }
      multiplayerSpawnSlot = -1;
      hideMultiplayerWorldProgress();
      appShell.classList.remove("mp-grid-active", "mp-grid-prestart", "mp-grid-race-started");
      setMultiplayerWorldRole("host");
      if (mpRandomTrackLength) mpRandomTrackLength.disabled = false;
      if (createButton) createButton.disabled = false;
      if (joinButton) joinButton.disabled = false;
      setMultiplayerView(isHost ? "create" : "join");
      renderMultiplayerStatus(error?.message || "Could not prepare the multiplayer room.");
    }
  }
  const urlRoomCode = new URLSearchParams(location.search).get("room");
  if (urlRoomCode && mpRoomCode) mpRoomCode.value = urlRoomCode.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 16);
  multiplayerToggle?.addEventListener(
    "click",
    () => {
      if (currentExperience === "multiplayer") openMultiplayerPanel();
    }
  );
  multiplayerClose?.addEventListener("click", () => {
    if (appShell.classList.contains("mp-lobby-active")) returnToModeMenu();
    else openMultiplayerPanel(false);
  });
  document.getElementById("mpShowCreate")?.addEventListener("click", () => {
    setMultiplayerView("create");
    renderMultiplayerStatus("Choose a circuit length, then create your room.");
  });
  document.getElementById("mpShowJoin")?.addEventListener("click", () => {
    setMultiplayerView("join");
    renderMultiplayerStatus("Enter the room code shared by the host.");
    requestAnimationFrame(() => mpRoomCode?.focus({ preventScroll: true }));
  });
  document.getElementById("mpCreateBack")?.addEventListener("click", () => {
    setMultiplayerView("options");
    renderMultiplayerStatus("Choose Create room or Join room to continue.");
  });
  document.getElementById("mpJoinBack")?.addEventListener("click", () => {
    setMultiplayerView("options");
    renderMultiplayerStatus("Choose Create room or Join room to continue.");
  });
  document.getElementById("mpCreateRoom")?.addEventListener("click", () => startMultiplayer(true));
  document.getElementById("mpJoinRoom")?.addEventListener("click", () => startMultiplayer(false));
  mpStartGameButton?.addEventListener("click", () => {
    if (!mpClient?.isHost || !mpClient.room || !multiplayerGridPrepared) return;
    if (!mpClient.startGame()) {
      renderMultiplayerStats();
      return;
    }
    renderMultiplayerStats();
    renderMultiplayerRoster();
  });
  mpReadyButton?.addEventListener("click", () => {
    toggleLocalMultiplayerReady();
    renderControlUI();
  });
  mpRaceResultsButton?.addEventListener("click", () => {
    if (!multiplayerRaceResultsComplete || !mpRaceResultsOverlay) return;
    mpRaceResultsOverlay.hidden = false;
    mpRaceResultsButton.setAttribute("aria-expanded", "true");
  });
  mpRaceResultsClose?.addEventListener("click", () => {
    if (mpRaceResultsOverlay) mpRaceResultsOverlay.hidden = true;
    mpRaceResultsButton?.setAttribute("aria-expanded", "false");
  });
  document.getElementById("mpLeaveRoom")?.addEventListener(
    "click",
    async () => {
      multiplayerStartInProgress = false;
      stopMultiplayerRaceTracking();
      multiplayerGridLocked = false;
      multiplayerGridPrepared = false;
      multiplayerGridStartPending = false;
      multiplayerCountdownActive = false;
      multiplayerRaceStarted = false;
      multiplayerRaceFinished = false;
      multiplayerCountdownPhase = "";
      multiplayerGreenShownAt = 0;
      raceCameraTransition = null;
      if (orbit) orbit.enabled = true;
      appShell.classList.remove("mp-grid-active", "mp-grid-prestart", "mp-grid-race-started", "mp-lobby-active");
      if (raceStartOverlay) raceStartOverlay.hidden = true;
      if (raceLapPanel) raceLapPanel.hidden = true;
      await mpClient?.disconnect();
      for (const userId of [...remoteCarViews.keys()]) removeRemoteCar(userId);
      remoteProfiles = {};
      removeLocalMultiplayerNameTag();
      multiplayerSpawnSlot = -1;
      if (mpClient?.setWorldReady) mpClient.setWorldReady(false);
      setMultiplayerWorldRole("host");
      if (mpRandomTrackLength) mpRandomTrackLength.disabled = false;
      hideMultiplayerWorldProgress();
      resetCar();
      if (mpDisplayCode) mpDisplayCode.textContent = "---------";
        setMultiplayerView("options");
      renderMultiplayerStatus("You left the room. Create a new room or join another session.");
      renderMultiplayerStats();
      if (currentExperience === "multiplayer") {
        appShell.classList.add("mp-lobby-active");
        openMultiplayerPanel(true);
        if (drivingModeOwnsFullscreen && document.fullscreenElement === appShell) {
          try {
            await document.exitFullscreen();
          } catch (_) {
          }
          drivingModeOwnsFullscreen = false;
        }
      }
      const createButton = document.getElementById("mpCreateRoom");
      const joinButton = document.getElementById("mpJoinRoom");
      if (createButton) createButton.disabled = false;
      if (joinButton) joinButton.disabled = false;
    }
  );
  document.getElementById("mpCopyInvite")?.addEventListener("click", async () => {
    if (!mpClient?.room || !mpClient.roomCode) return;
    try {
      await navigator.clipboard.writeText(mpClient.roomCode);
      renderMultiplayerStatus("Room code copied. Send it to the other drivers.");
    } catch (_) {
      if (mpDisplayCode) {
        const selection = window.getSelection?.();
        const range = document.createRange();
        range.selectNodeContents(mpDisplayCode);
        selection?.removeAllRanges();
        selection?.addRange(range);
        renderMultiplayerStatus("Clipboard is unavailable. Select and copy the room code above.");
      }
    }
  });
  mpRoomCode?.addEventListener(
    "input",
    () => {
      mpRoomCode.value = mpRoomCode.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 16);
    }
  );
  mpRoomCode?.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      document.getElementById("mpJoinRoom")?.click();
    }
  });
  document.getElementById("tiltSteering")?.addEventListener("click", toggleTiltSteering);
  const mpPlayerNameInput = document.getElementById("mpPlayerName");
  if (mpPlayerNameInput) {
    try {
      const savedName = localStorage.getItem("fp-multiplayer-driver-name");
      if (savedName) mpPlayerNameInput.value = normalizeMultiplayerName(savedName);
    } catch (_) {
      // Private browsing or storage restrictions should not prevent multiplayer.
    }
    mpPlayerNameInput.addEventListener("input", () => {
      const value = normalizeMultiplayerName(mpPlayerNameInput.value);
      try { localStorage.setItem("fp-multiplayer-driver-name", value); } catch (_) {}
    });
    mpPlayerNameInput.addEventListener("change", () => {
      const name = normalizeMultiplayerName(mpPlayerNameInput.value);
      mpPlayerNameInput.value = name;
      try { localStorage.setItem("fp-multiplayer-driver-name", name); } catch (_) {}
      if (mpClient?.room) {
        mpClient.updateProfile({ name, modelId: activeModelId });
        refreshLocalMultiplayerNameTag();
        renderMultiplayerRoster();
      }
    });
    mpPlayerNameInput.addEventListener("keydown", (event) => {
      if (event.key === "Enter") mpPlayerNameInput.blur();
    });
  }
  // Mobile browsers can cancel one touch pointer when a second finger presses
  // a button with a different touch-action. Handle the start/ready action on
  // the button's own touch pointer-down, while the clutch pointer is still held.
  // The click fallback remains for mouse, keyboard activation and older browsers.
  let lastMobileStartActionAt = 0;
  function performStartEngineDriveAction() {
    if (isMultiplayerGridPreparation() && engineRunning && !engineStarting && !engineStalled) {
      toggleLocalMultiplayerReady();
      renderControlUI();
      return;
    }
    requestEngineStart();
  }
  function bindMobileStartAction(button, action) {
    if (!button) return;
    button.addEventListener("pointerdown", (event) => {
      if (event.pointerType !== "touch" && event.pointerType !== "pen") return;
      event.preventDefault();
      lastMobileStartActionAt = performance.now();
      action();
    }, { passive: false });
    button.addEventListener("touchstart", (event) => {
      if ("PointerEvent" in window) return;
      event.preventDefault();
      lastMobileStartActionAt = performance.now();
      action();
    }, { passive: false });
  }
  bindMobileStartAction(startEngineButton, requestEngineStart);
  bindMobileStartAction(startEngineDriveButton, performStartEngineDriveAction);
  startEngineButton.addEventListener("click", () => {
    if (performance.now() - lastMobileStartActionAt < 800) return;
    requestEngineStart();
  });
  startEngineDriveButton.addEventListener("click", () => {
    if (performance.now() - lastMobileStartActionAt < 800) return;
    performStartEngineDriveAction();
  });
  document.querySelectorAll("[data-game-mode]").forEach((button) => button.addEventListener("click", () => {
    if (currentExperience !== "menu") return;
    if (button.dataset.gameMode === "open-world") {
      showOpenWorldPicker();
      return;
    }
    setExperienceMode(button.dataset.gameMode);
  }));
  document.getElementById("worldPickerBack")?.addEventListener("click", hideOpenWorldPicker);
  function updateSoloAiSetupAvailability() {
    // AI opponents are available in every generated solo mode. Keep the count
    // editable in the default Free Drive selection; difficulty only applies
    // when at least one opponent is enabled.
    if (soloAiCountControl) soloAiCountControl.disabled = false;
    if (soloAiDifficultyControl) soloAiDifficultyControl.disabled = Number(soloAiCountControl?.value || 0) === 0;
    const hint = document.getElementById("soloRaceSetupHint");
    if (hint) {
      const mode = soloRaceModeControl?.value || "free-drive";
      const count = clamp(Math.round(Number(soloAiCountControl?.value) || 0), 0, 6);
      const modeLabel = mode.replaceAll("-", " ");
      if (count === 0) {
        hint.textContent = `${modeLabel}: no AI opponents selected. Choose 1–6 to add visible AI cars to this solo circuit.`;
      } else if (mode === "free-drive") {
        hint.textContent = `${count} AI opponent${count === 1 ? "" : "s"} will start immediately and circulate continuously around the generated circuit.`;
      } else if (mode === "practice") {
        hint.textContent = `${count} AI opponent${count === 1 ? "" : "s"} will start on the green light and keep circulating while you practise.`;
      } else {
        hint.textContent = `${count} AI opponent${count === 1 ? "" : "s"} will line up with you and start on the green light.`;
      }
    }
  }
  soloRaceModeControl?.addEventListener("change", () => {
    const mode = soloRaceModeControl.value;
    if (soloRaceLapsControl) soloRaceLapsControl.disabled = mode === "free-drive" || mode === "practice" || mode === "hot-lap-challenge";
    if (soloRaceLapsControl && mode === "hot-lap-challenge") soloRaceLapsControl.value = "1";
    updateSoloAiSetupAvailability();
  });
  soloAiCountControl?.addEventListener("change", () => {
    try { localStorage.setItem("fp-solo-ai-count-v1", soloAiCountControl.value); } catch (_) {}
    updateSoloAiSetupAvailability();
  });
  soloAiDifficultyControl?.addEventListener("change", () => {
    try { localStorage.setItem("fp-solo-ai-difficulty-v1", soloAiDifficultyControl.value); } catch (_) {}
  });
  try {
    const storedCount = localStorage.getItem("fp-solo-ai-count-v1");
    const storedDifficulty = localStorage.getItem("fp-solo-ai-difficulty-v1");
    if (storedCount && soloAiCountControl && /^\d$/.test(storedCount) && Number(storedCount) >= 0 && Number(storedCount) <= 6) soloAiCountControl.value = storedCount;
    if (storedDifficulty && soloAiDifficultyControl && ["easy", "normal", "hard", "professional"].includes(storedDifficulty)) soloAiDifficultyControl.value = storedDifficulty;
  } catch (_) {}
  updateSoloAiSetupAvailability();
  soloGhostToggle?.addEventListener("click", () => setSoloGhostEnabled(!soloRaceSession?.ghostEnabled));
  soloGhostEnabledControl?.addEventListener("change", () => {
    try { localStorage.setItem("fp-solo-ghost-enabled-v1", soloGhostEnabledControl.checked ? "1" : "0"); } catch (_) {}
  });
  try {
    const savedGhostPreference = localStorage.getItem("fp-solo-ghost-enabled-v1");
    if (savedGhostPreference !== null && soloGhostEnabledControl) soloGhostEnabledControl.checked = savedGhostPreference !== "0";
  } catch (_) {}
  document.getElementById("generateRandomWorld")?.addEventListener("click", () => {
    const lengthKm = Number(randomTrackLength?.value || 5);
    if (!Number.isInteger(lengthKm) || lengthKm < 1 || lengthKm > 20) {
      if (worldPickerError) {
        worldPickerError.textContent = "Choose a track length between 1 km and 20 km.";
        worldPickerError.hidden = false;
      }
      return;
    }
    const raceMode = soloRaceModeControl?.value || "free-drive";
    const lapCount = Number(soloRaceLapsControl?.value || 3);
    const seedText = String(soloTrackSeedControl?.value || "").trim();
    const seed = seedText === "" ? undefined : Number(seedText);
    if (seed !== undefined && (!Number.isInteger(seed) || seed < 1 || seed > 0xffffffff)) {
      if (worldPickerError) {
        worldPickerError.textContent = "Circuit seed must be an integer between 1 and 4,294,967,295.";
        worldPickerError.hidden = false;
      }
      return;
    }
    const ghostEnabled = soloGhostEnabledControl?.checked !== false;
    const aiCount = clamp(Math.round(Number(soloAiCountControl?.value) || 0), 0, 6);
    const aiDifficulty = soloAiDifficultyControl?.value || "normal";
    setExperienceMode("open-world", { lengthKm, raceMode, lapCount, seed, ghostEnabled, aiCount, aiDifficulty });
  });
  returnHomeButton?.addEventListener("click", returnToModeMenu);
  document.getElementById("soundBtn").addEventListener("click", () => SND.toggle());
  try {
    headlightsEnabled = localStorage.getItem("fp-headlights-enabled-v1") === "1";
    wipersEnabled = localStorage.getItem("fp-wipers-enabled-v1") === "1";
  } catch (_) {
    headlightsEnabled = false;
    wipersEnabled = false;
  }
  headlightsButton?.addEventListener("click", () => {
    headlightsEnabled = !headlightsEnabled;
    try { localStorage.setItem("fp-headlights-enabled-v1", headlightsEnabled ? "1" : "0"); } catch (_) {}
    updateVehicleLighting();
    syncVehicleSystemsButtons();
  });
  wipersButton?.addEventListener("click", () => {
    if (activeModelId !== "porsche992" || !vehicleWiperPivot) return;
    wipersEnabled = !wipersEnabled;
    try { localStorage.setItem("fp-wipers-enabled-v1", wipersEnabled ? "1" : "0"); } catch (_) {}
    syncVehicleSystemsButtons();
  });
  syncVehicleSystemsButtons();
  /*  ===================== COCKPIT VIEW (LaFerrari) ===================== */
  let cockpit = null;
  const COCKPIT_EYE = new THREE.Vector3(-0.31, 0.885, -0.03);
  const WHEEL_CENTER = new THREE.Vector3(-0.31, 0.652, -0.445);
  const WHEEL_AXIS = new THREE.Vector3(0, 0.353, 0.936).normalize();
  const WHEEL_RADIUS = 0.165, WHEEL_BACK = -0.05, WHEEL_FRONT = 0.07;
  const CLUSTER_BOX = new THREE.Box3(new THREE.Vector3(-0.47, 0.6, -0.835), new THREE.Vector3(-0.14, 0.745, -0.775));
  const CLUSTER_CENTER = new THREE.Vector3(-0.3065, 0.672, -0.7955);
  const CLUSTER_SIZE = {
    w: 0.272,
    h: 0.096
  };
  // The cockpit steering input is hit-tested against the actual steering-wheel
  // meshes in the loaded car model. The ray is rebuilt from the live camera on
  // every press, so moving the driver's view never leaves a stale screen-space
  // hitbox behind.
  const cockpitSteeringRaycaster = new THREE.Raycaster();
  const cockpitSteeringNdc = new THREE.Vector2();
  const cockpitSteeringPlane = new THREE.Plane();
  const cockpitSteeringCenter = new THREE.Vector3();
  const cockpitSteeringAxisWorld = new THREE.Vector3();
  const cockpitSteeringRightWorld = new THREE.Vector3();
  const cockpitSteeringDownWorld = new THREE.Vector3();
  const cockpitSteeringPoint = new THREE.Vector3();
  const cockpitSteeringOffset = new THREE.Vector3();
  const cockpitSteeringParentQuaternion = new THREE.Quaternion();
  let cockpitSteeringDrag = null;
  function isDescendantOf(object, ancestor) {
    for (let node = object; node; node = node.parent) {
      if (node === ancestor) return true;
    }
    return false;
  }
  function isVisibleInModelTree(object, treeRoot) {
    for (let node = object; node; node = node.parent) {
      if (!node.visible) return false;
      if (node === treeRoot) return true;
    }
    return false;
  }
  function cockpitSteeringPointerHit(clientX, clientY) {
    if (!cockpit?.steeringHitRoot || !cockpit.steeringPivot || !camera) return null;
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    cockpitSteeringNdc.set(
      (clientX - rect.left) / rect.width * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1
    );
    cockpitSteeringRaycaster.setFromCamera(cockpitSteeringNdc, camera);
    const pivot = cockpit.steeringPivot;
    const parent = pivot.parent || cockpit.root;
    parent.updateWorldMatrix(true, false);
    pivot.updateWorldMatrix(true, false);
    pivot.getWorldPosition(cockpitSteeringCenter);
    parent.getWorldQuaternion(cockpitSteeringParentQuaternion);
    cockpitSteeringAxisWorld.copy(cockpit.steeringAxis || WHEEL_AXIS).applyQuaternion(cockpitSteeringParentQuaternion).normalize();
    cockpitSteeringPlane.setFromNormalAndCoplanarPoint(
      cockpitSteeringAxisWorld,
      cockpitSteeringCenter
    );
    if (!cockpitSteeringRaycaster.ray.intersectPlane(cockpitSteeringPlane, cockpitSteeringPoint)) {
      return null;
    }
    cockpitSteeringOffset.copy(cockpitSteeringPoint).sub(cockpitSteeringCenter);
    cockpitSteeringOffset.addScaledVector(
      cockpitSteeringAxisWorld,
      -cockpitSteeringOffset.dot(cockpitSteeringAxisWorld)
    );
    // The model's local +X axis is the horizontal diameter of both wheel rigs.
    // The second basis vector is derived from the real wheel axle so the hit
    // angle stays correct for the different Ferrari/Porsche steering columns.
    cockpitSteeringRightWorld.set(1, 0, 0).applyQuaternion(cockpitSteeringParentQuaternion).normalize();
    cockpitSteeringDownWorld.crossVectors(cockpitSteeringAxisWorld, cockpitSteeringRightWorld).negate().normalize();
    const radius = cockpitSteeringOffset.length();
    if (radius < 1e-4) return null;
    return {
      angle: Math.atan2(
        cockpitSteeringOffset.dot(cockpitSteeringDownWorld),
        cockpitSteeringOffset.dot(cockpitSteeringRightWorld)
      ),
      radius,
      distance: cockpitSteeringRaycaster.ray.origin.distanceTo(cockpitSteeringPoint)
    };
  }
  function cockpitSteeringPointerAngle(clientX, clientY) {
    return cockpitSteeringPointerHit(clientX, clientY)?.angle ?? null;
  }
  function beginCockpitSteering(event) {
    if (!cockpit?.active || !cockpit.steeringHitRoot || !cockpit.steeringPivot) return false;
    if (steeringPointerId !== null && steeringPointerId !== -1) return false;
    if (event.pointerType === "mouse" && event.button !== 0) return false;
    let angle = null;
    if (cockpit.modelId === "laferrari") {
      const pointerHit = cockpitSteeringPointerHit(event.clientX, event.clientY);
      if (!pointerHit) return false;
      // Ferrari's extracted wheel contains small triangle gaps, especially on
      // the left rim. Use a camera-projected annular 3D hit area around the real
      // wheel instead of requiring the very first triangle hit to be wheel mesh.
      // This remains in wheel space, so it follows every saved/live camera angle.
      const innerRadius = cockpit.steeringHitInnerRadius || 0.065;
      const outerRadius = cockpit.steeringHitOuterRadius || 0.225;
      if (pointerHit.radius < innerRadius || pointerHit.radius > outerRadius) return false;
      const hits = cockpitSteeringRaycaster.intersectObject(cockpit.root, true);
      const blockingHit = hits.find(
        (hit) => isVisibleInModelTree(hit.object, cockpit.root) && !isDescendantOf(hit.object, cockpit.steeringHitRoot)
      );
      // Do not steal touches from a cabin part that is actually in front of the
      // wheel plane. Gaps in the rim and geometry behind it remain clickable.
      if (blockingHit && blockingHit.distance < pointerHit.distance - 0.055) return false;
      angle = pointerHit.angle;
    } else {
      // Porsche keeps its original first-visible-triangle hit test unchanged.
      const rect = canvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return false;
      cockpitSteeringNdc.set(
        (event.clientX - rect.left) / rect.width * 2 - 1,
        -((event.clientY - rect.top) / rect.height) * 2 + 1
      );
      cockpitSteeringRaycaster.setFromCamera(cockpitSteeringNdc, camera);
      const hits = cockpitSteeringRaycaster.intersectObject(cockpit.root, true);
      const firstVisibleHit = hits.find((hit) => isVisibleInModelTree(hit.object, cockpit.root));
      if (!firstVisibleHit || !isDescendantOf(firstVisibleHit.object, cockpit.steeringHitRoot)) return false;
      angle = cockpitSteeringPointerAngle(event.clientX, event.clientY);
      if (angle === null) return false;
    }
    if (event.cancelable) event.preventDefault();
    event.stopPropagation();
    steeringPointerId = event.pointerId;
    steeringLastPointerAngle = null;
    cockpitSteeringDrag = { pointerId: event.pointerId, lastAngle: angle };
    try {
      canvas.setPointerCapture(event.pointerId);
    } catch (_) {
    }
    return true;
  }
  function moveCockpitSteeringPointer(clientX, clientY) {
    if (!cockpitSteeringDrag || !cockpit || !cockpit.active) return;
    const nextAngle = cockpitSteeringPointerAngle(clientX, clientY);
    if (nextAngle === null) return;
    let delta = nextAngle - cockpitSteeringDrag.lastAngle;
    if (delta > Math.PI) delta -= Math.PI * 2;
    else if (delta < -Math.PI) delta += Math.PI * 2;
    cockpitSteeringDrag.lastAngle = nextAngle;
    steeringTarget = clamp(
      steeringTarget + THREE.MathUtils.radToDeg(delta),
      -STEERING_WHEEL_LIMIT,
      STEERING_WHEEL_LIMIT
    );
  }
  const cockpitLook = {
    yaw: 0,
    pitch: -0.1,
    pointer: null,
    lastX: 0,
    lastY: 0,
    modelId: null
  };
  const COCKPIT_LOOK_DEFAULTS = {
    laferrari: { yaw: 0, pitch: -0.1 },
    // Raise the Porsche driver's sightline so the road is visible above the dash.
    // The physical eye anchor is also raised in setupCockpit() below.
    porsche992: { yaw: 0, pitch: 0.2 }
  };
  const COCKPIT_LOOK_STORAGE_PREFIX = "fp-cockpit-camera-v1:";
  const _cqA = new THREE.Quaternion(), _cqB = new THREE.Quaternion(), _cEuler = new THREE.Euler(0, 0, 0, "YXZ");
  const _cockpitForward = new THREE.Vector3(), _cockpitUp = new THREE.Vector3();
  function cockpitLookStorageKey(modelId = cockpit?.modelId || cockpitLook.modelId) {
    return modelId ? COCKPIT_LOOK_STORAGE_PREFIX + modelId : null;
  }
  function loadCockpitLook(modelId) {
    const defaults = COCKPIT_LOOK_DEFAULTS[modelId] || COCKPIT_LOOK_DEFAULTS.laferrari;
    cockpitLook.modelId = modelId;
    cockpitLook.yaw = defaults.yaw;
    cockpitLook.pitch = defaults.pitch;
    cockpitLook.pointer = null;
    try {
      const saved = JSON.parse(localStorage.getItem(cockpitLookStorageKey(modelId)) || "null");
      if (saved && Number.isFinite(saved.yaw) && Number.isFinite(saved.pitch)) {
        // Migrate both previous Porsche factory defaults. The first sat too low;
        // the second raised the eye too much and pushed the wheel out of view.
        // Keep genuinely customised saved views unchanged.
        const oldPorscheFactoryView = modelId === "porsche992" && Math.abs(saved.yaw) < 2e-3 && (Math.abs(saved.pitch + 0.08) < 2e-3 || Math.abs(saved.pitch - 0.02) < 2e-3 || Math.abs(saved.pitch - 0.075) < 2e-3);
        cockpitLook.yaw = oldPorscheFactoryView ? defaults.yaw : clamp(saved.yaw, -1.95, 1.95);
        cockpitLook.pitch = oldPorscheFactoryView ? defaults.pitch : clamp(saved.pitch, -0.75, 0.62);
      }
    } catch (_) {
    }
  }
  function saveCockpitLook() {
    const key = cockpitLookStorageKey();
    if (!key) return false;
    try {
      localStorage.setItem(key, JSON.stringify({ yaw: cockpitLook.yaw, pitch: cockpitLook.pitch }));
      const statusText = document.getElementById("cockpitViewStatus");
      if (statusText) statusText.textContent = "Cockpit view saved on this device.";
      return true;
    } catch (_) {
      const statusText = document.getElementById("cockpitViewStatus");
      if (statusText) statusText.textContent = "Camera view is active, but this browser blocked saving.";
      return false;
    }
  }
  function resetCockpitLook() {
    const defaults = COCKPIT_LOOK_DEFAULTS[cockpit?.modelId || cockpitLook.modelId] || COCKPIT_LOOK_DEFAULTS.laferrari;
    cockpitLook.yaw = defaults.yaw;
    cockpitLook.pitch = defaults.pitch;
    try {
      const key = cockpitLookStorageKey();
      if (key) localStorage.removeItem(key);
    } catch (_) {
    }
    const statusText = document.getElementById("cockpitViewStatus");
    if (statusText) statusText.textContent = "Optimized default cockpit view restored.";
  }
  function adjustCockpitLook(direction, amount = 0.14) {
    if (!cockpit) return;
    if (direction === "left") cockpitLook.yaw = clamp(cockpitLook.yaw + amount, -1.95, 1.95);
    if (direction === "right") cockpitLook.yaw = clamp(cockpitLook.yaw - amount, -1.95, 1.95);
    if (direction === "up") cockpitLook.pitch = clamp(cockpitLook.pitch + amount * 0.72, -0.75, 0.62);
    if (direction === "down") cockpitLook.pitch = clamp(cockpitLook.pitch - amount * 0.72, -0.75, 0.62);
    saveCockpitLook();
  }
  function setCockpitCameraFov() {
    if (!camera) return;
    // Keep a wide, driver-like horizontal field of view on landscape screens;
    // derive vertical FOV from the viewport so the mirrors and dash stay framed.
    const horizontalFov = THREE.MathUtils.degToRad(124);
    const aspect = Math.max(camera.aspect || 1, 0.35);
    camera.fov = THREE.MathUtils.clamp(
      THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(horizontalFov / 2) / aspect)),
      60,
      112
    );
    camera.updateProjectionMatrix();
  }
  function createPorscheLiveCluster(root, anchorFrame, cameraAnchorInFrame) {
    let displaySurface = null;
    root.traverse((object) => {
      if (!displaySurface && object.isMesh && /DISPLAY_DISPLAY_0/i.test(object.name || "")) displaySurface = object;
    });
    if (!displaySurface) {
      console.warn("Porsche dashboard display mesh was not found; live cockpit telemetry cannot be attached.");
      return null;
    }
    root.updateMatrixWorld(true);
    anchorFrame.updateMatrixWorld(true);
    const displayBounds = new THREE.Box3().setFromObject(displaySurface);
    if (displayBounds.isEmpty()) return null;
    const displaySize = displayBounds.getSize(new THREE.Vector3());
    const displayCenter = displayBounds.getCenter(new THREE.Vector3());
    const cameraWorld = anchorFrame.localToWorld(cameraAnchorInFrame.clone());
    const toCamera = cameraWorld.sub(displayCenter).normalize();
    const displayQuaternion = displaySurface.getWorldQuaternion(new THREE.Quaternion());
    const displayNormal = new THREE.Vector3(0, 0, 1).applyQuaternion(displayQuaternion).normalize();
    const frameQuaternion = anchorFrame.getWorldQuaternion(new THREE.Quaternion());
    const localQuaternion = frameQuaternion.invert().multiply(displayQuaternion);
    // Match the original display's exact mounting angle, then ensure its visible
    // face points toward the driver's eye. Offset toward the eye to avoid z-fighting.
    if (displayNormal.dot(toCamera) < 0) {
      localQuaternion.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI));
    }
    const overlayWorld = displayCenter.addScaledVector(toCamera, 15e-4);
    const localCenter = anchorFrame.worldToLocal(overlayWorld);
    const clusterCanvas = document.createElement("canvas");
    clusterCanvas.width = 1024;
    clusterCanvas.height = 384;
    const tex = new THREE.CanvasTexture(clusterCanvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = isTouchDevice ? 2 : 4;
    const geometry = new THREE.PlaneGeometry(
      Math.max(displaySize.x * 0.94, 0.16),
      Math.max(displaySize.y * 0.88, 0.055)
    );
    const material = new THREE.MeshBasicMaterial({
      map: tex,
      toneMapped: false,
      side: THREE.DoubleSide,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3
    });
    const screen2 = new THREE.Mesh(geometry, material);
    screen2.name = "Porsche_Cockpit_LiveTelemetry";
    screen2.position.copy(localCenter);
    screen2.quaternion.copy(localQuaternion);
    screen2.renderOrder = 5;
    screen2.frustumCulled = false;
    anchorFrame.add(screen2);
    return { canvas: clusterCanvas, ctx: clusterCanvas.getContext("2d"), tex, screen: screen2, key: "" };
  }
  let cockpitMirrorFrame = 0;
  function splitMirrorGeometryIntoComponents(geometry) {
    const position = geometry?.attributes?.position;
    if (!position || position.count < 3) return [];
    const sourceIndex = geometry.index;
    const indexCount = sourceIndex ? sourceIndex.count : position.count;
    if (indexCount < 3) return [];
    const parent = new Int32Array(position.count);
    for (let i = 0; i < parent.length; i++) parent[i] = i;
    const find = (value) => {
      let root = value;
      while (parent[root] !== root) root = parent[root];
      while (parent[value] !== value) {
        const next = parent[value];
        parent[value] = root;
        value = next;
      }
      return root;
    };
    const union = (a, b) => {
      const ra = find(a), rb = find(b);
      if (ra !== rb) parent[ra] = rb;
    };
    const triangles = [];
    for (let i = 0; i + 2 < indexCount; i += 3) {
      const a = sourceIndex ? sourceIndex.getX(i) : i;
      const b = sourceIndex ? sourceIndex.getX(i + 1) : i + 1;
      const c = sourceIndex ? sourceIndex.getX(i + 2) : i + 2;
      triangles.push([a, b, c]);
      union(a, b);
      union(b, c);
    }
    const groups = /* @__PURE__ */ new Map();
    for (const triangle of triangles) {
      const key = find(triangle[0]);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(triangle);
    }
    return [...groups.values()].filter((component) => component.length >= 2);
  }
  function createCockpitMirrorReflectors(root, modelId, eye) {
    if (!root || !eye) return [];
    root.updateWorldMatrix(true, true);
    const sourceMeshes = modelId === "porsche992" ? ["MIRROR_L_MIRROR_0", "MIRROR_R_MIRROR_0", "MIRROR_C_MIRROR_0"].map((name) => root.getObjectByName(name)).filter(Boolean) : modelId === "laferrari" ? ["LaFerrari_int mirror_0", "LaFerrari_side mirrors_0"].map((name) => root.getObjectByName(name)).filter(Boolean) : [];
    const entries = [];
    const mirrors = [];
    const eyeLocal = eye.position.clone();
    for (const source of sourceMeshes) {
      if (!source.isMesh || !source.geometry?.attributes?.position) continue;
      const components = splitMirrorGeometryIntoComponents(source.geometry);
      if (!components.length) continue;
      const position = source.geometry.attributes.position;
      const meshToRoot = new THREE.Matrix4().copy(root.matrixWorld).invert().multiply(source.matrixWorld);
      const rootPoints = new Array(position.count);
      const tempPoint = new THREE.Vector3();
      for (let i = 0; i < position.count; i++) {
        tempPoint.fromBufferAttribute(position, i).applyMatrix4(meshToRoot);
        rootPoints[i] = tempPoint.clone();
      }
      const entry = { source, sourceVisible: source.visible, reflectors: [] };
      components.forEach((triangles, componentIndex) => {
        const used = /* @__PURE__ */ new Set();
        for (const triangle of triangles) for (const index of triangle) used.add(index);
        const center = new THREE.Vector3();
        for (const index of used) center.add(rootPoints[index]);
        center.multiplyScalar(1 / used.size);
        const normal = new THREE.Vector3();
        const edgeA = new THREE.Vector3(), edgeB = new THREE.Vector3(), faceNormal = new THREE.Vector3();
        for (const triangle of triangles) {
          edgeA.copy(rootPoints[triangle[1]]).sub(rootPoints[triangle[0]]);
          edgeB.copy(rootPoints[triangle[2]]).sub(rootPoints[triangle[0]]);
          faceNormal.crossVectors(edgeA, edgeB);
          if (faceNormal.lengthSq() > 1e-12) normal.add(faceNormal);
        }
        if (normal.lengthSq() < 1e-10) return;
        normal.normalize();
        const toEye = eyeLocal.clone().sub(center);
        if (normal.dot(toEye) < 0) normal.negate();
        const axisX = new THREE.Vector3(1, 0, 0);
        axisX.addScaledVector(normal, -axisX.dot(normal));
        if (axisX.lengthSq() < 1e-8) {
          axisX.set(0, 1, 0).addScaledVector(normal, -normal.y);
        }
        axisX.normalize();
        const axisY = new THREE.Vector3().crossVectors(normal, axisX).normalize();
        axisX.crossVectors(axisY, normal).normalize();
        const remap = /* @__PURE__ */ new Map();
        const vertices = [];
        for (const index of used) {
          const local = rootPoints[index].clone().sub(center);
          remap.set(index, vertices.length / 3);
          vertices.push(local.dot(axisX), local.dot(axisY), 0);
        }
        const indices = [];
        let winding = 0;
        for (const triangle of triangles) {
          const a = remap.get(triangle[0]), b = remap.get(triangle[1]), c = remap.get(triangle[2]);
          const ax = vertices[a * 3], ay = vertices[a * 3 + 1];
          const bx = vertices[b * 3], by = vertices[b * 3 + 1];
          const cx = vertices[c * 3], cy = vertices[c * 3 + 1];
          winding += (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
          indices.push(a, b, c);
        }
        if (winding < 0) {
          for (let i = 0; i < indices.length; i += 3) {
            const swap = indices[i + 1];
            indices[i + 1] = indices[i + 2];
            indices[i + 2] = swap;
          }
        }
        const reflectorGeometry = new THREE.BufferGeometry();
        reflectorGeometry.setAttribute("position", new THREE.Float32BufferAttribute(vertices, 3));
        reflectorGeometry.setIndex(indices);
        reflectorGeometry.computeVertexNormals();
        reflectorGeometry.computeBoundingSphere();
        const orientation = new THREE.Matrix4().makeBasis(axisX, axisY, normal);
        const reflector = new Reflector(reflectorGeometry, {
          clipBias: 3e-3,
          textureWidth: isTouchDevice ? 128 : 256,
          textureHeight: isTouchDevice ? 128 : 256,
          color: 16777215
        });
        reflector.name = `Cockpit_${modelId}_Mirror_${source.name}_${componentIndex}`;
        reflector.position.copy(center).addScaledVector(normal, 12e-4);
        reflector.quaternion.setFromRotationMatrix(orientation);
        reflector.visible = false;
        reflector.frustumCulled = false;
        reflector.renderOrder = 6;
        root.add(reflector);
        entry.reflectors.push(reflector);
        mirrors.push(reflector);
      });
      if (entry.reflectors.length) entries.push(entry);
    }
    // Mirror-to-mirror recursion is prevented by hiding the other mirror planes
    // during each capture. Stagger captures so mobile devices render one mirror
    // texture per frame, with each view refreshed every few frames.
    mirrors.forEach((reflector, mirrorIndex) => {
      const renderReflection = reflector.onBeforeRender;
      reflector.onBeforeRender = function(renderer2, scene2, activeCamera) {
        if (!cockpit?.active) return;
        const lastFrame2 = reflector.userData.cockpitMirrorLastFrame ?? -1e4;
        if (cockpitMirrorFrame - lastFrame2 < Math.max(1, mirrors.length)) return;
        reflector.userData.cockpitMirrorLastFrame = cockpitMirrorFrame;
        const previous = mirrors.map((other, index) => index === mirrorIndex ? null : other.visible);
        for (let i = 0; i < mirrors.length; i++) if (i !== mirrorIndex) mirrors[i].visible = false;
        try {
          renderReflection.call(this, renderer2, scene2, activeCamera);
        } finally {
          for (let i = 0; i < mirrors.length; i++) {
            if (i !== mirrorIndex) mirrors[i].visible = previous[i];
          }
        }
      };
    });
    return entries;
  }
  function setCockpitMirrorMode(enabled) {
    for (const entry of cockpit?.mirrorEntries || []) {
      entry.source.visible = enabled ? false : entry.sourceVisible;
      for (const reflector of entry.reflectors) reflector.visible = !!enabled;
    }
  }
  function setupCockpit(root, modelId) {
    cockpit = null;
    if (!root) return;
    /*  Porsche 992 cockpit. Keep the actual steering-wheel mesh on a pivot so
       it follows the same steering input as the front tyres. The GLB's wheel
       axle is angled slightly downwards toward the driver. */
    if (modelId === "porsche992") {
      carPivot?.updateMatrixWorld(true);
      root.updateMatrixWorld(true);
      let wheelNode = root.getObjectByName("STEER_HR");
      if (!wheelNode) {
        root.traverse((object) => {
          if (!wheelNode && /^steer_hr$/i.test(object.name || "")) wheelNode = object;
        });
      }
      let wheelCenter = new THREE.Vector3();
      let wheelBounds = null;
      if (wheelNode) {
        wheelNode.updateWorldMatrix(true, true);
        wheelBounds = new THREE.Box3().setFromObject(wheelNode);
        if (!wheelBounds.isEmpty()) wheelBounds.getCenter(wheelCenter);
        else wheelNode.getWorldPosition(wheelCenter);
      } else {
        const bounds = new THREE.Box3().setFromObject(root);
        bounds.getCenter(wheelCenter);
        wheelCenter.y = bounds.min.y + (bounds.max.y - bounds.min.y) * 0.6;
        wheelCenter.z -= 0.15;
        console.warn("Porsche steering-wheel node was not found; using a fallback cockpit anchor.");
      }
      let steeringPivot = null;
      const steeringAxis = new THREE.Vector3(0, -0.353, 0.936).normalize();
      if (wheelNode && wheelBounds && !wheelBounds.isEmpty()) {
        const originalWorld = wheelNode.matrixWorld.clone();
        const pivotPosition = root.worldToLocal(wheelCenter.clone());
        steeringPivot = new THREE.Group();
        steeringPivot.name = "Porsche_Steering_Wheel_Pivot";
        steeringPivot.position.copy(pivotPosition);
        root.add(steeringPivot);
        root.updateMatrixWorld(true);
        const localMatrix = steeringPivot.matrixWorld.clone().invert().multiply(originalWorld);
        if (wheelNode.parent) wheelNode.parent.remove(wheelNode);
        steeringPivot.add(wheelNode);
        wheelNode.matrixAutoUpdate = false;
        wheelNode.matrix.copy(localMatrix);
        wheelNode.matrixWorldNeedsUpdate = true;
        root.updateMatrixWorld(true);
      } else {
        console.warn("Porsche steering-wheel pivot could not be created; cockpit steering animation is unavailable.");
      }
      /*  Use the car-tilt frame so the camera stays attached during pitch and roll.
         Raise the driver's eye clearly above the steering-wheel centre so the
         Porsche windshield shows more road instead of the dashboard dominating. */
      const anchorFrame = carTilt || carPivot || root;
      const anchorInCar = anchorFrame.worldToLocal(wheelCenter.clone());
      // Lower the previously raised Porsche eye point by 7.5 cm to balance
      // windshield/road visibility with a natural amount of cockpit framing.
      anchorInCar.y += 0.265;
      anchorInCar.z -= 0.45;
      const anchorWorld = anchorFrame.localToWorld(anchorInCar.clone());
      const eye2 = new THREE.Object3D();
      eye2.name = "Porsche_Cockpit_eye";
      eye2.position.copy(root.worldToLocal(anchorWorld.clone()));
      root.add(eye2);
      const occlusionMeshes = [];
      root.traverse((object) => {
        if (object.isMesh && /INT_GEO_COCKPIT_SUB0_INT_Occlusion_Inst_0/i.test(object.name || "")) {
          occlusionMeshes.push({ object, visible: object.visible });
        }
      });
      const forwardInCar = new THREE.Vector3(0, 0, 1);
      const mirrorEntries2 = createCockpitMirrorReflectors(root, modelId, eye2);
      cockpit = {
        active: false,
        modelId,
        root,
        spin: null,
        pivot: null,
        eye: eye2,
        glass: null,
        glassOpacity: 1,
        cluster: createPorscheLiveCluster(root, anchorFrame, anchorInCar),
        cabinLight: null,
        materials: [],
        porscheAnchor: true,
        anchorFrame,
        anchorInCar: anchorInCar.clone(),
        forwardInCar,
        steeringPivot,
        steeringAxis,
        steeringHitRoot: steeringPivot ? wheelNode : null,
        occlusionMeshes,
        mirrorEntries: mirrorEntries2
      };
      loadCockpitLook(modelId);
      drawCluster(true);
      console.info("Porsche cockpit ready", {
        steeringPivot: !!steeringPivot,
        liveTelemetry: !!cockpit.cluster,
        cameraAnchor: anchorInCar.toArray(),
        occlusionMeshes: occlusionMeshes.length
      });
      return;
    }
    if (modelId !== "laferrari") return;
    root.updateMatrixWorld(true);
    const pivot = new THREE.Group();
    pivot.name = "Cockpit_steeringPivot";
    pivot.position.copy(WHEEL_CENTER);
    const spin = new THREE.Group();
    spin.name = "Cockpit_steeringSpin";
    pivot.add(spin);
    root.add(pivot);
    const reach = new THREE.Box3().setFromCenterAndSize(WHEEL_CENTER, new THREE.Vector3(0.56, 0.56, 0.56));
    const meshes = [];
    root.traverse(
      (o) => {
        if (o.isMesh && !o.isSkinnedMesh && o.geometry && o.geometry.index) meshes.push(o);
      }
    );
    const box = new THREE.Box3(), p = new THREE.Vector3(), d = new THREE.Vector3(), c = new THREE.Vector3();
    const v = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    let wheelTris = 0, clusterTris = 0;
    for (const mesh of meshes) {
      const sourceGeo = mesh.geometry;
      if (!sourceGeo.boundingBox) sourceGeo.computeBoundingBox();
      box.copy(sourceGeo.boundingBox).applyMatrix4(mesh.matrixWorld);
      if (!box.intersectsBox(reach) && !box.intersectsBox(CLUSTER_BOX)) continue;
      const isStickers = mesh.material && mesh.material.name === "Inside_stickers";
      const pos = sourceGeo.attributes.position, idx = sourceGeo.index.array;
      const rest = [], wheel = [];
      for (let i = 0; i < idx.length; i += 3) {
        c.set(0, 0, 0);
        for (let k = 0; k < 3; k++) {
          v[k].fromBufferAttribute(pos, idx[i + k]).applyMatrix4(mesh.matrixWorld);
          c.add(v[k]);
        }
        c.multiplyScalar(1 / 3);
        d.copy(c).sub(WHEEL_CENTER);
        const axial = d.dot(WHEEL_AXIS);
        const radial = d.addScaledVector(WHEEL_AXIS, -axial).length();
        if (axial > WHEEL_BACK && axial < WHEEL_FRONT && radial < WHEEL_RADIUS) {
          wheel.push(idx[i], idx[i + 1], idx[i + 2]);
        } else if (isStickers && CLUSTER_BOX.containsPoint(c)) {
          clusterTris++;
        } else {
          rest.push(idx[i], idx[i + 1], idx[i + 2]);
        }
      }
      if (wheel.length === 0 && rest.length === idx.length) continue;
      // The cached GLB template is immutable. Clone only geometry whose index
      // buffer is split for the detached cockpit steering wheel.
      const geo = sourceGeo.clone();
      mesh.geometry = geo;
      if (wheel.length) {
        const wg = geo.clone();
        wg.setIndex(new THREE.BufferAttribute(new Uint32Array(wheel), 1));
        wg.applyMatrix4(mesh.matrixWorld);
        wg.translate(-WHEEL_CENTER.x, -WHEEL_CENTER.y, -WHEEL_CENTER.z);
        const wm = new THREE.Mesh(wg, mesh.material);
        wm.name = "Cockpit_wheel_" + mesh.name;
        wm.castShadow = wm.receiveShadow = false;
        wm.frustumCulled = false;
        spin.add(wm);
        wheelTris += wheel.length / 3;
      }
      geo.setIndex(new THREE.BufferAttribute(new Uint32Array(rest), 1));
    }
    /*  Cabin materials: lift the pure-black plastics so the interior has depth */
    const cabin = new THREE.Box3(new THREE.Vector3(-0.72, 0.08, -1.3), new THREE.Vector3(0.72, 1.1, 0.4));
    const cloned = /* @__PURE__ */ new Map();
    root.traverse(
      (o) => {
        if (!o.isMesh || !o.material || o.name.startsWith("Cockpit_wheel_")) return;
        const m = o.material;
        if (Array.isArray(m) || m.map || !m.color) return;
        if (m.color.r + m.color.g + m.color.b > 0.06) return;
        if (m.transparent) return;
        if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
        box.copy(o.geometry.boundingBox).applyMatrix4(o.matrixWorld);
        if (!cabin.containsBox(box)) return;
        let nm = cloned.get(m);
        if (!nm) {
          nm = m.clone();
          nm.color.setHex(2303274);
          nm.roughness = 0.62;
          nm.metalness = 0.04;
          nm.envMapIntensity = 1.7;
          cloned.set(m, nm);
        }
        o.material = nm;
      }
    );
    /*  Wheel parts are created before this pass;
    give them the same lifted plastics */
    spin.traverse(
      (o) => {
        if (!o.isMesh) return;
        const m = o.material;
        if (m.map || !m.color || m.color.r + m.color.g + m.color.b > 0.06 || m.transparent) return;
        let nm = cloned.get(m);
        if (!nm) {
          nm = m.clone();
          nm.color.setHex(2303274);
          nm.roughness = 0.58;
          nm.metalness = 0.04;
          nm.envMapIntensity = 1.7;
          cloned.set(m, nm);
        }
        o.material = nm;
      }
    );
    root.traverse(
      (o) => {
        if (o.isMesh && o.material && o.material.name === "int_mirror") {
          const mm = o.material.clone();
          mm.color.setHex(7307665);
          mm.roughness = 0.18;
          mm.metalness = 0.55;
          mm.envMapIntensity = 1.2;
          cloned.set(o.material, mm);
          o.material = mm;
        }
      }
    );
    let glass = null;
    root.traverse(
      (o) => {
        if (o.isMesh && o.material && o.material.name === "Glasses") glass = o.material;
      }
    );
    /*  Live digital instrument cluster */
    const canvasEl = document.createElement("canvas");
    canvasEl.width = 1024;
    canvasEl.height = Math.round(1024 * CLUSTER_SIZE.h / CLUSTER_SIZE.w);
    const tex = new THREE.CanvasTexture(canvasEl);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    const screen2 = new THREE.Mesh(
      new THREE.PlaneGeometry(CLUSTER_SIZE.w, CLUSTER_SIZE.h),
      new THREE.MeshBasicMaterial(
        {
          map: tex,
          toneMapped: false,
          polygonOffset: true,
          polygonOffsetFactor: -2,
          polygonOffsetUnits: -2
        }
      )
    );
    screen2.name = "Cockpit_clusterScreen";
    screen2.position.copy(CLUSTER_CENTER);
    root.add(screen2);
    const eye = new THREE.Object3D();
    eye.name = "Cockpit_eye";
    eye.position.copy(COCKPIT_EYE);
    root.add(eye);
    const mirrorEntries = createCockpitMirrorReflectors(root, modelId, eye);
    const cabinLight = new THREE.PointLight(16773856, 2.2, 2.6, 1.6);
    cabinLight.position.set(-0.2, 0.98, -0.35);
    root.add(cabinLight);
    cockpit = {
      active: false,
      modelId,
      root,
      spin,
      pivot,
      eye,
      glass,
      steeringPivot: pivot,
      steeringHitRoot: wheelTris > 0 ? spin : null,
      steeringHitInnerRadius: 0.065,
      steeringHitOuterRadius: 0.225,
      mirrorEntries,
      glassOpacity: glass ? glass.opacity : 1,
      cluster: { canvas: canvasEl, ctx: canvasEl.getContext("2d"), tex, screen: screen2, key: "" },
      cabinLight,
      materials: [...cloned.values()]
    };
    loadCockpitLook(modelId);
    drawCluster(true);
    console.info(
      "Cockpit ready:",
      {
        wheelTriangles: wheelTris,
        clusterTrianglesRemoved: clusterTris
      }
    );
  }
  function drawCluster(force) {
    if (!cockpit || !cockpit.cluster) return;
    const cl = cockpit.cluster, g = cl.ctx, W = cl.canvas.width, H = cl.canvas.height;
    const kmh = Math.round(Math.abs(vehicleSpeed) * 3.6);
    const rpm = Math.round(engineRPM / 25) * 25;
    const run = engineStarting ? "S" : engineStalled ? "X" : engineRunning ? "R" : "O";
    const gl = gearLabel(gear);
    const wheels = fourWheelPhysicsState?.wheels || [];
    const brakeTemperature = wheels.reduce((value, wheel) => Math.max(value, Number(wheel.brakeTemperatureC) || 0), 0);
    const brakeWarningThreshold = (activePhysicsContext?.config?.braking?.fadeStartTemperatureC || 520) * 0.78;
    const assist = fourWheelPhysicsState?.assistState || {};
    const warnings = [];
    if (wheels.some(wheel => wheel.absActive)) warnings.push(["ABS", "#ffc247"]);
    if (assist.tcActive) warnings.push(["TC", "#ffc247"]);
    if (assist.stabilityActive) warnings.push(["ESC", "#ffc247"]);
    if (brakeTemperature >= brakeWarningThreshold) warnings.push(["BRAKE TEMP", "#ff795d"]);
    if (engineThermalState?.warning) warnings.push(["ENG TEMP", engineThermalState.critical ? "#ff4f4f" : "#ffb84a"]);
    if (vehicleDamage >= 8) warnings.push(["DAMAGE", vehicleDamage >= 45 ? "#ff4f4f" : "#ffb84a"]);
    const warningKey = warnings.map(([label]) => label).join(",") || "OK";
    const key = kmh + "|" + rpm + "|" + gl + "|" + run + "|" + warningKey + "|" + Math.round(brakeTemperature / 10) + "|" + Math.round(engineThermalState?.temperatureC || 0);
    if (!force && key === cl.key) return;
    cl.key = key;
    const font = '"Space Grotesk","Inter","Segoe UI",Arial,sans-serif';
    g.clearRect(0, 0, W, H);
    const bg = g.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, "#04060a");
    bg.addColorStop(1, "#0b0f16");
    g.fillStyle = bg;
    g.fillRect(0, 0, W, H);
    /*  shift light bar */
    const n = 28, bx = 56, bw = W - 112, gap = 6, sw = (bw - gap * (n - 1)) / n;
    const lit = Math.round(clamp(rpm / getRedlineRPM(), 0, 1) * n);
    for (let i = 0; i < n; i++) {
      const hot = i / n;
      g.fillStyle = i < lit ? hot < 0.55 ? "#2fe0a4" : hot < 0.8 ? "#ffc247" : "#ff3b3b" : "#171c25";
      g.fillRect(bx + i * (sw + gap), 26, sw, 34);
    }
    g.textBaseline = "alphabetic";
    /*  speed (left) */
    g.textAlign = "right";
    g.fillStyle = "#f2f5f8";
    g.font = "700 150px " + font;
    g.fillText(String(kmh), 330, 250);
    g.fillStyle = "#7f8a99";
    g.font = "600 38px " + font;
    g.fillText("km/h", 330, 306);
    /*  rev ring + gear (centre) */
    const cx = W / 2, cy = 190, R = 108;
    g.lineWidth = 16;
    g.lineCap = "round";
    g.strokeStyle = "#151a22";
    g.beginPath();
    g.arc(cx, cy, R, Math.PI * 0.75, Math.PI * 2.25);
    g.stroke();
    const f = clamp(rpm / getRedlineRPM(), 0, 1);
    if (f > 5e-3) {
      g.strokeStyle = f < 0.78 ? "#2fe0a4" : f < 0.92 ? "#ffc247" : "#ff3b3b";
      g.beginPath();
      g.arc(cx, cy, R, Math.PI * 0.75, Math.PI * (0.75 + 1.5 * f));
      g.stroke();
    }
    g.textAlign = "center";
    g.fillStyle = gear < 0 ? "#ff6a4d" : gear === 0 ? "#ffc247" : "#ffffff";
    g.font = "700 150px " + font;
    g.fillText(gl, cx, cy + 52);
    /*  rpm (right) */
    g.textAlign = "left";
    g.fillStyle = "#f2f5f8";
    g.font = "700 92px " + font;
    g.fillText(rpm.toLocaleString("en-US"), 700, 250);
    g.fillStyle = "#7f8a99";
    g.font = "600 38px " + font;
    g.fillText("RPM", 700, 306);
    /*  engine state */
    const label = run === "R" ? "ENGINE ON" : run === "S" ? "STARTING" : run === "X" ? "STALLED" : "ENGINE OFF";
    g.fillStyle = run === "R" ? "#2fe0a4" : run === "S" ? "#ffc247" : "#ff6a4d";
    g.beginPath();
    g.arc(716, 334, 8, 0, Math.PI * 2);
    g.fill();
    g.font = "600 26px " + font;
    g.fillText(label, 734, 343);
    // Compact warning row is drawn only on the existing instrument surface.
    const statusItems = warnings.length ? warnings : [["SYSTEMS OK", "#2fe0a4"]];
    const rowY = 80;
    const badgeGap = 7;
    const badgeWidths = statusItems.map(([text]) => Math.max(38, text.length * 7 + 14));
    const totalWidth = badgeWidths.reduce((sum, width) => sum + width, 0) + badgeGap * Math.max(0, statusItems.length - 1);
    let badgeX = Math.max(32, (W - totalWidth) / 2);
    statusItems.forEach(([text, colour], index) => {
      const width = badgeWidths[index];
      g.fillStyle = "rgba(255,255,255,0.055)";
      g.fillRect(badgeX, rowY - 18, width, 16);
      g.fillStyle = colour;
      g.fillRect(badgeX, rowY - 18, 2, 16);
      g.fillStyle = colour;
      g.font = `700 ${text.length > 8 ? 9 : 10}px ${font}`;
      g.textAlign = "center";
      g.fillText(text, badgeX + width / 2, rowY - 6);
      badgeX += width + badgeGap;
    });
    cl.tex.needsUpdate = true;
  }
  /*  The cockpit steering wheel uses the exact same smoothed steering angle as
     the third-person front-wheel rig. Keep this separate from camera updates so
     its animation stays live in both camera modes. */
  function updateCockpitSteering() {
    if (!cockpit) return;
    // The Porsche GLB's steering-axis orientation is opposite to the Ferrari's.
    // Match the visible wheel to the physics convention: positive steeringAngle
    // produces a left turn, and the Porsche wheel must rotate left with it.
    const wheelDirection = cockpit.modelId === "porsche992" ? 1 : -1;
    const wheelAngle = wheelDirection * THREE.MathUtils.degToRad(steeringAngle);
    if (cockpit.steeringPivot && cockpit.steeringAxis) {
      cockpit.steeringPivot.quaternion.setFromAxisAngle(cockpit.steeringAxis, wheelAngle);
    } else if (cockpit.spin) {
      cockpit.spin.quaternion.setFromAxisAngle(WHEEL_AXIS, wheelAngle);
    }
  }
  function updateCockpit(dt) {
    if (!cockpit) return;
    updateCockpitSteering();
    drawCluster(false);
    if (!cockpit.active) return;
    let forward;
    if (cockpit.porscheAnchor && cockpit.anchorInCar && cockpit.anchorFrame) {
      // Porsche uses the car-tilt frame so the camera follows pitch and roll.
      const frame = cockpit.anchorFrame;
      frame.updateMatrixWorld(true);
      camera.position.copy(frame.localToWorld(cockpit.anchorInCar.clone()));
      frame.getWorldQuaternion(_cqA);
      forward = cockpit.forwardInCar || new THREE.Vector3(0, 0, 1);
      _cockpitForward.copy(forward).applyQuaternion(_cqA).normalize();
      _cockpitUp.set(0, 1, 0).applyQuaternion(_cqA).normalize();
    } else {
      cockpit.eye.updateWorldMatrix(true, false);
      cockpit.eye.getWorldPosition(camera.position);
      cockpit.eye.getWorldQuaternion(_cqA);
      // Three.js cameras look down local -Z; the model has been aligned so this
      // is the vehicle's forward direction for the LaFerrari cockpit.
      _cockpitForward.set(0, 0, -1).applyQuaternion(_cqA).normalize();
      _cockpitUp.set(0, 1, 0).applyQuaternion(_cqA).normalize();
    }
    camera.up.copy(_cockpitUp);
    const target = camera.position.clone().addScaledVector(_cockpitForward, 8);
    camera.lookAt(target);
    // Keep a subtle steering-induced head lean while applying the saved driver look.
    const lean = clamp(steeringAngle / STEERING_WHEEL_LIMIT, -1, 1) * 0.025;
    _cEuler.set(cockpitLook.pitch, cockpitLook.yaw - lean, 0, "YXZ");
    _cqB.setFromEuler(_cEuler);
    camera.quaternion.multiply(_cqB);
    camera.up.copy(_cockpitUp);
  }
  function setCockpit(on, silent) {
    if (!camera || !orbit) return false;
    if (on) {
      if (!cockpit || !cockpit.eye) {
        if (!silent && driveMsg) {
          driveMsg.textContent = "1st-person view is not available for this vehicle";
          driveMsg.className = "drive-msg show warn";
          setTimeout(() => driveMsg.classList.remove("show"), 2200);
        }
        return false;
      }
      cockpit.active = true;
      setCockpitMirrorMode(true);
      if (appShell) {
        appShell.dataset.camera = "first-person";
        appShell.dataset.cockpitSteering = cockpit.steeringHitRoot ? "model" : "fallback";
      }
      drawCluster(true);
      orbit.enabled = false;
      orbit.autoRotate = false;
      autoButton.classList.remove("active");
      autoButton.textContent = "Auto rotate";
      chaseCam = false;
      camera.near = 0.03;
      setCockpitCameraFov();
      if (cockpit.glass) cockpit.glass.opacity = Math.min(cockpit.glassOpacity, 0.16);
      for (const entry of cockpit.occlusionMeshes || []) entry.object.visible = false;
      cockpitLook.pointer = null;
    } else {
      if (appShell) {
        appShell.dataset.camera = "third-person";
        delete appShell.dataset.cockpitSteering;
      }
      if (cockpit) {
        cockpit.active = false;
        setCockpitMirrorMode(false);
        if (cockpit.glass) cockpit.glass.opacity = cockpit.glassOpacity;
        for (const entry of cockpit.occlusionMeshes || []) entry.object.visible = entry.visible;
      }
      orbit.enabled = true;
      camera.near = currentExperience === "menu" ? 0.1 : DRIVE_CAMERA_NEAR_M;
      camera.up.set(0, 1, 0);
      camera.fov = 45;
      camera.updateProjectionMatrix();
      if (carPivot) resetCameraBehindCar();
      chaseCam = true;
    }
    document.getElementById("chaseCam")?.classList.toggle("active", !on && chaseCam);
    document.getElementById("cockpitCam")?.classList.toggle("active", !!on);
    const quick = document.getElementById("cockpitToggle");
    if (quick) {
      quick.classList.toggle("active", !!on);
      quick.textContent = on ? "Chase view" : "Cockpit view";
    }
    return true;
  }
  function cockpitDispose() {
    cockpitSteeringDrag = null;
    if (cockpit && cockpit.active) setCockpit(false, true);
    if (cockpit) {
      if (cockpit.cluster) {
        cockpit.cluster.screen?.parent?.remove(cockpit.cluster.screen);
        cockpit.cluster.tex?.dispose();
        cockpit.cluster.screen?.material?.dispose();
        cockpit.cluster.screen?.geometry?.dispose();
      }
      if (cockpit.materials) for (const m of cockpit.materials) m.dispose();
      for (const entry of cockpit.mirrorEntries || []) {
        entry.source.visible = entry.sourceVisible;
        for (const reflector of entry.reflectors) {
          reflector.parent?.remove(reflector);
          reflector.dispose?.();
          reflector.geometry?.dispose();
          reflector.material?.dispose();
        }
      }
      if (cockpit.cabinLight && cockpit.root) cockpit.root.remove(cockpit.cabinLight);
    }
    cockpit = null;
  }
  canvas.addEventListener(
    "pointerdown",
    (e) => {
      if (!cockpit || !cockpit.active || cockpitLook.pointer !== null) return;
      if (e.pointerType === "mouse" && e.button !== 0) return;
      // A press on the visible, model-authentic steering wheel steers the car;
      // a press anywhere else keeps the existing driver-look gesture.
      if (beginCockpitSteering(e)) return;
      cockpitLook.pointer = e.pointerId;
      cockpitLook.lastX = e.clientX;
      cockpitLook.lastY = e.clientY;
      try {
        canvas.setPointerCapture(e.pointerId);
      } catch (_) {
      }
    }
  );
  canvas.addEventListener(
    "pointermove",
    (e) => {
      if (!cockpit || !cockpit.active || e.pointerId !== cockpitLook.pointer) return;
      const dx = e.clientX - cockpitLook.lastX;
      const dy = e.clientY - cockpitLook.lastY;
      cockpitLook.lastX = e.clientX;
      cockpitLook.lastY = e.clientY;
      // A right/down finger drag looks right/down, matching the directional pad.
      cockpitLook.yaw = clamp(cockpitLook.yaw - dx * 42e-4, -1.95, 1.95);
      cockpitLook.pitch = clamp(cockpitLook.pitch - dy * 36e-4, -0.75, 0.62);
    }
  );
  const endCockpitLook = (e) => {
    if (e.pointerId !== cockpitLook.pointer) return;
    cockpitLook.pointer = null;
    saveCockpitLook();
  };
  canvas.addEventListener("pointerup", endCockpitLook);
  canvas.addEventListener("pointercancel", endCockpitLook);
  canvas.addEventListener("lostpointercapture", endCockpitLook);
  window.addEventListener("pagehide", saveCockpitLook);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden && cockpit) saveCockpitLook();
  });
  /*  Leave cockpit before the other camera buttons run their own logic */
  for (const id of ["chaseCam", "topView"]) {
    document.getElementById(id)?.addEventListener(
      "click",
      (e) => {
        if (!cockpit || !cockpit.active) return;
        setCockpit(false, true);
        if (id === "chaseCam") e.stopImmediatePropagation();
      },
      true
    );
  }
  document.getElementById("resetView")?.addEventListener(
    "click",
    () => {
      if (cockpit && cockpit.active) setCockpit(false, true);
    },
    true
  );
  // Driver look controls also work from the settings sheet. Dragging the 3D
  // viewport remains the main touch gesture; these buttons make small precise
  // adjustments easier on phones and tablets.
  for (const [id, direction] of [
    ["cockpitLookLeft", "left"],
    ["cockpitLookRight", "right"],
    ["cockpitLookUp", "up"],
    ["cockpitLookDown", "down"]
  ]) {
    document.getElementById(id)?.addEventListener("click", () => adjustCockpitLook(direction));
  }
  document.getElementById("saveCockpitView")?.addEventListener("click", () => saveCockpitLook());
  document.getElementById("resetCockpitView")?.addEventListener("click", () => resetCockpitLook());
  document.getElementById("cockpitCam")?.addEventListener("click", () => setCockpit(!(cockpit && cockpit.active)));
  document.getElementById("cockpitToggle")?.addEventListener("click", () => setCockpit(!(cockpit && cockpit.active)));
  window.addEventListener(
    "keydown",
    (e) => {
      if (currentExperience === "menu" || e.repeat) return;
      if (e.code === getBoundKeyCode("cameraCockpit")) {
        e.preventDefault();
        e.stopImmediatePropagation();
        setCockpit(!(cockpit && cockpit.active));
        return;
      }
      if (cockpit && cockpit.active) {
        const directions = {
          ArrowLeft: "left",
          ArrowRight: "right",
          ArrowUp: "up",
          ArrowDown: "down",
          [getBoundKeyCode("cockpitLookLeft")]: "left",
          [getBoundKeyCode("cockpitLookRight")]: "right",
          [getBoundKeyCode("cockpitLookUp")]: "up",
          [getBoundKeyCode("cockpitLookDown")]: "down"
        };
        if (directions[e.code]) {
          e.preventDefault();
          e.stopImmediatePropagation();
          adjustCockpitLook(directions[e.code], 0.1);
          return;
        }
      }
      if (e.code === getBoundKeyCode("cameraChase") && cockpit && cockpit.active) {
        e.preventDefault();
        e.stopImmediatePropagation();
        setCockpit(false, true);
      }
    },
    true
  );
  window.__cockpit = {
    get state() {
      return cockpit;
    },
    set: setCockpit,
    look: cockpitLook
  };
  /*  =================== END COCKPIT VIEW =================== */
  function animate(time) {
    // Fully idle the hidden 3D scene while the multiplayer lobby is shown.
    // Resetting the accumulator here prevents a catch-up burst on returning.
    if (appShell?.classList.contains("mp-lobby-active")) {
      lastFrame = time;
      resetPhysicsInterpolation();
      window.setTimeout(() => requestAnimationFrame(animate), 180);
      return;
    }
    requestAnimationFrame(animate);
    if (document.hidden) {
      lastFrame = time;
      resetPhysicsInterpolation();
      return;
    }
    if (!loaded || !renderer || !scene || !camera) {
      lastFrame = time;
      physicsClock.reset();
      return;
    }
    if (trackComponentsViewerActive) {
      lastFrame = time;
      resetPhysicsInterpolation();
      return;
    }

    const rawFrameDeltaMs = lastFrame ? Math.max(0, time - lastFrame) : 1e3 / 60;
    const frameDeltaMs = Math.min(rawFrameDeltaMs, 100);
    const renderDt = clamp(frameDeltaMs / 1e3, 0, 0.05);
    lastFrame = time;
    updateAdaptiveRenderScale(time, frameDeltaMs);

    updateMultiplayerCountdown(time);
    updateSoloRaceCountdown(time);
    // The grid lock remains active through red and yellow. Green explicitly
    // marks the race as started, so cars can move during the final green second.
    const multiplayerMovementLocked = currentExperience === "multiplayer" && Boolean(mpClient?.room)
      && (multiplayerGridLocked || !multiplayerRaceStarted || multiplayerRaceFinished);
    const soloRaceMovementLocked = currentExperience === "open-world" && soloRaceGridLocked;
    const vehicleMovementLocked = multiplayerMovementLocked || soloRaceMovementLocked;
    if (vehicleMovementLocked) {
      vehicleSpeed = 0;
      if (fourWheelPhysicsState) {
        fourWheelPhysicsState.velocityMps.x = 0;
        fourWheelPhysicsState.velocityMps.z = 0;
        fourWheelPhysicsState.yawRateRadps = 0;
        fourWheelPhysicsState.wheels.forEach((wheel) => { wheel.angularVelocityRadps = 0; });
      }
    }
    const multiplayerRemoteStates = mpClient?.room && mpClient.worldReady ? mpClient.getRemoteStates(time) : [];

    const physicsFrame = physicsClock.advance(frameDeltaMs / 1e3, (fixedDt) => {
      // Driver-input filtering and every local vehicle update use the same
      // fixed 120 Hz step. Control events may still arrive at render frequency.
      throttle = smooth(throttle, throttleTarget, 5.5, fixedDt);
      brake = smooth(brake, brakeTarget, 8.5, fixedDt);
      const desiredSteering = steeringPointerId !== null
        ? steeringTarget
        : tiltSteeringEnabled
          ? tiltSteeringValue
          : keyboardSteering.size
            ? keyboardSteering.has("left") && keyboardSteering.has("right")
              ? 0
              : keyboardSteering.has("left") ? -KEYBOARD_STEERING_ANGLE : KEYBOARD_STEERING_ANGLE
            : 0;
      steeringAngle = smooth(
        steeringAngle,
        desiredSteering,
        steeringPointerId !== null || keyboardSteering.size || tiltSteeringEnabled ? 10 : 6.5,
        fixedDt
      );

      updateAuto(fixedDt);
      updateClutch(fixedDt);
      updateGearbox(fixedDt);
      stepEndurancePitSystem(fixedDt);
      updateDrivetrain(fixedDt);
      if (vehicleMovementLocked) {
        requestedDriveForceN = 0;
        requestedBrakeForceN = 0;
        requestedWheelDriveTorquesNm = [0, 0, 0, 0];
        vehicleSpeed = 0;
        if (fourWheelPhysicsState) {
          fourWheelPhysicsState.velocityMps.x = 0;
          fourWheelPhysicsState.velocityMps.z = 0;
          fourWheelPhysicsState.yawRateRadps = 0;
          fourWheelPhysicsState.wheels.forEach((wheel) => {
            wheel.angularVelocityRadps = 0;
            wheel.rotationAngleRad = 0;
          });
        }
      }

      if (!physicsCurrentState) resetPhysicsInterpolation();
      physicsPreviousState = { ...physicsCurrentState };
      updateMotion(fixedDt, multiplayerRemoteStates);
      stepSoloAiRacing(fixedDt);
      physicsCurrentState = capturePhysicsRenderState();
    });

    const renderedPhysics = applyInterpolatedPhysicsState(physicsFrame.alpha, renderDt);
    updateRaceCameraTransition(time);
    renderSoloAiOpponents(physicsFrame.alpha);
    if (mpClient?.room && mpClient.worldReady) updateLocalRaceProgress(time);
    if (currentExperience === "open-world" && soloRaceSession) {
      updateSoloRaceProgress(time);
      updateSoloGhostRender(time);
      if (soloAiField) updateSoloRaceHUD(time);
    }
    if (time - lastTrackPositionPublish >= 33) {
      lastTrackPositionPublish = time;
      publishTrackPlayerPosition();
    }

    SND.update(renderDt, fourWheelPhysicsState, powertrainState, activePhysicsContext?.config, engineThermalState);
    updateVehicleLighting();
    updateVehicleWipers(time, renderDt);
    updateScreenShake(renderDt, time);
    updateDamageVisuals(time);
    const wheelAngularVelocity = fourWheelPhysicsState?.wheels?.length
      ? fourWheelPhysicsState.wheels.reduce((sum, wheel) => sum + wheel.angularVelocityRadps, 0) / fourWheelPhysicsState.wheels.length
      : clamp(vehicleSpeed / Math.max(wheelRadius, 0.12), -300, 300);
    if (mpClient?.room) {
      mpClient.update(
        time,
        {
          x: carPos.x,
          z: carPos.z,
          heading: carHeading,
          speed: vehicleSpeed,
          yawRate: currentYawRate,
          steering: steeringAngle,
          wheelSpin: wheelSpinAngle,
          wheelSpinRate: -wheelAngularVelocity,
          pitch: pitchAngle,
          roll: rollAngle,
          gear,
          throttle,
          brake,
          rpm: engineRPM,
          engineRunning,
          damage: vehicleDamage,
          raceProgress: raceTrackingActive
            ? (Number(raceProgressTracker?.startProgressM) || 0) + raceProgressDistance
            : 0
        }
      );
      updateRemoteCars(multiplayerRemoteStates);
      updateRaceStandings(time, multiplayerRemoteStates);
    }
    if (Math.abs(wheelSpinAngle) > 1e6) wheelSpinAngle %= Math.PI * 2;
    applyWheelRotations(renderedPhysics.wheelSpins?.length ? renderedPhysics.wheelSpins : renderedPhysics.wheelSpin);
    if (time - lastUiRenderTime >= 50) {
      lastUiRenderTime = time;
      renderControlUI();
    }
    updateCockpit(renderDt);
    if (!raceCameraTransition && !(cockpit && cockpit.active) && (!chaseCam || orbitDragging || orbit.autoRotate || orbitDampingFrames > 0)) {
      orbit.update();
      if (orbitDampingFrames > 0) orbitDampingFrames--;
    }
    cockpitMirrorFrame++;
    renderer.render(scene, camera);
  }
  function resize() {
    if (!renderer || !camera) return;
    // There is no visible canvas in the multiplayer lobby. Avoid reallocating
    // a large hidden WebGL drawing buffer when entering that DOM-only screen.
    if (appShell?.classList.contains("mp-lobby-active")) return;
    const width = Math.max(1, stage.clientWidth);
    const height = Math.max(1, stage.clientHeight);
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    if (cockpit && cockpit.active) setCockpitCameraFov();
    else camera.updateProjectionMatrix();
  }
  steeringWheel.addEventListener(
    "pointerdown",
    (event) => {
      if (event.pointerType === "mouse" && event.button !== 0) return;
      if (event.cancelable) event.preventDefault();
      event.stopPropagation();
      steeringPointerId = event.pointerId;
      beginSteeringPointer(event.clientX, event.clientY);
      // Capture keeps the drag active if the finger leaves the wheel's circular rim.
      try {
        steeringWheel.setPointerCapture(event.pointerId);
      } catch (_) {
      }
      steeringWheel.focus({ preventScroll: true });
    }
  );
  steeringWheel.addEventListener(
    "keydown",
    (event) => {
      if (event.key === "ArrowLeft") {
        event.preventDefault();
        event.stopPropagation();
        steeringTarget = clamp(steeringTarget - STEERING_WHEEL_LIMIT * (12 / 135), -STEERING_WHEEL_LIMIT, STEERING_WHEEL_LIMIT);
        steeringPointerId = -1;
      } else if (event.key === "ArrowRight") {
        event.preventDefault();
        event.stopPropagation();
        steeringTarget = clamp(steeringTarget + STEERING_WHEEL_LIMIT * (12 / 135), -STEERING_WHEEL_LIMIT, STEERING_WHEEL_LIMIT);
        steeringPointerId = -1;
      } else if (event.key === "Home") {
        event.preventDefault();
        event.stopPropagation();
        steeringTarget = 0;
        steeringPointerId = null;
        steeringLastPointerAngle = null;
      }
    }
  );
  accelerator.addEventListener(
    "pointerdown",
    (event) => {
      if (event.pointerType === "mouse" && event.button !== 0) return;
      event.preventDefault();
      try { accelerator.setPointerCapture(event.pointerId); } catch (_) { /* Capture is best-effort. */ }
      acceleratorPointers.add(event.pointerId);
      syncPedalTargets();
    }
  );
  accelerator.addEventListener("contextmenu", (event) => event.preventDefault());
  brakePedal.addEventListener(
    "pointerdown",
    (event) => {
      if (event.pointerType === "mouse" && event.button !== 0) return;
      event.preventDefault();
      try { brakePedal.setPointerCapture(event.pointerId); } catch (_) { /* Capture is best-effort. */ }
      brakePointers.add(event.pointerId);
      syncPedalTargets();
    }
  );
  brakePedal.addEventListener("contextmenu", (event) => event.preventDefault());
  window.addEventListener("keydown", (event) => {
    if (currentExperience === "menu" || event.defaultPrevented || document.getElementById("toolsPanel")?.classList.contains("is-open")) return;
    const target = event.target;
    if (target?.closest?.('input, textarea, select, [contenteditable="true"]')) return;
    const bindings = getKeyboardBindings();
    const action = (key) => bindings[key] === event.code;
    const prevent = () => {
      if (event.cancelable) event.preventDefault();
    };
    if (action("clutch") || (bindings.clutch === "ShiftLeft" && event.code === "ShiftRight")) {
      prevent();
      clutchKey = true;
      return;
    }
    if (action("accelerate") || event.code === "ArrowUp") {
      prevent();
      keyboardThrottlePressed = true;
      syncPedalTargets();
      return;
    }
    if (action("brake") || event.code === "ArrowDown") {
      prevent();
      keyboardBrakePressed = true;
      syncPedalTargets();
      return;
    }
    if (action("steerLeft") || event.code === "ArrowLeft") {
      prevent();
      keyboardSteering.add("left");
      return;
    }
    if (action("steerRight") || event.code === "ArrowRight") {
      prevent();
      keyboardSteering.add("right");
      return;
    }
    if (event.repeat) return;
    let requestedGear = null;
    if (action("reverse")) requestedGear = -1;
    else if (action("neutral")) requestedGear = 0;
    else {
      for (let g = 1; g <= 6; g++) if (action(`gear${g}`)) {
        requestedGear = g;
        break;
      }
    }
    if (requestedGear !== null) {
      prevent();
      // A direct numbered gear selection is an explicit request for manual mode.
      if (autoGear) {
        autoGear = false;
        autoClutch = false;
        syncAutoGearButton();
      }
      requestGear(requestedGear);
      return;
    }
    if (action("startEngine")) {
      prevent();
      // The same PC key has two deliberate phases on the multiplayer grid:
      // first start the engine, then confirm/cancel Ready once it is running.
      // Ignore key-repeat so holding S cannot toggle Ready repeatedly.
      if (event.repeat) return;
      if (isMultiplayerGridPreparation() && engineRunning && !engineStarting && !engineStalled) {
        toggleLocalMultiplayerReady();
        renderControlUI();
      } else {
        requestEngineStart();
      }
      return;
    }
  }, { passive: false });
  window.addEventListener("keyup", (event) => {
    const bindings = getKeyboardBindings();
    const action = (key) => bindings[key] === event.code;
    if (action("clutch") || (bindings.clutch === "ShiftLeft" && event.code === "ShiftRight")) clutchKey = false;
    if (action("accelerate") || event.code === "ArrowUp") keyboardThrottlePressed = false;
    if (action("brake") || event.code === "ArrowDown") keyboardBrakePressed = false;
    if (action("steerLeft") || event.code === "ArrowLeft") keyboardSteering.delete("left");
    if (action("steerRight") || event.code === "ArrowRight") keyboardSteering.delete("right");
    syncPedalTargets();
  });
  window.addEventListener(
    "blur",
    () => {
      keyboardThrottlePressed = false;
      keyboardBrakePressed = false;
      clutchKey = false;
      throttleTarget = 0;
      brakeTarget = 0;
      keyboardSteering.clear();
      steeringPointerId = null;
      steeringLastPointerAngle = null;
      cockpitSteeringDrag = null;
      steeringTarget = 0;
    }
  );
  document.addEventListener(
    "visibilitychange",
    () => {
      if (document.hidden) {
        keyboardThrottlePressed = false;
        keyboardBrakePressed = false;
        clutchKey = false;
        throttleTarget = 0;
        brakeTarget = 0;
        keyboardSteering.clear();
        steeringPointerId = null;
        steeringLastPointerAngle = null;
        cockpitSteeringDrag = null;
        steeringTarget = 0;
      }
    }
  );
  carSelector.addEventListener(
    "change",
    async () => {
      await loadCarModel(carSelector.value);
      if (mpClient?.room) {
        resetCar();
        mpClient.updateProfile(
          {
            name: normalizeMultiplayerName(document.getElementById("mpPlayerName")?.value),
            modelId: activeModelId
          }
        );
        refreshLocalMultiplayerNameTag();
      }
    }
  );
  document.getElementById("rotateLeft").addEventListener(
    "click",
    () => {
      if (!orbit) return;
      orbit.rotateLeft(Math.PI / 4);
      orbit.update();
      setCameraResetVisible(true);
    }
  );
  document.getElementById("rotateRight").addEventListener(
    "click",
    () => {
      if (!orbit) return;
      orbit.rotateLeft(-Math.PI / 4);
      orbit.update();
      setCameraResetVisible(true);
    }
  );
  document.getElementById("zoomIn").addEventListener(
    "click",
    () => {
      if (!orbit) return;
      orbit.dollyIn(1.18);
      orbit.update();
      setCameraResetVisible(true);
    }
  );
  document.getElementById("zoomOut").addEventListener(
    "click",
    () => {
      if (!orbit) return;
      orbit.dollyOut(1.18);
      orbit.update();
      setCameraResetVisible(true);
    }
  );
  document.getElementById("topView").addEventListener(
    "click",
    () => {
      if (!orbit || !camera) return;
      const distance = camera.position.distanceTo(orbit.target);
      camera.position.set(orbit.target.x, orbit.target.y + distance * 1.25, orbit.target.z + 1e-3);
      setChase(false);
      camera.up.set(0, 0, -1);
      camera.lookAt(orbit.target);
      orbit.update();
      setCameraResetVisible(true);
    }
  );
  document.getElementById("resetView").addEventListener(
    "click",
    () => resetCameraView()
  );
  autoButton.addEventListener(
    "click",
    () => {
      if (!orbit) return;
      orbit.autoRotate = !orbit.autoRotate;
      autoButton.classList.toggle("active", orbit.autoRotate);
      autoButton.textContent = orbit.autoRotate ? "Stop rotation" : "Auto rotate";
      setCameraResetVisible(true);
    }
  );
  document.getElementById("fullscreen").addEventListener(
    "click",
    async () => {
      try {
        if (!document.fullscreenElement) await document.querySelector(".app").requestFullscreen();
        else await document.exitFullscreen();
      } catch (err) {
        loadSub.textContent = "Full screen is not available in this browser.";
      }
    }
  );
  document.getElementById("chaseCam").addEventListener("click", () => setChase(!chaseCam));
  document.getElementById("resetCar").addEventListener("click", resetCar);
  transmissionModeButton?.addEventListener("click", () => setTransmissionMode(!authenticTransmissionMode));
  paddleUpButton?.addEventListener("click", () => requestPaddleShift(1));
  paddleDownButton?.addEventListener("click", () => requestPaddleShift(-1));
  authenticNeutralButton?.addEventListener("click", () => requestGear(0));
  authenticReverseButton?.addEventListener("click", () => requestGear(-1));
  document.getElementById("autoGear").addEventListener(
    "click",
    () => {
      if (authenticTransmissionMode) {
        driveMsg.textContent = "AUTHENTIC PADDLE MODE IS MANUAL — SWITCH TO H-PATTERN BEFORE ENABLING AUTO GEARS";
        driveMsg.className = "drive-msg show warn";
        return;
      }
      autoGear = !autoGear;
      if (autoGear) setRange(gear < 0 ? "R" : "D");
      syncAutoGearButton();
    }
  );
  document.getElementById("rangeBtn").addEventListener("click", () => setRange(autoRange === "D" ? "N" : autoRange === "N" ? "R" : "D"));
  document.querySelectorAll("[data-auto-range]").forEach((button) => {
    button.addEventListener("click", () => {
      if (autoGear) setRange(button.dataset.autoRange);
    });
  });
  window.addEventListener("keydown", (e) => {
    if (currentExperience === "menu" || e.repeat || e.defaultPrevented || document.getElementById("toolsPanel")?.classList.contains("is-open")) return;
    if (e.target?.closest?.('input, textarea, select, [contenteditable="true"]')) return;
    const bindings = getKeyboardBindings();
    const action = (name) => bindings[name] === e.code;
    const press = (id) => document.getElementById(id)?.click();
    const prevent = () => {
      if (e.cancelable) e.preventDefault();
    };
    if (e.code === "Tab" && !e.ctrlKey && !e.altKey && !e.metaKey && !e.shiftKey) {
      prevent();
      resetCameraView();
      return;
    }
    if (action("resetCar")) {
      prevent();
      resetCar();
      return;
    }
    if (action("cameraChase")) {
      prevent();
      setChase(!chaseCam);
      return;
    }
    if (action("toggleTransmissionMode")) {
      prevent();
      setTransmissionMode(!authenticTransmissionMode);
      return;
    }
    if (action("paddleUp")) {
      prevent();
      requestPaddleShift(1);
      return;
    }
    if (action("paddleDown")) {
      prevent();
      requestPaddleShift(-1);
      return;
    }
    if (action("toggleAutoGear")) {
      prevent();
      if (authenticTransmissionMode) {
        driveMsg.textContent = "AUTHENTIC PADDLE MODE IS MANUAL — SWITCH TO H-PATTERN BEFORE ENABLING AUTO GEARS";
        driveMsg.className = "drive-msg show warn";
        return;
      }
      autoGear = !autoGear;
      if (autoGear) setRange(gear < 0 ? "R" : "D");
      syncAutoGearButton();
      return;
    }
    const autoRangeAction = action("autoDrive") ? "D" : action("autoNeutral") ? "N" : action("autoReverse") ? "R" : null;
    if (autoRangeAction) {
      prevent();
      if (!autoGear) {
        driveMsg.textContent = "MANUAL GEARBOX ACTIVE — USE SHIFT + 1–6, R OR N. PRESS G TO ENABLE AUTO.";
        driveMsg.className = "drive-msg show warn";
        return;
      }
      setRange(autoRangeAction);
      return;
    }
    if (action("toggleTiltSteering")) {
      prevent();
      press("tiltSteering");
      return;
    }
    if (action("cameraTopView")) {
      prevent();
      press("topView");
      return;
    }
    if (action("cameraAutoRotate")) {
      prevent();
      press("autoRotate");
      return;
    }
    if (action("cameraReset")) {
      prevent();
      press("resetView");
      return;
    }
    if (action("cameraRotateLeft")) {
      prevent();
      press("rotateLeft");
      return;
    }
    if (action("cameraRotateRight")) {
      prevent();
      press("rotateRight");
      return;
    }
    if (action("cameraZoomIn")) {
      prevent();
      press("zoomIn");
      return;
    }
    if (action("cameraZoomOut")) {
      prevent();
      press("zoomOut");
      return;
    }
    if (action("saveCockpitView")) {
      prevent();
      press("saveCockpitView");
      return;
    }
    if (action("resetCockpitView")) {
      prevent();
      press("resetCockpitView");
      return;
    }
    if (action("fullscreen")) {
      prevent();
      press("fullscreen");
      return;
    }
    if (action("toggleMultiplayerPanel") && currentExperience === "multiplayer") {
      prevent();
      multiplayerToggle?.click();
      return;
    }
  });
  async function start() {
    try {
      setupRenderer();
      resize();
      window.addEventListener("resize", resize);
      requestAnimationFrame(animate);
      // The interface imports this module only after the player presses Start and
      // describes the session in window.__fpLaunchPlan. Solo and multiplayer both
      // build their own circuit for the chosen settings later, so the placeholder
      // 5 km circuit is skipped and only the selected car is loaded here.
      const launchPlan = window.__fpLaunchPlan || null;
      if (!launchPlan?.deferCircuit) {
        loadTitle.textContent = "Preparing generated circuit…";
        loadSub.textContent = "Building the default 5 km racing circuit from modular road sections…";
        const initialGeneratedMap = await createRandomCircuitMap(scene, THREE, 5, {
          onProgress: ({ phase, completed, total, message }) => {
            if (phase === "assets") {
              loadTitle.textContent = "Loading modular track assets…";
              loadSub.textContent = message;
            } else if (phase === "building") {
              const ratio = total ? completed / total : 1;
              progressBar.style.width = `${Math.round(8 + ratio * 76)}%`;
              loadTitle.textContent = "Generating 5 km circuit…";
              loadSub.textContent = message;
            } else if (phase === "ready") {
              progressBar.style.width = "92%";
              loadTitle.textContent = "Circuit ready";
              loadSub.textContent = message;
            }
          }
        });
        setActiveGeneratedCircuitMap(initialGeneratedMap);
      }
      await loadCarModel(MODEL_INFO[launchPlan?.carId] ? launchPlan.carId : "laferrari");
      syncRemoteProfiles(
        mpClient?.getProfiles?.() || {},
        mpClient?.userId
      );
      renderMultiplayerStats();
    } catch (error) {
      console.error(error);
      setFailure("The 3D viewer could not start. Check your browser supports WebGL and that the Three.js library can load from the internet.");
    }
  }
  try {
    start();
  } catch (error) {
    console.error(error);
    setFailure("The 3D viewer could not start.");
  }
  window.addEventListener(
    "beforeunload",
    () => {
      try {
        if (mpClient?.room) mpClient.disconnect();
      } catch (_) {
      }
      if (environmentTarget) environmentTarget.dispose();
      if (renderer) renderer.dispose();
    }
  );
})();
