// Parser binario completo do Gran Turismo 7 (Pacotes A=296B, B=316B, ~=344B)
// Inclui:
// - Reset automatico instantaneo ao trocar de pista / sair para o menu / teleporte
// - Relacao das 8 marchas, embreagem, RPM do cambio, inclinacao do asfalto (banking/rampa)
// - Setores S1/S2/S3, Volta Ideal (Optimal), Delta em tempo real metro a metro, Historico de Voltas, Estilo de Pilotagem e Indice de Aderencia!

import { GT7_MAGIC } from './salsa20.js';
import { resolveCarInfo } from './gt7Cars.js';
import {
  detectGt7TrackFromPoints,
  getGt7TrackById,
  measureTrackFitError,
  projectLapProgress,
} from './gt7Tracks.js';

function formatDayClock(ms) {
  if (ms === null || ms === undefined || ms < 0) return '12:00:00';
  const totalSec = Math.floor(ms / 1000) % 86400;
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export class TelemetrySessionTracker {
  constructor() {
    this.reset();
  }

  reset() {
    this.lastLapNumber = -1;
    this.accumulatedLapMs = 0;
    this.lastTickTimestamp = null;
    this.lapStartFuel = null;
    this.fuelHistory = [];
    this.prevSpeedMs = 0;
    this.prevTimeMs = null;
    this.smoothLonG = 0;
    this.smoothLatG = 0;
    this.smoothVertG = 0;
    this.lastValidHeading = 0;

    // Deteccao de troca de sessao / troca de pista
    this.wasInRace = false;
    this.outOfRaceSince = 0;
    this.lastCarCode = 0;
    this.prevRawPos = null;

    // Pista 3D e Stint continuo
    this.stintPoints = [];
    this.liveTrailPoints = [];
    this.completedLapPoints = [];
    this.currentLapBuffer = [];
    this.lastSamplePos = null;
    this.detectedTrack = null;
    this.manualTrackId = null;
    this.pointsSinceLastDetect = 0;
    this.pointsSinceLastBroadcast = 0;
    this.shouldBroadcastTrack = false;
    this.trackVersion = 1;

    // Setores, Delta ao vivo e Historico de Voltas
    this.lapDistanceM = 0;
    this.currentSectorIndex = 0;
    this.sectorSplitStartMs = 0;
    this.currentSectors = [null, null, null];
    this.lastSectors = [null, null, null];
    this.bestSectors = [null, null, null];
    this.currentBuckets = new Array(100).fill(null);
    this.bestLapBuckets = null;
    this.bestRecordedLapMs = Infinity;
    this.liveDeltaMs = null;
    this.lapTopSpeedKmh = 0;
    this.lapTireTempSum = 0;
    this.lapTireSamples = 0;
    this.lapHistory = [];

    // Estatisticas de pilotagem e aderencia
    this.styleWindow = [];
    this.brakingZone = { active: false, startKmh: 0, minKmh: 999, distM: 0, lastSummary: null };
    this.smoothGrip = 98;
    this.smoothBalance = 0;

    // Multiplicador de tempo do circuito (ex: 1x, 10x)
    this.prevDayMs = null;
    this.prevDayCheckAt = null;
    this.timeMultiplier = 1;
  }

  resetTrackOnly() {
    this.stintPoints = [];
    this.liveTrailPoints = [];
    this.completedLapPoints = [];
    this.currentLapBuffer = [];
    this.lastSamplePos = null;
    this.detectedTrack = null;
    this.manualTrackId = null;
    this.pointsSinceLastDetect = 0;
    this.pointsSinceLastBroadcast = 0;
    this.currentSectors = [null, null, null];
    this.lastSectors = [null, null, null];
    this.bestSectors = [null, null, null];
    this.currentBuckets = new Array(100).fill(null);
    this.bestLapBuckets = null;
    this.bestRecordedLapMs = Infinity;
    this.liveDeltaMs = null;
    this.lapHistory = [];
    this.trackVersion++;
    this.shouldBroadcastTrack = true;
  }

  setManualTrack(trackId) {
    if (!trackId || trackId === 'auto') {
      this.manualTrackId = null;
      this.detectedTrack = detectGt7TrackFromPoints(this.stintPoints);
    } else {
      this.manualTrackId = trackId;
      this.detectedTrack = getGt7TrackById(trackId);
    }
    this.trackVersion++;
    this.shouldBroadcastTrack = true;
  }

  checkSessionOrTrackSwitch({ nowMs, inRace, isLoading, carCode, posX, posZ }) {
    // 1. Se trocou de carro no jogo -> nova sessao garantida!
    if (carCode > 0 && this.lastCarCode > 0 && carCode !== this.lastCarCode) {
      this.lastCarCode = carCode;
      this.resetTrackOnly();
      return;
    }
    if (carCode > 0) this.lastCarCode = carCode;

    // 2. Monitora saida para menu / tela de loading do GT7
    if (!inRace || isLoading) {
      if (this.wasInRace) {
        this.wasInRace = false;
        this.outOfRaceSince = nowMs;
      }
      if (isLoading && this.outOfRaceSince > 0 && nowMs - this.outOfRaceSince > 600) {
        // Entrou em tela de carregamento real -> limpa estado de pista anterior para detectar a nova pista!
        if (this.detectedTrack || this.liveTrailPoints.length > 0) {
          this.resetTrackOnly();
        }
      }
      return;
    }

    // Voltou para a pista (inRace === true) apos ficar fora no menu (> 1.5s)
    if (!this.wasInRace) {
      const timeOut = this.outOfRaceSince > 0 ? nowMs - this.outOfRaceSince : 0;
      this.wasInRace = true;
      this.outOfRaceSince = 0;

      if (timeOut > 1500) {
        // Verifica se voltou numa coordenada incompativel com a pista anterior ou se deve re-identificar do zero
        const distErr = this.detectedTrack
          ? measureTrackFitError(this.detectedTrack, [[posX, 0, posZ]])
          : Infinity;
        if (distErr > 22 || !this.manualTrackId) {
          this.resetTrackOnly();
          return;
        }
      }
    }

    // 3. Detecta salto brusco de coordenada num unico frame (> 38m = Restart / Teleporte / Troca de pista)
    if (this.prevRawPos && Math.abs(posX) > 0.05) {
      const jumpM = Math.hypot(posX - this.prevRawPos.x, posZ - this.prevRawPos.z);
      if (jumpM > 38) {
        this.stintPoints = [];
        this.lastSamplePos = null;
        this.currentLapBuffer = [];

        if (this.detectedTrack && !this.manualTrackId) {
          const fitAfterJump = measureTrackFitError(this.detectedTrack, [[posX, 0, posZ]]);
          if (fitAfterJump > 26) {
            // Saltou para uma pista diferente!
            this.resetTrackOnly();
          } else {
            // Saltou dentro da mesma pista (ex: Reiniciar Time Trial ou Box): limpa linha aberta pra nao riscar a grama!
            this.liveTrailPoints = [];
            this.trackVersion++;
            this.shouldBroadcastTrack = true;
          }
        }
      }
    }

    if (Math.abs(posX) > 0.05 || Math.abs(posZ) > 0.05) {
      this.prevRawPos = { x: posX, z: posZ };
    }
  }

  recordTrackPoint({ inRace, isLoading, posX, posY, posZ, velX, velZ, speedKmh, throttle, brake }) {
    if (isLoading) return;
    if (Math.abs(posX) < 0.05 && Math.abs(posZ) < 0.05) return;
    if (!inRace && this.liveTrailPoints.length > 0) return;

    if (this.lastSamplePos) {
      const distXZ = Math.hypot(posX - this.lastSamplePos.x, posZ - this.lastSamplePos.z);
      if (distXZ < 4.5) return;
    }

    const pt = [
      Number(posX.toFixed(2)),
      Number(posY.toFixed(2)),
      Number(posZ.toFixed(2)),
      Math.round(speedKmh),
      Math.round(throttle),
      Math.round(brake),
    ];

    this.lastSamplePos = { x: posX, y: posY, z: posZ };
    this.stintPoints.push(pt);
    if (this.stintPoints.length > 60) this.stintPoints.shift();

    const maxPts = Math.max(
      320,
      Math.min(2200, Math.round(((this.detectedTrack?.lengthM || 5200) * 1.04) / 4.5))
    );
    this.liveTrailPoints.push(pt);
    if (this.liveTrailPoints.length > maxPts) {
      this.liveTrailPoints.shift();
    }

    if (this.currentLapBuffer.length < 2600) {
      this.currentLapBuffer.push(pt);
    }

    this.pointsSinceLastDetect++;
    this.pointsSinceLastBroadcast++;

    // Watchdog continuo: se os ultimos pontos do stint escaparem (> 22m) da pista detectada, re-detecta imediatamente!
    if (!this.manualTrackId && this.detectedTrack && this.stintPoints.length >= 5 && this.pointsSinceLastDetect >= 4) {
      const fitErr = measureTrackFitError(this.detectedTrack, this.stintPoints.slice(-10));
      if (fitErr > 22) {
        this.completedLapPoints = [];
        this.liveTrailPoints = [...this.stintPoints];
        this.detectedTrack = null;
      }
    }

    if (
      !this.manualTrackId &&
      (!this.detectedTrack ||
        this.stintPoints.length <= 2 ||
        (this.stintPoints.length <= 20 && this.pointsSinceLastDetect >= 2) ||
        (this.detectedTrack?.confidence !== 'locked' && this.pointsSinceLastDetect >= 5) ||
        this.pointsSinceLastDetect >= 18)
    ) {
      this.pointsSinceLastDetect = 0;
      const prevId = this.detectedTrack?.id;
      const prevConf = this.detectedTrack?.confidence;
      const match = detectGt7TrackFromPoints(this.stintPoints, { x: velX, z: velZ });
      if (match) {
        if (prevId && match.id !== prevId) {
          // Confirmou mudanca de layout/circuito! Limpa volta fechada antiga
          this.completedLapPoints = [];
          this.liveTrailPoints = [...this.stintPoints];
        }
        this.detectedTrack = match;
        if (match.id !== prevId || match.confidence !== prevConf) {
          this.trackVersion++;
          this.shouldBroadcastTrack = true;
        }
      }
    }

    if (this.liveTrailPoints.length <= 3 || this.pointsSinceLastBroadcast >= 3) {
      this.pointsSinceLastBroadcast = 0;
      this.trackVersion++;
      this.shouldBroadcastTrack = true;
    }
  }

  consumeTrackBroadcastFlag() {
    const flag = this.shouldBroadcastTrack;
    this.shouldBroadcastTrack = false;
    return flag;
  }

  getActiveTrackSnapshot() {
    const hasCompletedLap = this.completedLapPoints.length >= 60;
    const pts = hasCompletedLap ? this.completedLapPoints : this.liveTrailPoints;
    const dt = this.detectedTrack;

    return {
      version: this.trackVersion,
      trackId: dt?.id || null,
      trackName: dt?.name || (pts.length > 0 ? 'Mapeando Pista 3D Ao Vivo...' : 'Aguardando Pista GT7'),
      country: dt?.country || '',
      lengthM: dt?.lengthM || null,
      turns: dt?.turns || null,
      elevationM: dt?.elevationM || 0,
      confidence: this.manualTrackId ? 'manual' : dt?.confidence || 'mapping',
      isClosed: hasCompletedLap,
      basePath: dt?.basePath || null,
      points: pts,
    };
  }

  computeDerived({
    nowMs,
    inRace,
    isPaused,
    isLoading,
    carCode,
    currentLap,
    lastLapMs,
    fuelLevel,
    speedMs,
    angularVelY,
    steeringDeg,
    hwSway,
    hwHeave,
    hwSurge,
    posX,
    posY,
    posZ,
    velX,
    velZ,
    northOrientation,
    dayProgressionMs,
    speedKmh,
    throttle,
    brake,
    avgTireTemp,
    maxWheelSlip,
  }) {
    this.checkSessionOrTrackSwitch({ nowMs, inRace, isLoading, carCode, posX, posZ });

    const horizSpeed = Math.hypot(velX, velZ);
    if (horizSpeed > 1.2) {
      this.lastValidHeading = Math.atan2(velX, velZ);
    } else if (this.lastValidHeading === 0 && northOrientation) {
      this.lastValidHeading = northOrientation * Math.PI * 2;
    }

    // Multiplicador do relogio da pista (1x..30x)
    if (dayProgressionMs > 0 && !isPaused && inRace) {
      if (this.prevDayCheckAt === null) {
        this.prevDayCheckAt = nowMs;
        this.prevDayMs = dayProgressionMs;
      } else if (nowMs - this.prevDayCheckAt >= 2000) {
        const realDt = nowMs - this.prevDayCheckAt;
        const gameDt = dayProgressionMs - this.prevDayMs;
        if (gameDt >= 0 && gameDt < realDt * 65) {
          this.timeMultiplier = Math.max(1, Math.round(gameDt / realDt));
        }
        this.prevDayCheckAt = nowMs;
        this.prevDayMs = dayProgressionMs;
      }
    }

    const dtMs =
      !isPaused && !isLoading && this.lastTickTimestamp !== null
        ? Math.max(0, Math.min(200, nowMs - this.lastTickTimestamp))
        : 0;
    const dtSec = dtMs / 1000;

    // Progresso espacial da volta (0.0 .. 1.0) para Setores S1/S2/S3 e Delta ao vivo
    const estTrackLen = this.detectedTrack?.lengthM || 4500;
    if (inRace && !isPaused && !isLoading) {
      this.lapDistanceM += speedMs * dtSec;
    }
    let lapProgress = projectLapProgress(this.detectedTrack, posX, posZ);
    if (lapProgress === null) {
      lapProgress = Math.min(0.999, this.lapDistanceM / estTrackLen);
    }

    if (!inRace || currentLap <= 0) {
      this.accumulatedLapMs = 0;
      this.lapDistanceM = 0;
      this.lastTickTimestamp = nowMs;
      if (currentLap <= 0) {
        this.lastLapNumber = currentLap;
        this.lapStartFuel = fuelLevel;
      }
    } else {
      if (this.lastLapNumber !== currentLap) {
        if (this.lastLapNumber > 0 && currentLap === this.lastLapNumber + 1) {
          const officialMs = lastLapMs > 0 ? lastLapMs : Math.round(this.accumulatedLapMs);
          let fuelUsed = null;
          if (this.lapStartFuel !== null && fuelLevel < this.lapStartFuel) {
            const used = this.lapStartFuel - fuelLevel;
            if (used > 0.02 && used < 40) {
              fuelUsed = Number(used.toFixed(2));
              this.fuelHistory.push(used);
              if (this.fuelHistory.length > 5) this.fuelHistory.shift();
            }
          }

          // Fecha Setor 3 da volta concluida
          const s1 = this.currentSectors[0];
          const s2 = this.currentSectors[1];
          const s3 =
            s1 !== null && s2 !== null && officialMs > s1 + s2
              ? officialMs - s1 - s2
              : Math.max(1000, Math.round(this.accumulatedLapMs - this.sectorSplitStartMs));

          this.lastSectors = [s1, s2, s3];
          [s1, s2, s3].forEach((val, idx) => {
            if (val && val > 2000 && (this.bestSectors[idx] === null || val < this.bestSectors[idx])) {
              this.bestSectors[idx] = val;
            }
          });

          const isBest = officialMs > 10000 && officialMs < this.bestRecordedLapMs;
          if (isBest) {
            this.bestRecordedLapMs = officialMs;
            if (this.currentBuckets.filter((v) => v !== null).length > 35) {
              this.bestLapBuckets = [...this.currentBuckets];
            }
          }

          if (officialMs > 10000) {
            this.lapHistory.unshift({
              lap: this.lastLapNumber,
              timeMs: officialMs,
              s1Ms: s1,
              s2Ms: s2,
              s3Ms: s3,
              topSpeedKmh: Math.round(this.lapTopSpeedKmh),
              fuelUsed,
              avgTireTemp:
                this.lapTireSamples > 0
                  ? Number((this.lapTireTempSum / this.lapTireSamples).toFixed(1))
                  : Math.round(avgTireTemp),
              isBest,
            });
            if (this.lapHistory.length > 15) this.lapHistory.pop();
          }

          const minExpectedPts = Math.max(55, Math.round((estTrackLen * 0.65) / 4.5));
          if (this.currentLapBuffer.length >= minExpectedPts) {
            this.completedLapPoints = this.currentLapBuffer;
            this.trackVersion++;
            this.shouldBroadcastTrack = true;
          }
        }

        // Reseta contadores para a nova volta
        this.currentLapBuffer = [];
        this.lastLapNumber = currentLap;
        this.accumulatedLapMs = 0;
        this.lapDistanceM = 0;
        this.currentSectorIndex = 0;
        this.sectorSplitStartMs = 0;
        this.currentSectors = [null, null, null];
        this.currentBuckets = new Array(100).fill(null);
        this.lapTopSpeedKmh = 0;
        this.lapTireTempSum = 0;
        this.lapTireSamples = 0;
        this.lapStartFuel = fuelLevel;
      } else if (this.lapStartFuel !== null && fuelLevel > this.lapStartFuel + 0.5) {
        this.lapStartFuel = fuelLevel;
      }

      this.accumulatedLapMs += dtMs;
      this.lastTickTimestamp = nowMs;

      if (speedKmh > this.lapTopSpeedKmh) this.lapTopSpeedKmh = speedKmh;
      if (!isPaused) {
        this.lapTireTempSum += avgTireTemp;
        this.lapTireSamples++;
      }

      // Controle de Setores S1 (33%) e S2 (66%)
      const newSecIdx = lapProgress < 0.333 ? 0 : lapProgress < 0.666 ? 1 : 2;
      if (newSecIdx === this.currentSectorIndex + 1 && this.accumulatedLapMs > 3000) {
        const splitTime = Math.round(this.accumulatedLapMs - this.sectorSplitStartMs);
        if (splitTime > 2000) {
          this.currentSectors[this.currentSectorIndex] = splitTime;
          if (
            this.bestSectors[this.currentSectorIndex] === null ||
            splitTime < this.bestSectors[this.currentSectorIndex]
          ) {
            this.bestSectors[this.currentSectorIndex] = splitTime;
          }
        }
        this.sectorSplitStartMs = this.accumulatedLapMs;
        this.currentSectorIndex = newSecIdx;
      }

      // Buckets espaciais (0..99) para Delta ao Vivo curva a curva!
      const bIdx = Math.max(0, Math.min(99, Math.floor(lapProgress * 100)));
      if (this.currentBuckets[bIdx] === null && this.accumulatedLapMs > 500) {
        this.currentBuckets[bIdx] = Math.round(this.accumulatedLapMs);
      }
      if (this.bestLapBuckets && this.bestLapBuckets[bIdx] !== null && this.accumulatedLapMs > 1500) {
        this.liveDeltaMs = Math.round(this.accumulatedLapMs - this.bestLapBuckets[bIdx]);
      } else {
        this.liveDeltaMs = null;
      }
    }

    this.recordTrackPoint({
      inRace,
      isLoading,
      posX,
      posY,
      posZ,
      velX,
      velZ,
      speedKmh,
      throttle,
      brake,
    });

    // Forcas G 3D
    if (hwSurge !== null && hwSway !== null) {
      this.smoothLonG = this.smoothLonG * 0.72 + Math.max(-4.5, Math.min(4.5, hwSurge)) * 0.28;
      this.smoothLatG = this.smoothLatG * 0.72 + Math.max(-4.5, Math.min(4.5, hwSway)) * 0.28;
      this.smoothVertG = this.smoothVertG * 0.75 + Math.max(-3.0, Math.min(3.0, hwHeave || 0)) * 0.25;
    } else if (this.prevTimeMs !== null && !isPaused) {
      const dS = (nowMs - this.prevTimeMs) / 1000;
      if (dS > 0.004 && dS < 0.25) {
        const rawLonG = (speedMs - this.prevSpeedMs) / dS / 9.80665;
        const rawLatG = (speedMs * angularVelY) / 9.80665;
        this.smoothLonG = this.smoothLonG * 0.75 + Math.max(-4.0, Math.min(4.0, rawLonG)) * 0.25;
        this.smoothLatG = this.smoothLatG * 0.75 + Math.max(-4.0, Math.min(4.0, rawLatG)) * 0.25;
      }
    }
    this.prevSpeedMs = speedMs;
    this.prevTimeMs = nowMs;

    // Diagnostico de Pilotagem (Full Throttle / Trail Braking / Coasting) + Ultima Frenagem
    if (inRace && !isPaused && speedKmh > 25) {
      let stateTag = 'partial';
      if (throttle >= 92 && brake < 2) stateTag = 'fullThrottle';
      else if (brake >= 8 && Math.abs(steeringDeg || 0) >= 12) stateTag = 'trailBrake';
      else if (brake >= 8) stateTag = 'brake';
      else if (throttle < 5 && brake < 5) stateTag = 'coast';

      this.styleWindow.push(stateTag);
      if (this.styleWindow.length > 600) this.styleWindow.shift(); // ~10s janela movel

      if (brake >= 22 && !this.brakingZone.active && speedKmh > 95) {
        this.brakingZone.active = true;
        this.brakingZone.startKmh = Math.round(speedKmh);
        this.brakingZone.minKmh = Math.round(speedKmh);
        this.brakingZone.distM = 0;
      } else if (this.brakingZone.active) {
        this.brakingZone.distM += speedMs * dtSec;
        if (speedKmh < this.brakingZone.minKmh) this.brakingZone.minKmh = Math.round(speedKmh);
        if (brake < 5 || throttle > 40) {
          if (this.brakingZone.startKmh - this.brakingZone.minKmh >= 35 && this.brakingZone.distM >= 15) {
            this.brakingZone.lastSummary = {
              fromKmh: this.brakingZone.startKmh,
              toKmh: this.brakingZone.minKmh,
              distM: Math.round(this.brakingZone.distM),
            };
          }
          this.brakingZone.active = false;
        }
      }
    }

    const swLen = Math.max(1, this.styleWindow.length);
    const countTag = (t) => Math.round((this.styleWindow.filter((x) => x === t).length / swLen) * 100);

    // Balanco Subesterco (-) vs Sobresterco (+) e Indice de Aderencia (Grip %)
    if (speedMs > 8 && !isPaused) {
      const steerRad = ((steeringDeg || 0) * Math.PI) / 180 / 14.5; // razao de caixa media
      const expectedYaw = (speedMs * Math.tan(steerRad)) / 2.65;
      const actualYaw = Math.abs(angularVelY);
      const expAbs = Math.abs(expectedYaw);
      let rawBal = 0;
      if (expAbs > 0.08) {
        rawBal = Math.max(-100, Math.min(100, ((actualYaw - expAbs) / Math.max(0.15, expAbs)) * 85));
      }
      this.smoothBalance = this.smoothBalance * 0.85 + rawBal * 0.15;

      const slipPenalty = Math.min(58, maxWheelSlip * 140);
      const coldPenalty = avgTireTemp < 65 ? (65 - avgTireTemp) * 0.6 : 0;
      const targetGrip = Math.max(35, Math.min(100, 100 - slipPenalty - coldPenalty));
      this.smoothGrip = this.smoothGrip * 0.92 + targetGrip * 0.08;
    }

    const avgFuelPerLap =
      this.fuelHistory.length > 0
        ? this.fuelHistory.reduce((acc, v) => acc + v, 0) / this.fuelHistory.length
        : null;
    const lapsRemaining =
      avgFuelPerLap && avgFuelPerLap > 0.01 ? fuelLevel / avgFuelPerLap : null;

    const optimalLapMs =
      this.bestSectors[0] && this.bestSectors[1] && this.bestSectors[2]
        ? this.bestSectors[0] + this.bestSectors[1] + this.bestSectors[2]
        : null;

    return {
      currentLapMs: Math.round(this.accumulatedLapMs),
      liveDeltaMs: this.liveDeltaMs,
      lapProgress: Number((lapProgress || 0).toFixed(3)),
      sectors: {
        current: this.currentSectors,
        last: this.lastSectors,
        best: this.bestSectors,
        optimalLapMs,
      },
      lapHistory: this.lapHistory,
      fuelPerLap: avgFuelPerLap !== null ? Number(avgFuelPerLap.toFixed(2)) : null,
      lapsRemaining: lapsRemaining !== null ? Number(lapsRemaining.toFixed(1)) : null,
      headingRad: Number(this.lastValidHeading.toFixed(4)),
      gForce: {
        lon: Number(this.smoothLonG.toFixed(2)),
        lat: Number(this.smoothLatG.toFixed(2)),
        vert: Number(this.smoothVertG.toFixed(2)),
      },
      coach: {
        fullThrottlePct: countTag('fullThrottle'),
        trailBrakePct: countTag('trailBrake'),
        coastingPct: countTag('coast'),
        balance: Math.round(this.smoothBalance),
        gripPct: Math.round(this.smoothGrip),
        lastBraking: this.brakingZone.lastSummary,
      },
      environment: {
        trackClock: formatDayClock(dayProgressionMs),
        timeMultiplier: this.timeMultiplier,
      },
    };
  }
}

function computeWheelState(rps, radius, speedMs, throttlePct, brakePct) {
  const wheelSpeedMs = Math.abs(rps * radius);
  let slipRatio = 0;
  let status = 'ok';

  if (speedMs > 3.5 && radius > 0.05) {
    slipRatio = (wheelSpeedMs - speedMs) / speedMs;
    if (brakePct > 8 && slipRatio < -0.14) {
      status = 'lock';
    } else if (throttlePct > 15 && slipRatio > 0.14) {
      status = 'spin';
    }
  }

  return {
    rps: Number(rps.toFixed(1)),
    wheelSpeedKmh: Math.round(wheelSpeedMs * 3.6),
    slipRatio: Number(slipRatio.toFixed(2)),
    status,
  };
}

export function parseGt7Packet(buf, tracker, nowMs = Date.now()) {
  if (!buf || buf.length < 296) return null;
  if (buf.readUInt32LE(0x00) !== GT7_MAGIC) return null;

  const posX = buf.readFloatLE(0x04);
  const posY = buf.readFloatLE(0x08);
  const posZ = buf.readFloatLE(0x0c);

  const velX = buf.readFloatLE(0x10);
  const velY = buf.readFloatLE(0x14);
  const velZ = buf.readFloatLE(0x18);

  const pitch = buf.readFloatLE(0x1c);
  const yaw = buf.readFloatLE(0x20);
  const roll = buf.readFloatLE(0x24);
  const northOrientation = buf.readFloatLE(0x28);

  const angularVelY = buf.readFloatLE(0x30);
  const bodyHeight = buf.readFloatLE(0x38);
  const rpm = Math.max(0, buf.readFloatLE(0x3c));

  const fuelLevel = Math.max(0, buf.readFloatLE(0x44));
  const fuelCapacity = Math.max(0, buf.readFloatLE(0x48));
  const speedMs = Math.max(0, buf.readFloatLE(0x4c));
  const speedKmh = speedMs * 3.6;

  const rawTurbo = buf.readFloatLE(0x50);
  const turboBar = rawTurbo - 1.0;

  const oilPressure = buf.readFloatLE(0x54);
  const waterTemp = buf.readFloatLE(0x58);
  const oilTemp = buf.readFloatLE(0x5c);

  const tireTempFL = buf.readFloatLE(0x60);
  const tireTempFR = buf.readFloatLE(0x64);
  const tireTempRL = buf.readFloatLE(0x68);
  const tireTempRR = buf.readFloatLE(0x6c);

  const packetId = buf.readInt32LE(0x70);
  const currentLap = buf.readInt16LE(0x74);
  const totalLaps = buf.readInt16LE(0x76);
  const bestLapMs = buf.readInt32LE(0x78);
  const lastLapMs = buf.readInt32LE(0x7c);
  const dayProgressionMs = buf.readInt32LE(0x80);

  const position = buf.readInt16LE(0x84);
  const totalCars = buf.readInt16LE(0x86);

  const minAlertRpm = buf.readUInt16LE(0x88);
  const maxAlertRpm = buf.readUInt16LE(0x8a);
  const calcMaxSpeed = buf.readUInt16LE(0x8c);

  const flags = buf.readUInt16LE(0x8e);
  const inRace = Boolean(flags & (1 << 0));
  const isPaused = Boolean(flags & (1 << 1));
  const isLoading = Boolean(flags & (1 << 2));
  const inGear = Boolean(flags & (1 << 3));
  const hasTurbo = Boolean(flags & (1 << 4));
  const revLimiterBlink = Boolean(flags & (1 << 5));
  const handbrake = Boolean(flags & (1 << 6));
  const lights = Boolean(flags & (1 << 7));
  const highBeam = Boolean(flags & (1 << 8));
  const lowBeam = Boolean(flags & (1 << 9));
  const asmActive = Boolean(flags & (1 << 10));
  const tcsActive = Boolean(flags & (1 << 11));

  const gearByte = buf.readUInt8(0x90);
  const rawGear = gearByte & 0x0f;
  const rawSuggested = (gearByte >> 4) & 0x0f;

  let gear = 'N';
  if (rawGear === 15) gear = 'N';
  else if (rawGear === 0) gear = 'R';
  else gear = String(rawGear);

  const suggestedGear = rawSuggested > 0 && rawSuggested < 15 ? rawSuggested : null;

  const throttle = Number(((buf.readUInt8(0x91) / 255) * 100).toFixed(1));
  const brake = Number(((buf.readUInt8(0x92) / 255) * 100).toFixed(1));

  // Normal do plano do asfalto (0x94..0x9C) -> Inclinacao total / Banking & Rampa
  const roadNx = buf.readFloatLE(0x94);
  const roadNy = buf.readFloatLE(0x98);
  const roadNz = buf.readFloatLE(0x9c);
  const roadSlopeDeg = Number(
    ((Math.acos(Math.min(1, Math.max(0, Math.abs(roadNy || 1)))) * 180) / Math.PI).toFixed(1)
  );

  const rpsFL = buf.readFloatLE(0xa4);
  const rpsFR = buf.readFloatLE(0xa8);
  const rpsRL = buf.readFloatLE(0xac);
  const rpsRR = buf.readFloatLE(0xb0);

  const radFL = buf.readFloatLE(0xb4);
  const radFR = buf.readFloatLE(0xb8);
  const radRL = buf.readFloatLE(0xbc);
  const radRR = buf.readFloatLE(0xc0);

  const suspFL = buf.readFloatLE(0xc4);
  const suspFR = buf.readFloatLE(0xc8);
  const suspRL = buf.readFloatLE(0xcc);
  const suspRR = buf.readFloatLE(0xd0);

  // Transmissao completa e Embreagem (0xF4..0x123)
  const clutch = Number((Math.max(0, Math.min(1, buf.readFloatLE(0xf4))) * 100).toFixed(1));
  const clutchEngagement = Number((Math.max(0, Math.min(1, buf.readFloatLE(0xf8))) * 100).toFixed(1));
  const gearboxRpm = Math.max(0, Math.round(buf.readFloatLE(0xfc)));
  const transTopSpeed = Math.round(buf.readFloatLE(0x100) * 3.6) || calcMaxSpeed;

  const gearRatios = [];
  for (let g = 0; g < 8; g++) {
    const ratio = buf.readFloatLE(0x104 + g * 4);
    if (ratio > 0.05 && ratio < 20) {
      gearRatios.push(Number(ratio.toFixed(3)));
    }
  }

  const carCode = buf.readInt32LE(0x124);

  let steeringDeg = null;
  let ffbTorque = 0;
  let hwSway = null;
  let hwHeave = null;
  let hwSurge = null;
  let rawThrottle = throttle;
  let rawBrake = brake;
  let hasErs = false;

  if (buf.length >= 316) {
    const wheelRotRad = buf.readFloatLE(0x128);
    steeringDeg = Number(((wheelRotRad * 180) / Math.PI).toFixed(1));
    ffbTorque = Number(buf.readFloatLE(0x12c).toFixed(2));
    hwSway = buf.readFloatLE(0x130);
    hwHeave = buf.readFloatLE(0x134);
    hwSurge = buf.readFloatLE(0x138);
  } else {
    steeringDeg = Number(Math.max(-180, Math.min(180, -angularVelY * 72)).toFixed(1));
  }

  if (buf.length >= 344) {
    rawThrottle = Number(((buf.readUInt8(0x13c) / 255) * 100).toFixed(1));
    rawBrake = Number(((buf.readUInt8(0x13d) / 255) * 100).toFixed(1));
    hasErs = buf.readUInt8(0x13f) > 0;
  }

  const wFL = computeWheelState(rpsFL, radFL, speedMs, throttle, brake);
  const wFR = computeWheelState(rpsFR, radFR, speedMs, throttle, brake);
  const wRL = computeWheelState(rpsRL, radRL, speedMs, throttle, brake);
  const wRR = computeWheelState(rpsRR, radRR, speedMs, throttle, brake);

  const avgTireTemp = (tireTempFL + tireTempFR + tireTempRL + tireTempRR) / 4;
  const maxWheelSlip = Math.max(
    Math.abs(wFL.slipRatio),
    Math.abs(wFR.slipRatio),
    Math.abs(wRL.slipRatio),
    Math.abs(wRR.slipRatio)
  );

  const derived = tracker
    ? tracker.computeDerived({
        nowMs,
        inRace,
        isPaused,
        isLoading,
        carCode,
        currentLap,
        lastLapMs,
        fuelLevel,
        speedMs,
        angularVelY,
        steeringDeg,
        hwSway,
        hwHeave,
        hwSurge,
        posX,
        posY,
        posZ,
        velX,
        velZ,
        northOrientation,
        dayProgressionMs,
        speedKmh,
        throttle,
        brake,
        avgTireTemp,
        maxWheelSlip,
      })
    : {
        currentLapMs: 0,
        liveDeltaMs: null,
        lapProgress: 0,
        sectors: { current: [null, null, null], last: [null, null, null], best: [null, null, null], optimalLapMs: null },
        lapHistory: [],
        fuelPerLap: null,
        lapsRemaining: null,
        headingRad: 0,
        gForce: { lon: 0, lat: 0, vert: 0 },
        coach: { fullThrottlePct: 0, trailBrakePct: 0, coastingPct: 0, balance: 0, gripPct: 98, lastBraking: null },
        environment: { trackClock: formatDayClock(dayProgressionMs), timeMultiplier: 1 },
      };

  // Decompoe inclinacao lateral (banking) vs longitudinal (rampa) usando o rumo atual
  const head = derived.headingRad || 0;
  const bankingDeg = Number(
    (((roadNx * Math.cos(head) - roadNz * Math.sin(head)) * 180) / Math.PI).toFixed(1)
  );

  const fuelPct =
    fuelCapacity > 0
      ? Number(((fuelLevel / fuelCapacity) * 100).toFixed(1))
      : Number(fuelLevel.toFixed(1));

  const rpmCeil = maxAlertRpm > 0 ? maxAlertRpm : 8500;
  const rpmWarn = minAlertRpm > 0 ? minAlertRpm : Math.round(rpmCeil * 0.85);
  const rpmPct = Math.max(0, Math.min(100, (rpm / rpmCeil) * 100));

  return {
    source: 'gt7',
    packetType: buf.length >= 344 ? '~' : buf.length >= 316 ? 'B' : 'A',
    timestamp: nowMs,
    packetId,
    carCode,
    car: resolveCarInfo(carCode),
    speedKmh: Math.round(speedKmh),
    speedExact: Number(speedKmh.toFixed(1)),
    calcMaxSpeed,
    rpm: Math.round(rpm),
    minAlertRpm: rpmWarn,
    maxAlertRpm: rpmCeil,
    rpmPct: Number(rpmPct.toFixed(1)),
    gear,
    suggestedGear,
    throttle,
    brake,
    rawThrottle,
    rawBrake,
    clutch,
    steeringDeg,
    ffbTorque,
    gearbox: {
      ratios: gearRatios,
      topSpeedKmh: calcMaxSpeed || transTopSpeed || 290,
      clutchPedal: clutch,
      clutchEngagement,
      gearboxRpm,
    },
    fuel: {
      liters: Number(fuelLevel.toFixed(1)),
      capacity: Number(fuelCapacity.toFixed(1)),
      pct: fuelPct,
      perLap: derived.fuelPerLap,
      lapsRemaining: derived.lapsRemaining,
    },
    engine: {
      hasTurbo,
      hasErs,
      turboBar: Number(turboBar.toFixed(2)),
      oilPressure: Number(oilPressure.toFixed(1)),
      waterTemp: Math.round(waterTemp),
      oilTemp: Math.round(oilTemp),
    },
    tires: {
      fl: { temp: Number(tireTempFL.toFixed(1)), susp: Number((suspFL * 1000).toFixed(0)), ...wFL },
      fr: { temp: Number(tireTempFR.toFixed(1)), susp: Number((suspFR * 1000).toFixed(0)), ...wFR },
      rl: { temp: Number(tireTempRL.toFixed(1)), susp: Number((suspRL * 1000).toFixed(0)), ...wRL },
      rr: { temp: Number(tireTempRR.toFixed(1)), susp: Number((suspRR * 1000).toFixed(0)), ...wRR },
    },
    timing: {
      currentLap: Math.max(0, currentLap),
      totalLaps: Math.max(0, totalLaps),
      currentLapMs: derived.currentLapMs,
      bestLapMs,
      lastLapMs,
      deltaLastBestMs: bestLapMs > 0 && lastLapMs > 0 ? lastLapMs - bestLapMs : null,
      liveDeltaMs: derived.liveDeltaMs,
      lapProgress: derived.lapProgress,
      sectors: derived.sectors,
      lapHistory: derived.lapHistory,
      position: position > 0 ? position : null,
      totalCars: totalCars > 0 ? totalCars : null,
      dayProgressionMs,
    },
    coach: derived.coach,
    surface: {
      slopeDeg: roadSlopeDeg,
      bankingDeg,
    },
    environment: derived.environment,
    gForce: derived.gForce,
    attitude: {
      pitch: Number(pitch.toFixed(4)),
      yaw: derived.headingRad,
      rawYaw: Number(yaw.toFixed(4)),
      roll: Number(roll.toFixed(4)),
      north: Number(northOrientation.toFixed(4)),
    },
    velocity: {
      x: Number(velX.toFixed(2)),
      y: Number(velY.toFixed(2)),
      z: Number(velZ.toFixed(2)),
    },
    bodyHeightMm: Math.round(bodyHeight * 1000),
    coords: {
      x: Number(posX.toFixed(2)),
      y: Number(posY.toFixed(2)),
      z: Number(posZ.toFixed(2)),
    },
    flags: {
      inRace,
      isPaused,
      isLoading,
      inGear,
      revLimiterBlink,
      handbrake,
      lights,
      highBeam,
      lowBeam,
      asmActive,
      tcsActive,
    },
  };
}
