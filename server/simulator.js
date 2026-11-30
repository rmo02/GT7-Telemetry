// Simulador fisico 3D a 60 Hz com circuito fechado 3D (X, Y, Z + elevacao real) e 4 categorias de carros!
import { resolveCarInfo } from './gt7Cars.js';

const CAR_PRESETS = {
  gt3: {
    carCode: 3311, // Porsche 911 RSR (991) '17
    maxRpm: 9000,
    minAlertRpm: 7850,
    idleRpm: 3400,
    topSpeed: 282,
    cornerGripG: 2.25,
    rollScale: 0.032,
    pitchScale: 0.024,
    hasTurbo: false,
    gears: [0, 72, 114, 154, 196, 238, 286],
  },
  formula: {
    carCode: 3371, // SF19 Super Formula / Toyota '19
    maxRpm: 10600,
    minAlertRpm: 9200,
    idleRpm: 4200,
    topSpeed: 314,
    cornerGripG: 3.6,
    rollScale: 0.012,
    pitchScale: 0.014,
    hasTurbo: true,
    gears: [0, 88, 136, 180, 224, 268, 318],
  },
  proto: {
    carCode: 296, // Mazda 787B '91
    maxRpm: 9200,
    minAlertRpm: 8000,
    idleRpm: 3600,
    topSpeed: 332,
    cornerGripG: 2.85,
    rollScale: 0.02,
    pitchScale: 0.018,
    hasTurbo: false,
    gears: [0, 92, 152, 212, 272, 336],
  },
  street: {
    carCode: 210, // Nissan R34 GT-R V-spec II Nur '02
    maxRpm: 8000,
    minAlertRpm: 6850,
    idleRpm: 1800,
    topSpeed: 256,
    cornerGripG: 1.45,
    rollScale: 0.058,
    pitchScale: 0.044,
    hasTurbo: true,
    gears: [0, 62, 102, 142, 182, 220, 262],
  },
};

// Pontos-chave (X, Y=elevacao, Z) inspirados em um circuito de alta velocidade com subida tipo Eau Rouge/Raidillon
const WAYPOINTS = [
  [0, 0, -260],
  [140, -2, -260],
  [245, -4, -245], // Frenagem Hairpin La Source
  [275, -3, -195], // Apice Hairpin
  [225, 2, -140],
  [165, 8, -70],   // Descida Eau Rouge
  [145, 28, 15],   // Subida Raidillon (+28m!)
  [155, 42, 115],  // Topo Kemmel (+42m!)
  [165, 44, 265],  // Reta Kemmel
  [145, 41, 345],  // Frenagem Les Combes
  [90, 38, 365],
  [45, 34, 325],
  [-25, 26, 345],  // Bruxelles
  [-95, 18, 310],
  [-135, 10, 215], // Pouhon dupla esquerda rapida
  [-210, 6, 155],
  [-255, 8, 65],
  [-215, 12, -15], // Chicane Fagnes
  [-165, 11, -55],
  [-205, 7, -145], // Stavelot
  [-165, 3, -225], // Blanchimont
  [-85, 1, -268],  // Bus Stop Chicane
  [-45, 0, -242],
];

function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return 0.5 * (
    2 * p1 +
    (-p0 + p2) * t +
    (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
    (-p0 + 3 * p1 - 3 * p2 + p3) * t3
  );
}

