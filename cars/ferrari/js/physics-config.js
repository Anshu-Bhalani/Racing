/**
 * LaFerrari starting values for the active four-wheel solver and suspension.
 * SI units throughout; calibration estimates, not manufacturer-certified data.
 */
export default Object.freeze({
  units: 'SI',
  calibrationStatus: 'stage-5-braking-assists-and-rear-lsd-added; simulation-calibrations-marked-as-estimates',
  massKg: 1585,
  wheelbaseM: 2.665,
  trackWidthFrontM: 1.665,
  trackWidthRearM: 1.660,
  centreOfGravityHeightM: 0.48,
  staticFrontWeightFraction: 0.41,
  yawInertiaKgM2: 2850,
  yawDampingNmPerRadps: 210,
  wheelInertiaKgM2: 1.48,
  rollingResistanceCoefficient: 0.013,
  wheelRadiusFrontM: 0.345,
  wheelRadiusRearM: 0.350,
  powertrain: {
    layout: 'mid-engine-rear-wheel-drive',
    drivenAxle: 'rear',
    peakCombinedPowerW: 708000, // 800 hp V12 + 120 kW HY-KERS; published values rounded
    peakCombinedTorqueNm: 1000, // combined peak torque is not stated in the public reference; simulation estimate
    forwardGearCount: 7,
    engine: {
      type: 'naturally-aspirated-v12',
      displacementCc: 6262,
      peakPowerW: 588000, // approximately 800 hp; manufacturer-published rating
      peakPowerRpm: 9000, // simulation map calibration point; detailed LaFerrari OEM map is not public
      peakPowerRpmStatus: 'estimated-torque-map-calibration-point',
      maximumRpm: 9250, // published maximum engine speed
      maximumRpmStatus: 'manufacturer-published-maximum-engine-speed',
      idleRpmStatus: 'estimated-calibration-value',
      idleRpm: 1000, // simulation calibration estimate
      redlineRpmStatus: 'manufacturer-published-maximum-engine-speed-used-as-simulated-redline',
      redlineRpm: 9250,
      limiterRpm: 9100, // estimated soft limiter below the published maximum
      limiterRpmStatus: 'estimated-simulation-soft-limiter',
      inertiaStatus: 'estimated-rotating-assembly-inertia',
      inertiaKgM2: 0.82, // estimated rotating assembly inertia
      frictionBaseTorqueNm: 20,
      frictionTorquePerRPM: 0.0018,
      engineBrakeTorqueNm: 44,
      idleGovernorNmPerRPM: 0.95,
      idleGovernorMaxTorqueNm: 190,
      stallRecoveryRPM: 570,
      torqueCurveStatus: 'estimated-shape-scaled-to-published-800-hp-rating',
      torqueCurve: [
        { rpm: 1000, torqueNm: 310 },
        { rpm: 2000, torqueNm: 440 },
        { rpm: 3000, torqueNm: 545 },
        { rpm: 4500, torqueNm: 640 },
        { rpm: 6000, torqueNm: 690 },
        { rpm: 6750, torqueNm: 700 },
        { rpm: 7800, torqueNm: 680 },
        { rpm: 8500, torqueNm: 650 },
        { rpm: 9000, torqueNm: 624 }
      ],
      thermal: {
        calibrationStatus: 'estimated-engine-thermal-response-for-simulator-warnings-not-oem-coolant-data',
        ambientTemperatureC: 25,
        initialTemperatureC: 82,
        thermalCapacityJPerC: 225000,
        combustionHeatFraction: 0.19,
        idleHeatPowerW: 3200,
        baseCoolingWPerC: 155,
        airflowCoolingWPerC: 720,
        warningTemperatureC: 112,
        criticalTemperatureC: 126
      }
    },
    transmission: {
      kind: 'dual-clutch',
      type: 'seven-speed-dual-clutch',
      gearRatiosStatus: 'estimated-ratios-public-factory-ratio-set-not-found',
      finalDriveRatioStatus: 'estimated-ratio-public-factory-value-not-found',
      reverseRatioStatus: 'estimated-ratio-public-factory-value-not-found',
      shiftTimeStatus: 'estimated-simulation-calibration-not-published',
      gearRatios: [3.00, 2.19, 1.62, 1.28, 1.03, 0.84, 0.70],
      reverseRatio: 2.90,
      finalDriveRatio: 4.85,
      efficiency: 0.92,
      shiftTimeSeconds: 0.12,
      clutchCapacityNm: 1450,
      clutchDampingNmPerRadps: 22,
      clutchLaunchReserveNm: 18,
      revMatching: false
    },
    hybrid: {
      enabled: true,
      system: 'HY-KERS',
      motorPowerW: 120000, // Ferrari-published 120 kW electric power unit
      motorPeakTorqueNm: 250, // torque estimate; full motor torque map not public in source
      batteryCapacityKWh: 2.3, // Ferrari-published capacity
      initialStateOfCharge: 0.82, // simulator starting SOC estimate
      minimumAssistSoc: 0.12,
      motorEfficiency: 0.93,
      regenEfficiency: 0.78,
      regenMaxPowerW: 85000, // regeneration limit estimate
      regenBrakeShare: 0.42,
      regenTaperSocRange: 0.18
    }
  },
  tyres: {
    front: {
      nominalWidthM: 0.265,
      aspectRatio: 0.35,
      rimDiameterM: 0.508,
      frictionCoefficient: 1.62,
      accelerationGripScale: 0.98,
      brakingGripScale: 1.02,
      lateralGripScale: 1.0,
      longitudinalStiffnessNPerSlip: 10800,
      corneringStiffnessNPerRad: 84000,
      loadSensitivityExponent: 0.055,
      referenceLoadN: 3200,
      relaxationTimeSeconds: 0.035
    },
    rear: {
      nominalWidthM: 0.345,
      aspectRatio: 0.30,
      rimDiameterM: 0.508,
      frictionCoefficient: 1.70,
      accelerationGripScale: 1.04,
      brakingGripScale: 0.99,
      lateralGripScale: 1.0,
      longitudinalStiffnessNPerSlip: 11600,
      corneringStiffnessNPerRad: 92000,
      loadSensitivityExponent: 0.055,
      referenceLoadN: 4100,
      relaxationTimeSeconds: 0.032
    },
    frictionScale: 1,
    minimumSlipSpeedMps: 2.2,
    thermal: { ambientTemperatureC: 25, thermalCapacityJPerC: 40000, coolingCoefficientWPerC: 8.0, slipWorkToHeatFraction: 0.18 }, // estimated tyre thermal response calibration
    defaultCompound: 'medium',
    coldPressureKPa: { front: 210, rear: 220 },
    targetHotPressureKPa: { front: 228, rear: 238 },
    compounds: {
      soft: { dryGripScale: 1.055, wetGripScale: 0.73, optimalTemperatureC: 94, temperatureWindowC: 32, wearFractionPerKm: 0.0075, slipWearFractionPerMJ: 0.0012 },
      medium: { dryGripScale: 1.015, wetGripScale: 0.81, optimalTemperatureC: 88, temperatureWindowC: 38, wearFractionPerKm: 0.0048, slipWearFractionPerMJ: 0.00085 },
      hard: { dryGripScale: 0.975, wetGripScale: 0.84, optimalTemperatureC: 82, temperatureWindowC: 44, wearFractionPerKm: 0.0028, slipWearFractionPerMJ: 0.00055 },
      intermediate: { dryGripScale: 0.965, wetGripScale: 1.025, optimalTemperatureC: 72, temperatureWindowC: 34, wearFractionPerKm: 0.0044, slipWearFractionPerMJ: 0.00075 },
      wet: { dryGripScale: 0.89, wetGripScale: 1.075, optimalTemperatureC: 62, temperatureWindowC: 30, wearFractionPerKm: 0.0052, slipWearFractionPerMJ: 0.0009 }
    },
  },
  suspension: {
    frontSpringRateNPerM: 95000,
    rearSpringRateNPerM: 110000,
    frontDampingNsPerM: 6500,
    rearDampingNsPerM: 7200,
    frontAntiRollRateNPerM: 22500,
    rearAntiRollRateNPerM: 25500,
    frontMaxCompressionM: 0.110,
    rearMaxCompressionM: 0.115,
    frontMaxDroopM: 0.075,
    rearMaxDroopM: 0.080,
    frontBumpStopStartM: 0.088,
    rearBumpStopStartM: 0.093,
    frontBumpStopRateNPerM: 850000,
    rearBumpStopRateNPerM: 900000,
    frontRollStiffnessFraction: 0.50,
    unsprungMassPerWheelKg: 43,
    heaveNaturalFrequencyHz: 7.5,
    pitchNaturalFrequencyHz: 6.5,
    rollNaturalFrequencyHz: 7.2,
    bodyDampingRatio: 0.96
  },
  braking: {
    frontDiscRadiusM: 0.19,
    rearDiscRadiusM: 0.18,
    maximumHydraulicPressurePa: 14000000,
    maximumDecelerationMps2: 14,
    maximumWheelTorqueNm: 2600,
    frontDiscThermalCapacityJPerC: 4600, // estimated per-rotor thermal capacity
    rearDiscThermalCapacityJPerC: 3900, // estimated per-rotor thermal capacity
    coolingCoefficientWPerC: 24, // estimated airflow cooling coefficient
    ambientTemperatureC: 25,
    fadeStartTemperatureC: 520, // estimated pad fade threshold
    fadeEndTemperatureC: 850, // estimated severe fade threshold
    minimumFadeFactor: 0.55,
    absTargetSlipRatio: 0.145,
    absPressureReleasePerSecond: 18,
    absPressureBuildPerSecond: 3.2,
    frontBias: 0.62
  },
  differential: {
    enabled: true,
    type: 'mechanical-limited-slip',
    calibrationStatus: 'estimated-simulation-locking-characteristics-not-oem-published',
    accelerationLockFraction: 0.42,
    decelerationLockFraction: 0.24,
    preloadTorqueNm: 72,
    lockGainNmPerRadps: 10.5,
    maximumTorqueBiasRatio: 2.8
  },
  aerodynamics: {
    calibrationStatus: 'estimated-simulation-aero-coefficients-not-wind-tunnel-data',
    dragCoefficient: 0.32,
    frontalAreaM2: 2.05,
    downforceCoefficient: 0.25,
    referenceAreaM2: 2.05,
    frontDownforceFraction: 0.42,
    sideAreaM2: 1.65,
    sideForceCoefficient: 0.28,
    aeroCentreZFromCgM: -0.12,
    rearWing: {
      type: 'active-hypercar-rear-wing',
      minimumAngleDeg: 2,
      maximumAngleDeg: 18,
      baseAngleDeg: 8,
      defaultAdjustment: 0.42,
      dragCoefficientPerDegree: 0.0024,
      downforceCoefficientPerDegree: 0.012,
      balanceShiftAtMaximumAngle: 0.045,
      calibrationStatus: 'estimated-wing-angle-and-coefficients-not-oem-aero-map'
    }
  },
  endurance: {
    calibrationStatus: 'estimated-endurance-capacity-and-consumption-model-not-oem-race-homologation-data',
    enabledByDefault: false,
    fuel: {
      tankCapacityL: 86.0,
      densityKgPerL: 0.745,
      brakeSpecificFuelConsumptionGPerKWh: 292,
      idleConsumptionLph: 0.75,
      reserveL: 9.0,
      refuelRateLps: 1.8
    },
    defaultTyreCompound: 'medium',
    tyres: { pressureTemperatureRatio: 0.42 },
    pit: { laneWidthM: 3.4, parallelLengthM: 180, pitSpeedLimitKmh: 60, tyreChangeSeconds: 3.6, repairPointsPerSecond: 7.5 }
  }});
