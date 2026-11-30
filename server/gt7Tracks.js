// Detector automatico de circuitos do Gran Turismo 7 a partir das coordenadas (X, Y, Z) do carro!
// Inclui validacao continua (watchdog) para detectar troca de pista instantaneamente + projecao de progresso de volta (0..1) e coordenadas geograficas!

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const TRACKS_DB_PATH = path.join(__dirname, 'data', 'gt7Tracks.json');

let signatures = [];
let configById = new Map();

function loadTracksDb() {
  try {
    if (!fs.existsSync(TRACKS_DB_PATH)) return;
    const raw = JSON.parse(fs.readFileSync(TRACKS_DB_PATH, 'utf-8'));
    const configs = raw?.idx?.configurations || [];
    for (const c of configs) {
      configById.set(c.official_id, c);
    }

    signatures = (raw?.sig?.signatures || [])
      .filter((s) => Array.isArray(s.path) && s.path.length >= 8)
      .map((s) => {
        // Pre-calcula comprimento acumulado do tracado para calculo instantaneo de Setores (S1/S2/S3) e Delta!
        const cumDist = [0];
        let total = 0;
        for (let i = 1; i < s.path.length; i++) {
          total += Math.hypot(s.path[i][0] - s.path[i - 1][0], s.path[i][1] - s.path[i - 1][1]);
          cumDist.push(total);
        }
        const closeSeg = Math.hypot(
          s.path[0][0] - s.path[s.path.length - 1][0],
          s.path[0][1] - s.path[s.path.length - 1][1]
        );
        return {
          ...s,
          cumDist,
          computedLength: Math.max(100, total + closeSeg),
        };
      });
    console.log(`[GT7 Tracks] Base carregada com ${signatures.length} circuitos para deteccao automatica.`);
  } catch (err) {
    console.warn('[GT7 Tracks] Falha ao carregar gt7Tracks.json:', err.message);
  }
}

loadTracksDb();

function pointToSegmentInfo(px, pz, ax, az, bx, bz) {
  const dx = bx - ax;
  const dz = bz - az;
  const lenSq = dx * dx + dz * dz;
  let t = 0;
  if (lenSq > 1e-6) {
    t = ((px - ax) * dx + (pz - az) * dz) / lenSq;
    t = Math.max(0, Math.min(1, t));
  }
  const projX = ax + t * dx;
  const projZ = az + t * dz;
  const dist = Math.hypot(px - projX, pz - projZ);
  const segLen = Math.sqrt(lenSq) || 1;
  return {
    dist,
    t,
    segLen,
    tx: dx / segLen,
    tz: dz / segLen,
  };
}

export function listAvailableGt7Tracks() {
  return signatures.map((s) => ({
    id: s.official_id,
    name: s.official_name,
    lengthM: s.length_m,
  }));
}

export function getGt7TrackById(trackId) {
  if (!trackId) return null;
  const sig = signatures.find((s) => s.official_id === trackId);
  if (!sig) return null;
  const meta = configById.get(sig.official_id);
  return {
    id: sig.official_id,
    name: sig.official_name,
    country: meta?.country || '',
    turns: meta?.turns || null,
    lengthM: meta?.length_m || sig.length_m,
    elevationM: meta?.elevation_m || 0,
    isReverse: false,
    confidence: 'manual',
    basePath: sig.path,
    cumDist: sig.cumDist,
    computedLength: sig.computedLength,
  };
}

// Calcula a distancia media de um conjunto de pontos recentes ate uma pista especifica (para detectar saida/troca de pista!)
export function measureTrackFitError(trackObj, recentPoints) {
  if (!trackObj?.basePath || !recentPoints?.length) return Infinity;
  const pathPts = trackObj.basePath;
  const pLen = pathPts.length;
  let sum = 0;

  for (const pt of recentPoints) {
    let minD = Infinity;
    for (let j = 0; j < pLen; j++) {
      const a = pathPts[j];
      const b = pathPts[(j + 1) % pLen];
      const d = pointToSegmentInfo(pt[0], pt[2], a[0], a[1], b[0], b[1]).dist;
      if (d < minD) minD = d;
    }
    sum += minD;
  }
  return sum / recentPoints.length;
}