function buildClosed3DCircuit(samplesPerSeg = 18) {
  const n = WAYPOINTS.length;
  const rawPts = [];

  for (let i = 0; i < n; i++) {
    const p0 = WAYPOINTS[(i - 1 + n) % n];
    const p1 = WAYPOINTS[i];
    const p2 = WAYPOINTS[(i + 1) % n];
    const p3 = WAYPOINTS[(i + 2) % n];

    for (let s = 0; s < samplesPerSeg; s++) {
      const t = s / samplesPerSeg;
      rawPts.push({
        x: catmullRom(p0[0], p1[0], p2[0], p3[0], t),
        y: catmullRom(p0[1], p1[1], p2[1], p3[1], t),
        z: catmullRom(p0[2], p1[2], p2[2], p3[2], t),
      });
    }
  }

  // Calcula curvatura, tangente, comprimento acumulado e velocidade alvo em cada ponto
  const total = rawPts.length;
  let cumDist = 0;

  for (let i = 0; i < total; i++) {
    const prev = rawPts[(i - 1 + total) % total];
    const curr = rawPts[i];
    const next = rawPts[(i + 1) % total];
    const next2 = rawPts[(i + 4) % total];

    const dx1 = curr.x - prev.x;
    const dz1 = curr.z - prev.z;
    const dy1 = curr.y - prev.y;
    const segLen = Math.hypot(dx1, dy1, dz1) || 1;
    if (i > 0) cumDist += segLen;
    curr.dist = cumDist;
    curr.segLen = segLen;

    const yaw1 = Math.atan2(dx1, dz1);
    const yaw2 = Math.atan2(next.x - curr.x, next.z - curr.z);
    let dYaw = yaw2 - yaw1;
    while (dYaw > Math.PI) dYaw -= Math.PI * 2;
    while (dYaw < -Math.PI) dYaw += Math.PI * 2;

    curr.yaw = yaw2;
    curr.slopePitch = Math.atan2(next.y - curr.y, Math.hypot(next.x - curr.x, next.z - curr.z) || 1);
    curr.curvature = dYaw / segLen; // rad/m

    // Antecipa curvatura a frente para zona de frenagem realista
    const yawAhead = Math.atan2(next2.x - next.x, next2.z - next.z);
    let dYawAhead = yawAhead - yaw2;
    while (dYawAhead > Math.PI) dYawAhead -= Math.PI * 2;
    while (dYawAhead < -Math.PI) dYawAhead += Math.PI * 2;
    curr.upcomingCurv = Math.max(Math.abs(curr.curvature), Math.abs(dYawAhead) * 0.35);
  }

  // Passe reverso para propagar distancia de frenagem suave
  const maxCurvSpeed = rawPts.map((pt) => {
    const k = Math.max(0.0008, Math.abs(pt.curvature));
    const vMs = Math.sqrt(21.5 / k); // ~2.2G lateral
    return Math.min(80, Math.max(21, vMs));
  });

  for (let pass = 0; pass < 2; pass++) {
    for (let i = total - 1; i >= 0; i--) {
      const nextIdx = (i + 1) % total;
      const ds = rawPts[nextIdx].segLen || 4;
      const maxAllowed = Math.sqrt(maxCurvSpeed[nextIdx] ** 2 + 2 * 18.5 * ds);
      if (maxAllowed < maxCurvSpeed[i]) {
        maxCurvSpeed[i] = maxAllowed;
      }
    }
    // Passe progressivo de aceleracao maxima
    for (let i = 0; i < total; i++) {
      const prevIdx = (i - 1 + total) % total;
      const ds = rawPts[i].segLen || 4;
      const maxAccel = Math.sqrt(maxCurvSpeed[prevIdx] ** 2 + 2 * 9.5 * ds);
      if (maxAccel < maxCurvSpeed[i]) {
        maxCurvSpeed[i] = maxAccel;
      }
    }
  }

  for (let i = 0; i < total; i++) {
    const curr = rawPts[i];
    const next = rawPts[(i + 1) % total];
    curr.targetSpeedKmh = maxCurvSpeed[i] * 3.6;
    const dv = maxCurvSpeed[(i + 1) % total] - maxCurvSpeed[i];
    curr.demoBrake = dv < -0.35 ? Math.min(100, Math.round(Math.abs(dv) * 68)) : 0;
    curr.demoThrottle = curr.demoBrake > 10 ? 0 : Math.min(100, Math.round(55 + Math.max(0, dv) * 95));
  }

  return { points: rawPts, totalLength: cumDist + rawPts[0].segLen };
}

const CIRCUIT = buildClosed3DCircuit(18);

export class Gt3Simulator {
  constructor() {
    this.presetKey = 'gt3';
    this.reset();
  }

  setCarPreset(key) {
    if (CAR_PRESETS[key]) {
      this.presetKey = key;
    }
  }

