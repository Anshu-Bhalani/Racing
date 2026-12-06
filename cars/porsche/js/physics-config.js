/**
 * Porsche 911 GT3 R (992) starting values for the active four-wheel solver and suspension.
 * SI units throughout; calibration estimates, not manufacturer-certified data.
 */
export default Object.freeze({
  units: 'SI',
  calibrationStatus: 'stage-5-braking-assists-and-rear-lsd-added; simulation-calibrations-marked-as-estimates',
  massKg: 1250,
  wheelbaseM: 2.507, // Porsche GT3 R (992) published wheelbase
  trackWidthFrontM: 1.70,
  trackWidthRearM: 1.68,
  centreOfGravityHeightM: 0.43,
  staticFrontWeightFraction: 0.42,
  yawInertiaKgM2: 2210,
  yawDampingNmPerRadps: 165,
  wheelInertiaKgM2: 1.32,
  rollingResistanceCoefficient: 0.012,
  wheelRadiusFrontM: 0.345,
  wheelRadiusRearM: 0.350,
  powertrain: {
    layout: 'rear-engine-rear-wheel-drive',
    drivenAxle: 'rear',
    peakCombinedPowerW: 416000, // Porsche-published approximate 416 kW GT3 R output
    peakCombinedTorqueNm: 480, // estimated; GT3 R public specification does not state peak torque
    forwardGearCount: 6,
    engine: {
      type: 'naturally-aspirated-flat-six',
      displacementCc: 4194, // Porsche-published GT3 R 992 displacement
      peakPowerW: 416000, // Porsche-published approximate output (BoP-dependent)
      peakPowerRpm: 9250, // estimate: aligned to the published 9250 rpm maximum because the peak-power rpm is not separately published
      peakPowerRpmStatus: 'estimated-peak-power-point-not-published',
      maximumRpm: 9250, // Porsche-published maximum engine speed
      maximumRpmStatus: 'manufacturer-published-maximum-engine-speed',
      idleRpmStatus: 'estimated-calibration-value',
      idleRpm: 1100, // simulation calibration estimate
      redlineRpmStatus: 'manufacturer-published-maximum-engine-speed-used-as-simulated-redline',
      redlineRpm: 9250,
      limiterRpm: 9180, // estimated soft limiter just below the published maximum
      limiterRpmStatus: 'estimated-simulation-soft-limiter',
      inertiaStatus: 'estimated-rotating-assembly-inertia',
      inertiaKgM2: 0.58, // estimated rotating assembly inertia
      frictionBaseTorqueNm: 18,
      frictionTorquePerRPM: 0.0017,
      engineBrakeTorqueNm: 52,
      idleGovernorNmPerRPM: 0.9,
      idleGovernorMaxTorqueNm: 165,
      stallRecoveryRPM: 620,
      torqueCurveStatus: 'estimated-shape-constrained-by-published-416-kw-and-9250-rpm-data',
      torqueCurve: [
        { rpm: 1100, torqueNm: 250 },
        { rpm: 2000, torqueNm: 325 },
        { rpm: 3000, torqueNm: 385 },
        { rpm: 4200, torqueNm: 430 },
        { rpm: 5500, torqueNm: 460 },
        { rpm: 6500, torqueNm: 475 },
        { rpm: 7500, torqueNm: 465 },
        { rpm: 8500, torqueNm: 452 },
        { rpm: 9250, torqueNm: 430 }
      ],
      thermal: {
        calibrationStatus: 'estimated-engine-thermal-response-for-simulator-warnings-not-oem-coolant-data',
        ambientTemperatureC: 25,
        initialTemperatureC: 82,
        thermalCapacityJPerC: 190000,
        combustionHeatFraction: 0.205,
        idleHeatPowerW: 2850,
        baseCoolingWPerC: 165,
        airflowCoolingWPerC: 820,
        warningTemperatureC: 118,
        criticalTemperatureC: 132
      }
    },
    transmission: {
      kind: 'sequential-dog',
      type: 'six-speed-sequential-dog-type',
      gearRatiosStatus: 'estimated-ratios-public-factory-ratio-set-not-found',
      finalDriveRatioStatus: 'estimated-ratio-public-factory-value-not-found',
      reverseRatioStatus: 'estimated-ratio-public-factory-value-not-found',
      shiftTimeStatus: 'estimated-simulation-calibration-not-published',
      gearRatios: [2.85, 2.10, 1.62, 1.30, 1.08, 0.89],
      reverseRatio: 2.75,
      finalDriveRatio: 4.85,
      efficiency: 0.94,
      shiftTimeSeconds: 0.085,
      clutchCapacityNm: 1100,
      clutchDampingNmPerRadps: 25,
      clutchLaunchReserveNm: 14,
      revMatching: true,
      revMatchBlipMaxTorqueNm: 165,
      revMatchGainNmPerRadps: 0.58
    },
    hybrid: { enabled: false }
  },
  tyres: {
    front: {
      nominalWidthM: 0.300,
      aspectRatio: 0.68,
      rimDiameterM: 0.457,
      frictionCoefficient: 1.72,
      accelerationGripScale: 0.98,
      brakingGripScale: 1.04,
      lateralGripScale: 1.0,
      longitudinalStiffnessNPerSlip: 11200,
      corneringStiffnessNPerRad: 88000,
      loadSensitivityExponent: 0.06,
      referenceLoadN: 2850,
      relaxationTimeSeconds: 0.032
    },
    rear: {
      nominalWidthM: 0.310,
      aspectRatio: 0.68,
      rimDiameterM: 0.457,
      frictionCoefficient: 1.82,
      accelerationGripScale: 1.06,
      brakingGripScale: 0.98,
      lateralGripScale: 1.0,
      longitudinalStiffnessNPerSlip: 12000,
      corneringStiffnessNPerRad: 96000,
      loadSensitivityExponent: 0.06,
      referenceLoadN: 3600,
      relaxationTimeSeconds: 0.030
    },
    frictionScale: 1,
    minimumSlipSpeedMps: 2.0,
    thermal: { ambientTemperatureC: 25, thermalCapacityJPerC: 36500, coolingCoefficientWPerC: 8.8, slipWorkToHeatFraction: 0.18 }, // estimated tyre thermal response calibration
    defaultCompound: 'medium',
    coldPressureKPa: { front: 178, rear: 188 },
    targetHotPressureKPa: { front: 198, rear: 208 },
    compounds: {
      soft: { dryGripScale: 1.055, wetGripScale: 0.73, optimalTemperatureC: 94, temperatureWindowC: 32, wearFractionPerKm: 0.0075, slipWearFractionPerMJ: 0.0012 },
      medium: { dryGripScale: 1.015, wetGripScale: 0.81, optimalTemperatureC: 88, temperatureWindowC: 38, wearFractionPerKm: 0.0048, slipWearFractionPerMJ: 0.00085 },
      hard: { dryGripScale: 0.975, wetGripScale: 0.84, optimalTemperatureC: 82, temperatureWindowC: 44, wearFractionPerKm: 0.0028, slipWearFractionPerMJ: 0.00055 },
      intermediate: { dryGripScale: 0.965, wetGripScale: 1.025, optimalTemperatureC: 72, temperatureWindowC: 34, wearFractionPerKm: 0.0044, slipWearFractionPerMJ: 0.00075 },
      wet: { dryGripScale: 0.89, wetGripScale: 1.075, optimalTemperatureC: 62, temperatureWindowC: 30, wearFractionPerKm: 0.0052, slipWearFractionPerMJ: 0.0009 }
    },
  },
  suspension: {
    frontSpringRateNPerM: 105000,
    rearSpringRateNPerM: 120000,
    frontDampingNsPerM: 7000,
    rearDampingNsPerM: 7800,
    frontAntiRollRateNPerM: 29000,
    rearAntiRollRateNPerM: 33500,
    frontMaxCompressionM: 0.090,
    rearMaxCompressionM: 0.095,
    frontMaxDroopM: 0.060,
    rearMaxDroopM: 0.065,
    frontBumpStopStartM: 0.072,
    rearBumpStopStartM: 0.077,
    frontBumpStopRateNPerM: 1050000,
    rearBumpStopRateNPerM: 1100000,
    frontRollStiffnessFraction: 0.55,
    unsprungMassPerWheelKg: 39,
    heaveNaturalFrequencyHz: 8.5,
    pitchNaturalFrequencyHz: 7.5,
    rollNaturalFrequencyHz: 8.2,
    bodyDampingRatio: 0.98
  },
  braking: {
    frontDiscRadiusM: 0.19,
    rearDiscRadiusM: 0.18,
    maximumHydraulicPressurePa: 15000000,
    maximumDecelerationMps2: 14,
    maximumWheelTorqueNm: 2500,
    frontDiscThermalCapacityJPerC: 5100, // estimated racing rotor thermal capacity
    rearDiscThermalCapacityJPerC: 4300, // estimated racing rotor thermal capacity
    coolingCoefficientWPerC: 29, // estimated high-speed brake cooling coefficient
    ambientTemperatureC: 25,
    fadeStartTemperatureC: 600, // estimated racing-pad fade threshold
    fadeEndTemperatureC: 920, // estimated severe fade threshold
    minimumFadeFactor: 0.60,
    absTargetSlipRatio: 0.135,
    absPressureReleasePerSecond: 20,
    absPressureBuildPerSecond: 3.5,
    frontBias: 0.64
  },
  differential: {
    enabled: true,
    type: 'mechanical-racing-limited-slip',
    calibrationStatus: 'estimated-simulation-locking-characteristics-not-oem-published',
    accelerationLockFraction: 0.62,
    decelerationLockFraction: 0.38,
    preloadTorqueNm: 105,
    lockGainNmPerRadps: 14,
    maximumTorqueBiasRatio: 3.2
  },
  aerodynamics: {
    calibrationStatus: 'estimated-gt3-aero-coefficients-not-wind-tunnel-data',
    dragCoefficient: 0.36,
    frontalAreaM2: 1.95,
    downforceCoefficient: 1.10,
    referenceAreaM2: 1.95,
    frontDownforceFraction: 0.40,
    sideAreaM2: 1.55,
    sideForceCoefficient: 0.34,
    aeroCentreZFromCgM: -0.18,
    rearWing: {
      type: 'gt3-adjustable-rear-wing',
      minimumAngleDeg: 4,
      maximumAngleDeg: 16,
      baseAngleDeg: 10,
      defaultAdjustment: 0.55,
      dragCoefficientPerDegree: 0.0035,
      downforceCoefficientPerDegree: 0.035,
      balanceShiftAtMaximumAngle: 0.06,
      calibrationStatus: 'estimated-wing-angle-and-coefficients-not-oem-aero-map'
    }
  },
  endurance: {
    calibrationStatus: 'estimated-endurance-capacity-and-consumption-model-not-oem-race-homologation-data',
    enabledByDefault: false,
    fuel: {
      tankCapacityL: 110.0,
      densityKgPerL: 0.745,
      brakeSpecificFuelConsumptionGPerKWh: 282,
      idleConsumptionLph: 0.85,
      reserveL: 12.0,
      refuelRateLps: 2.0
    },
    defaultTyreCompound: 'medium',
    tyres: { pressureTemperatureRatio: 0.42 },
    pit: { laneWidthM: 3.4, parallelLengthM: 180, pitSpeedLimitKmh: 60, tyreChangeSeconds: 3.6, repairPointsPerSecond: 7.5 }
  }});