// Projeta (posX, posZ) no circuito atual para obter progresso normalizado 0.000..0.999 da volta
export function projectLapProgress(trackObj, posX, posZ) {
  if (!trackObj?.basePath || trackObj.basePath.length < 4) return null;
  const pathPts = trackObj.basePath;
  const pLen = pathPts.length;
  let bestDist = Infinity;
  let bestArc = 0;

  for (let j = 0; j < pLen; j++) {
    const a = pathPts[j];
    const b = pathPts[(j + 1) % pLen];
    const info = pointToSegmentInfo(posX, posZ, a[0], a[1], b[0], b[1]);
    if (info.dist < bestDist) {
      bestDist = info.dist;
      const baseArc = trackObj.cumDist ? trackObj.cumDist[j] : j * 20;
      bestArc = baseArc + info.t * info.segLen;
    }
  }

  const totalLen = trackObj.computedLength || trackObj.lengthM || 4000;
  let prog = (bestArc / totalLen) % 1;
  if (prog < 0) prog += 1;
  if (trackObj.isReverse) {
    prog = (1 - prog) % 1;
  }
  return prog;
}

export function detectGt7TrackFromPoints(stintPoints, headingVec = null) {
  if (!signatures.length || !stintPoints || stintPoints.length === 0) {
    return null;
  }

  // Usa APENAS os ultimos 24 pontos continuos do stint atual (evita contaminacao de pista anterior!)
  const recent = stintPoints.slice(-24);
  const lastPt = recent[recent.length - 1];
  const lx = lastPt[0];
  const lz = lastPt[2];

  const samples = [];
  for (let i = 0; i < recent.length; i++) {
    const p = recent[i];
    let vx = 0;
    let vz = 0;
    if (i + 1 < recent.length) {
      const n = recent[i + 1];
      const d = Math.hypot(n[0] - p[0], n[2] - p[2]);
      if (d > 0.5) {
        vx = (n[0] - p[0]) / d;
        vz = (n[2] - p[2]) / d;
      }
    } else if (headingVec && Math.hypot(headingVec.x, headingVec.z) > 0.2) {
      const d = Math.hypot(headingVec.x, headingVec.z);
      vx = headingVec.x / d;
      vz = headingVec.z / d;
    }
    samples.push({ x: p[0], z: p[2], vx, vz });
  }

  let bestCandidate = null;
  let bestScore = Infinity;

  for (const sig of signatures) {
    if (
      lx < sig.min_x - 70 ||
      lx > sig.max_x + 70 ||
      lz < sig.min_z - 70 ||
      lz > sig.max_z + 70
    ) {
      continue;
    }

    const pathPts = sig.path;
    const pLen = pathPts.length;
    let sumDist = 0;
    let dirAlignSum = 0;
    let dirSamples = 0;
    let maxPointDist = 0;

    for (const smp of samples) {
      let minSegDist = Infinity;
      let bestTx = 0;
      let bestTz = 0;

      for (let j = 0; j < pLen; j++) {
        const a = pathPts[j];
        const b = pathPts[(j + 1) % pLen];
        const info = pointToSegmentInfo(smp.x, smp.z, a[0], a[1], b[0], b[1]);
        if (info.dist < minSegDist) {
          minSegDist = info.dist;
          bestTx = info.tx;
          bestTz = info.tz;
        }
      }

      sumDist += minSegDist;
      if (minSegDist > maxPointDist) maxPointDist = minSegDist;

      if (smp.vx !== 0 || smp.vz !== 0) {
        const dot = smp.vx * bestTx + smp.vz * bestTz;
        dirAlignSum += dot;
        dirSamples++;
      }
    }

    const avgDist = sumDist / samples.length;
    if (avgDist > 55) continue;

    let penalty = 0;
    let isReverse = false;
    if (dirSamples >= 2) {
      const meanDot = dirAlignSum / dirSamples;
      const absAlign = Math.abs(meanDot);
      isReverse = meanDot < -0.25;
      if (absAlign < 0.58) {
        penalty += (0.68 - absAlign) * 75;
      }
    }

    if (samples.length >= 4 && maxPointDist > 24) {
      penalty += (maxPointDist - 24) * 1.25;
    }

    const score = avgDist + penalty;
    if (score < bestScore) {
      bestScore = score;
      const meta = configById.get(sig.official_id);
      let name = sig.official_name;
      if (isReverse && !/reverse/i.test(name)) {
        name = `${name} (Reverse)`;
      }
      bestCandidate = {
        id: sig.official_id,
        name,
        country: meta?.country || '',
        turns: meta?.turns || null,
        lengthM: meta?.length_m || sig.length_m,
        elevationM: meta?.elevation_m || 0,
        isReverse,
        score: Number(score.toFixed(2)),
        confidence: samples.length >= 6 && score < 16 ? 'locked' : 'provisional',
        basePath: sig.path,
        cumDist: sig.cumDist,
        computedLength: sig.computedLength,
      };
    }
  }

  return bestCandidate;
}