  getTrackSnapshot() {
    const preset = CAR_PRESETS[this.presetKey];
    const speedScale = preset.topSpeed / 282;
    return {
      version: 100 + Object.keys(CAR_PRESETS).indexOf(this.presetKey),
      trackId: 'demo-spa',
      trackName: 'Circuito GP 3D (Simulador)',
      country: 'Belgium',
      lengthM: Math.round(CIRCUIT.totalLength),
      turns: 17,
      elevationM: 48,
      confidence: 'demo',
      isClosed: true,
      basePath: CIRCUIT.points.map((p) => [Number(p.x.toFixed(1)), Number(p.z.toFixed(1))]),
      points: CIRCUIT.points.map((p) => [
        Number(p.x.toFixed(2)),
        Number(p.y.toFixed(2)),
        Number(p.z.toFixed(2)),
        Math.round(p.targetSpeedKmh * speedScale),
        p.demoThrottle,
        p.demoBrake,
      ]),
    };
  }

  reset() {
    this.tick = 0;
    this.distanceAlongLap = 0;
    this.lapTimeSec = 0;
    this.currentLap = 3;
    this.totalLaps = 12;
    this.speedKmh = 225;
    this.fuelLiters = 64.2;
    this.fuelCapacity = 100.0;
    this.bestLapMs = 114620;
    this.lastLapMs = 114985;
    this.position = 2;
    this.totalCars = 16;
    this.latG = 0;
    this.lonG = 0;
    this.vertG = 0;
    this.steeringDeg = 0;
    this.bodyPitch = 0;
    this.bodyRoll = 0;
    this.tireTemps = { fl: 82.0, fr: 83.5, rl: 85.0, rr: 86.2 };
  }

  step(dtSec = 1 / 60) {
    const preset = CAR_PRESETS[this.presetKey];
    const speedScale = preset.topSpeed / 282;
    this.tick++;
    this.lapTimeSec += dtSec;

    const pts = CIRCUIT.points;
    const totalPts = pts.length;

    // Encontra indice atual na spline 3D pela distancia percorrida
    const progress = (this.distanceAlongLap % CIRCUIT.totalLength) / CIRCUIT.totalLength;
    const exactIdx = progress * totalPts;
    const idx0 = Math.floor(exactIdx) % totalPts;
    const idx1 = (idx0 + 1) % totalPts;
    const frac = exactIdx - Math.floor(exactIdx);

    const p0 = pts[idx0];
    const p1 = pts[idx1];
    const lookAhead = pts[(idx0 + 10) % totalPts];

    const posX = p0.x + (p1.x - p0.x) * frac;
    const posY = p0.y + (p1.y - p0.y) * frac;
    const posZ = p0.z + (p1.z - p0.z) * frac;

    let dYaw = p1.yaw - p0.yaw;
    while (dYaw > Math.PI) dYaw -= Math.PI * 2;
    while (dYaw < -Math.PI) dYaw += Math.PI * 2;
    const yaw = p0.yaw + dYaw * frac;
    const slopePitch = p0.slopePitch + (p1.slopePitch - p0.slopePitch) * frac;
    const curvature = p0.curvature + (p1.curvature - p0.curvature) * frac;

    const targetSpeed = Math.min(preset.topSpeed, p0.targetSpeedKmh * speedScale);
    const prevSpeed = this.speedKmh;
    const speedDiff = targetSpeed - this.speedKmh;

    let throttle = 0;
    let brake = 0;
    if (speedDiff > 2.2) {
      throttle = Math.min(100, Math.max(42, speedDiff * 5.2));
      const accel = (52 * speedScale - this.speedKmh * 0.12) * (throttle / 100);
      this.speedKmh += accel * dtSec;
    } else if (speedDiff < -2.2) {
      brake = Math.min(100, Math.max(20, Math.abs(speedDiff) * 3.1));
      throttle = brake < 35 ? 12 : 0;
      const decel = 92 * (preset.cornerGripG / 2.25) * (brake / 100);
      this.speedKmh = Math.max(48, this.speedKmh - decel * dtSec);
    } else {
      throttle = Math.min(100, Math.max(25, 74 + speedDiff * 8));
      brake = 0;
      this.speedKmh += speedDiff * 2.5 * dtSec;
    }

    const speedMs = this.speedKmh / 3.6;
    const prevDist = this.distanceAlongLap;
    this.distanceAlongLap += speedMs * dtSec;

    if (
      Math.floor(this.distanceAlongLap / CIRCUIT.totalLength) >
      Math.floor(prevDist / CIRCUIT.totalLength)
    ) {
      // Concluiu volta no circuito 3D!
      const lapMs = Math.round(this.lapTimeSec * 1000);
      if (lapMs > 35000) {
        this.lastLapMs = lapMs;
        if (lapMs < this.bestLapMs || this.bestLapMs <= 0) {
          this.bestLapMs = lapMs;
        }
      }
      this.lapTimeSec = 0;
      this.currentLap = this.currentLap >= this.totalLaps ? 1 : this.currentLap + 1;
      if (this.currentLap === 1) this.fuelLiters = 75.0;
    }

    // Selecao de marcha dinamica conforme preset
    const gears = preset.gears;
    const maxGear = gears.length - 1;
    let gearNum = 1;
    for (let g = 1; g <= maxGear; g++) {
      if (this.speedKmh <= gears[g] || g === maxGear) {
        gearNum = g;
        break;
      }
    }

    // Marcha sugerida olhando curva logo a frente
    const aheadTargetSpeed = Math.min(preset.topSpeed, lookAhead.targetSpeedKmh * speedScale);
    let aheadGear = 1;
    for (let g = 1; g <= maxGear; g++) {
      if (aheadTargetSpeed <= gears[g] || g === maxGear) {
        aheadGear = g;
        break;
      }
    }
    const suggestedGear = aheadGear < gearNum ? aheadGear : null;

    const gearMin = gearNum === 1 ? 0 : gears[gearNum - 1] * 0.72;
    const gearMax = gears[gearNum];
    const gearRatioPos = Math.max(0, Math.min(1.02, (this.speedKmh - gearMin) / Math.max(10, gearMax - gearMin)));
    const rpm = Math.round(preset.idleRpm + gearRatioPos * (preset.maxRpm - preset.idleRpm));
    const revLimiterBlink = rpm >= preset.maxRpm - 115;

    // Forcas G 3D, esterco do volante e atitude dinamica da carroceria (Pitch / Roll)
    const rawLonG = ((this.speedKmh - prevSpeed) / 3.6 / dtSec) / 9.81;
    const rawLatG = ((speedMs * speedMs * curvature) / 9.81) * (preset.cornerGripG / 2.25);
    this.lonG = this.lonG * 0.78 + Math.max(-3.6, Math.min(2.2, rawLonG)) * 0.22;
    this.latG = this.latG * 0.82 + Math.max(-3.8, Math.min(3.8, rawLatG)) * 0.18;
    this.vertG = this.vertG * 0.8 + Math.sin(this.tick * 0.28) * 0.18 * 0.2;

    const targetSteer = Math.max(-165, Math.min(165, -curvature * 4200));
    this.steeringDeg = this.steeringDeg * 0.78 + targetSteer * 0.22;

    // Mergulho frontal na frenagem (pitch > 0 ou < 0) e rolagem lateral nas curvas
    const dynPitch = -this.lonG * preset.pitchScale;
    const dynRoll = this.latG * preset.rollScale;
    this.bodyPitch = this.bodyPitch * 0.8 + (slopePitch + dynPitch) * 0.2;
    this.bodyRoll = this.bodyRoll * 0.8 + dynRoll * 0.2;

    // Consumo e temperatura de pneus
    this.fuelLiters = Math.max(1.4, this.fuelLiters - (0.044 * (throttle / 100) + 0.005) * dtSec);

    const brakeHeat = (brake / 100) * 2.1;
    const leftLoad = Math.max(0, -this.latG) * 1.5;
    const rightLoad = Math.max(0, this.latG) * 1.5;
    const tractionHeat = (throttle / 100) * (gearNum <= 2 ? 1.6 : 0.55);

    this.tireTemps.fl += (78 + brakeHeat * 6 + rightLoad * 5 - this.tireTemps.fl) * dtSec * 0.55;
    this.tireTemps.fr += (78 + brakeHeat * 6 + leftLoad * 5 - this.tireTemps.fr) * dtSec * 0.55;
    this.tireTemps.rl += (82 + tractionHeat * 5 + rightLoad * 4.5 - this.tireTemps.rl) * dtSec * 0.55;
    this.tireTemps.rr += (82 + tractionHeat * 5 + leftLoad * 4.5 - this.tireTemps.rr) * dtSec * 0.55;

    const flLock = brake > 89 && Math.abs(this.latG) > 0.5;
    const rrSpin = throttle > 88 && gearNum <= 2 && Math.abs(this.latG) > 1.15;
    const wheelRps = speedMs / 0.33;

    const fuelPerLap = 2.85;
    const lapsRemaining = Number((this.fuelLiters / fuelPerLap).toFixed(1));

    return {
      source: 'simulator',
      packetType: '~',
      timestamp: Date.now(),
      packetId: this.tick,
      carCode: preset.carCode,
      car: resolveCarInfo(preset.carCode),
      speedKmh: Math.round(this.speedKmh),
      speedExact: Number(this.speedKmh.toFixed(1)),
      calcMaxSpeed: preset.topSpeed,
      rpm,
      minAlertRpm: preset.minAlertRpm,
      maxAlertRpm: preset.maxRpm,
      rpmPct: Number(Math.min(100, (rpm / preset.maxRpm) * 100).toFixed(1)),
      gear: String(gearNum),
      suggestedGear,
      throttle: Number(throttle.toFixed(1)),
      brake: Number(brake.toFixed(1)),
      rawThrottle: Number(throttle.toFixed(1)),
      rawBrake: Number(brake.toFixed(1)),
      clutch: 0,
      steeringDeg: Number(this.steeringDeg.toFixed(1)),
      ffbTorque: Number((this.latG * 0.35).toFixed(2)),
      gearbox: {
        ratios: [3.12, 2.28, 1.78, 1.44, 1.21, 1.03],
        topSpeedKmh: preset.topSpeed,
        clutchPedal: 0,
        clutchEngagement: 100,
        gearboxRpm: rpm,
      },
      fuel: {
        liters: Number(this.fuelLiters.toFixed(1)),
        capacity: this.fuelCapacity,
        pct: Number(((this.fuelLiters / this.fuelCapacity) * 100).toFixed(1)),
        perLap: fuelPerLap,
        lapsRemaining,
      },
      engine: {
        hasTurbo: preset.hasTurbo,
        turboBar: preset.hasTurbo ? Number((-0.35 + (throttle / 100) * 1.65).toFixed(2)) : 0,
        oilPressure: Number((2.4 + (rpm / preset.maxRpm) * 4.6).toFixed(1)),
        waterTemp: Math.round(86 + (rpm / preset.maxRpm) * 5),
        oilTemp: Math.round(104 + (rpm / preset.maxRpm) * 8),
      },
      tires: {
        fl: {
          temp: Number(this.tireTemps.fl.toFixed(1)),
          susp: Math.round(58 - brake * 0.16 - Math.max(0, this.latG) * 7),
          rps: Number((flLock ? wheelRps * 0.72 : wheelRps).toFixed(1)),
          wheelSpeedKmh: Math.round(flLock ? this.speedKmh * 0.75 : this.speedKmh),
          slipRatio: flLock ? -0.25 : 0.0,
          status: flLock ? 'lock' : 'ok',
        },
        fr: {
          temp: Number(this.tireTemps.fr.toFixed(1)),
          susp: Math.round(58 - brake * 0.16 - Math.max(0, -this.latG) * 7),
          rps: Number(wheelRps.toFixed(1)),
          wheelSpeedKmh: Math.round(this.speedKmh),
          slipRatio: 0.0,
          status: 'ok',
        },
        rl: {
          temp: Number(this.tireTemps.rl.toFixed(1)),
          susp: Math.round(62 + brake * 0.11 - Math.max(0, this.latG) * 6),
          rps: Number(wheelRps.toFixed(1)),
          wheelSpeedKmh: Math.round(this.speedKmh),
          slipRatio: 0.0,
          status: 'ok',
        },
        rr: {
          temp: Number(this.tireTemps.rr.toFixed(1)),
          susp: Math.round(62 + brake * 0.11 - Math.max(0, -this.latG) * 6),
          rps: Number((rrSpin ? wheelRps * 1.24 : wheelRps).toFixed(1)),
          wheelSpeedKmh: Math.round(rrSpin ? this.speedKmh * 1.2 : this.speedKmh),
          slipRatio: rrSpin ? 0.2 : 0.0,
          status: rrSpin ? 'spin' : 'ok',
        },
      },
      timing: {
        currentLap: this.currentLap,
        totalLaps: this.totalLaps,
        currentLapMs: Math.round(this.lapTimeSec * 1000),
        bestLapMs: this.bestLapMs,
        lastLapMs: this.lastLapMs,
        deltaLastBestMs: this.lastLapMs - this.bestLapMs,
        liveDeltaMs: Math.round(Math.sin(progress * Math.PI * 4) * 280 - 95),
        lapProgress: Number(progress.toFixed(3)),
        sectors: {
          current: [
            progress > 0.333 ? 36420 : null,
            progress > 0.666 ? 41210 : null,
            null,
          ],
          last: [36580, 41390, 37015],
          best: [36390, 41180, 36910],
          optimalLapMs: 114480,
        },
        lapHistory: [
          { lap: 2, timeMs: 114985, s1Ms: 36580, s2Ms: 41390, s3Ms: 37015, topSpeedKmh: 278, fuelUsed: 2.86, avgTireTemp: 84.3, isBest: false },
          { lap: 1, timeMs: 114620, s1Ms: 36390, s2Ms: 41180, s3Ms: 37050, topSpeedKmh: 280, fuelUsed: 2.84, avgTireTemp: 82.8, isBest: true },
        ],
        position: this.position,
        totalCars: this.totalCars,
        dayProgressionMs: 54000000 + this.tick * 166,
      },
      coach: {
        fullThrottlePct: 62,
        trailBrakePct: 16,
        coastingPct: 4,
        balance: Math.round(this.latG * 12),
        gripPct: rrSpin || flLock ? 84 : 97,
        lastBraking: { fromKmh: 274, toKmh: 82, distM: 114 },
      },
      surface: {
        slopeDeg: Number(Math.abs((slopePitch * 180) / Math.PI).toFixed(1)),
        bankingDeg: Number((curvature * 95).toFixed(1)),
      },
      environment: {
        trackClock: (() => {
          const ms = 54000000 + this.tick * 166;
          const sec = Math.floor(ms / 1000) % 86400;
          return `${String(Math.floor(sec / 3600)).padStart(2, '0')}:${String(Math.floor((sec % 3600) / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`;
        })(),
        timeMultiplier: 10,
      },
      gForce: {
        lon: Number(this.lonG.toFixed(2)),
        lat: Number(this.latG.toFixed(2)),
        vert: Number(this.vertG.toFixed(2)),
      },
      attitude: {
        pitch: Number(this.bodyPitch.toFixed(4)),
        yaw: Number(yaw.toFixed(4)),
        roll: Number(this.bodyRoll.toFixed(4)),
        north: 0,
      },
      velocity: {
        x: Number((Math.sin(yaw) * speedMs).toFixed(2)),
        y: Number((Math.sin(slopePitch) * speedMs).toFixed(2)),
        z: Number((Math.cos(yaw) * speedMs).toFixed(2)),
      },
      bodyHeightMm: Math.round(60 - (this.speedKmh / 300) * 16),
      coords: {
        x: Number(posX.toFixed(2)),
        y: Number(posY.toFixed(2)),
        z: Number(posZ.toFixed(2)),
      },
      newTrackPoint: null,
      trackCompletedJustNow: false,
      flags: {
        inRace: true,
        isPaused: false,
        isLoading: false,
        inGear: true,
        revLimiterBlink,
        handbrake: false,
        lights: true,
        highBeam: false,
        lowBeam: true,
        asmActive: false,
        tcsActive: rrSpin,
      },
    };
  }
}
