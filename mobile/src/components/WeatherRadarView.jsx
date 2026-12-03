// Aba METEOROLOGIA & ESTRATEGIA (Estilo Radar Doppler GT7 / FIA WEC Pit-Wall):
// - Radar Meteorologico Doppler animado com varredura 360°, aneis de alcance (5/15/30 km), celulas reais de nuvens e chuva em movimento, e o circuito atual no centro!
// - Previsao de chegada de chuva nos proximos 12 minutos sincronizada com a frente de nuvens
// - Barometro de Lamina d'Agua na Pista (SLICK | INTERMEDIARIO IM | CHUVA FORTE W) + Sensor Real de Aderencia (UDP) + Estrategia de Pit & Lift-and-Coast!

import React, { useEffect, useRef, useState } from 'react';

const WEATHER_SCENARIOS = {
  approaching: {
    label: 'Frente Chegando',
    windDeg: 305, // Noroeste -> Sudeste
    windKmh: 38,
    cells: [
      { x0: -26, y0: -20, rx: 14, ry: 10, intensity: 0.92 },
      { x0: -18, y0: -14, rx: 18, ry: 13, intensity: 0.72 },
      { x0: -35, y0: -26, rx: 15, ry: 12, intensity: 0.84 },
      { x0: 14, y0: -24, rx: 10, ry: 8, intensity: 0.42 },
    ],
  },
  scattered: {
    label: 'Chuva Passageira',
    windDeg: 260,
    windKmh: 44,
    cells: [
      { x0: -8, y0: -4, rx: 10, ry: 8, intensity: 0.68 },
      { x0: -28, y0: 9, rx: 12, ry: 9, intensity: 0.78 },
      { x0: 16, y0: -12, rx: 11, ry: 8, intensity: 0.52 },
      { x0: -42, y0: -6, rx: 9, ry: 7, intensity: 0.62 },
    ],
  },
  storm: {
    label: 'Tempestade Severa',
    windDeg: 285,
    windKmh: 52,
    cells: [
      { x0: -4, y0: -2, rx: 20, ry: 15, intensity: 0.98 },
      { x0: -20, y0: -8, rx: 22, ry: 16, intensity: 0.94 },
      { x0: 12, y0: 5, rx: 17, ry: 13, intensity: 0.82 },
      { x0: -36, y0: 4, rx: 16, ry: 14, intensity: 0.88 },
    ],
  },
  dry: {
    label: 'Céu Limpo / Seco',
    windDeg: 230,
    windKmh: 16,
    cells: [
      { x0: -24, y0: -18, rx: 11, ry: 8, intensity: 0.25 },
      { x0: 22, y0: 16, rx: 12, ry: 9, intensity: 0.22 },
    ],
  },
};

// Avalia intensidade de precipitacao/nuvem (0..1) na coordenada (kmX, kmY) no instante elapsedMin
function sampleRadarField(scenario, kmX, kmY, elapsedMin) {
  const rad = ((scenario.windDeg - 90) * Math.PI) / 180;
  // Vento move as celulas da direcao de origem em direcao ao centro e alem (ciclico em caixa de 90 km)
  const vxKmPerMin = -Math.cos(rad) * (scenario.windKmh / 60) * 3.2;
  const vyKmPerMin = -Math.sin(rad) * (scenario.windKmh / 60) * 3.2;

  let val = 0;
  for (let i = 0; i < scenario.cells.length; i++) {
    const c = scenario.cells[i];
    // Movimento ciclico suave numa janela espacial de -48..+48 km
    let cx = (c.x0 + vxKmPerMin * elapsedMin) % 96;
    if (cx > 48) cx -= 96;
    if (cx < -48) cx += 96;

    let cy = (c.y0 + vyKmPerMin * elapsedMin) % 96;
    if (cy > 48) cy -= 96;
    if (cy < -48) cy += 96;

    const dx = (kmX - cx) / c.rx;
    const dy = (kmY - cy) / c.ry;
    // Perturbacao organica para bordas realistas de nuvens Doppler
    const wobble =
      0.16 * Math.sin(kmX * 0.35 + i * 2.1 + elapsedMin * 0.4) +
      0.14 * Math.cos(kmY * 0.38 - i * 1.7 + elapsedMin * 0.3);
    const d2 = dx * dx + dy * dy + wobble * 0.35;
    if (d2 < 1.35) {
      const contrib = Math.max(0, 1 - d2 / 1.25) * c.intensity;
      val = Math.min(1.0, val + contrib * 0.85);
    }
  }
  return val;
}

function intensityToDopplerRgba(v) {
  if (v < 0.16) return null;
  if (v < 0.32) return [148, 163, 184, Math.round((v - 0.16) * 650)]; // Nuvem cinza-azulada
  if (v < 0.48) return [56, 189, 248, 155]; // Chuva leve (Azul claro GT7)
  if (v < 0.64) return [37, 99, 235, 190];  // Chuva moderada (Azul escuro GT7 - Pneu IM)
  if (v < 0.78) return [16, 185, 129, 205]; // Chuva forte (Verde Doppler - Pneu W)
  if (v < 0.89) return [250, 204, 21, 220]; // Tempestade intensa (Amarelo)
  return [239, 68, 68, 235];                // Nucleo severo (Vermelho)
}

export function WeatherRadarView({ telemetry, trackData }) {
  const [scenarioKey, setScenarioKey] = useState('approaching');
  const [radarRangeKm, setRadarRangeKm] = useState(30); // 15 km | 30 km | 50 km
  const [forecastStats, setForecastStats] = useState({
    centerRain: 0,
    surfaceWaterPct: 4,
    timeline: [0, 0, 0, 0, 0, 0],
    etaText: 'Pista seca no momento',
  });

  const canvasRef = useRef(null);
  const startMsRef = useRef(performance.now());
  const surfaceWaterRef = useRef(4);
  const scenario = WEATHER_SCENARIOS[scenarioKey] || WEATHER_SCENARIOS.approaching;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');

    // Buffer offscreen de 130x130 celulas meteorologicas (leve e ultra-fluido a 60 FPS!)
    const gridRes = 130;
    const offCanvas = document.createElement('canvas');
    offCanvas.width = gridRes;
    offCanvas.height = gridRes;
    const offCtx = offCanvas.getContext('2d');

    // Particulas sutis de fluxo de vento
    const windParticles = Array.from({ length: 34 }, () => ({
      x: Math.random() * 2 - 1,
      y: Math.random() * 2 - 1,
      life: Math.random(),
    }));

    let rafId = 0;
    let lastStatPush = 0;
    let lastFrame = performance.now();

    const renderRadar = (now) => {
      rafId = requestAnimationFrame(renderRadar);
      const dtSec = Math.min(0.1, (now - lastFrame) / 1000);
      lastFrame = now;

      const elapsedMin = (now - startMsRef.current) / 60000;

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const rect = canvas.getBoundingClientRect();
      const size = Math.max(40, Math.floor(Math.min(rect.width, rect.height) * dpr));
      const w = Math.max(40, Math.floor(rect.width * dpr));
      const h = Math.max(40, Math.floor(rect.height * dpr));

      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }

      const cx = w / 2;
      const cy = h / 2;
      const radiusPx = Math.max(20, size * 0.45);

      ctx.clearRect(0, 0, w, h);

      // 1. Preenche imagem Doppler offscreen dentro do raio do radar
      const imgData = offCtx.createImageData(gridRes, gridRes);
      const data = imgData.data;

      for (let py = 0; py < gridRes; py++) {
        const ny = (py / (gridRes - 1)) * 2 - 1;
        for (let px = 0; px < gridRes; px++) {
          const nx = (px / (gridRes - 1)) * 2 - 1;
          if (nx * nx + ny * ny > 1.0) continue;

          const kmX = nx * radarRangeKm;
          const kmY = ny * radarRangeKm;
          const v = sampleRadarField(scenario, kmX, kmY, elapsedMin);
          const rgba = intensityToDopplerRgba(v);
          if (rgba) {
            const idx = (py * gridRes + px) * 4;
            data[idx] = rgba[0];
            data[idx + 1] = rgba[1];
            data[idx + 2] = rgba[2];
            data[idx + 3] = rgba[3];
          }
        }
      }
      offCtx.putImageData(imgData, 0, 0);

      // Fundo circular escuro de radar meteorologico
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, radiusPx, 0, Math.PI * 2);
      ctx.fillStyle = '#050b14';
      ctx.fill();
      ctx.clip();

      // Desenha camada Doppler suavizada
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(offCanvas, cx - radiusPx, cy - radiusPx, radiusPx * 2, radiusPx * 2);

      // Particulas de vento atravessando o escopo
      const windRad = ((scenario.windDeg - 90) * Math.PI) / 180;
      const wvx = -Math.cos(windRad) * 0.28 * (scenario.windKmh / 40);
      const wvy = -Math.sin(windRad) * 0.28 * (scenario.windKmh / 40);

      ctx.strokeStyle = 'rgba(226, 232, 240, 0.22)';
      ctx.lineWidth = 1.1 * dpr;
      for (const p of windParticles) {
        p.x += wvx * dtSec;
        p.y += wvy * dtSec;
        p.life += dtSec * 0.5;
        if (p.x > 1 || p.x < -1 || p.y > 1 || p.y < -1 || p.life > 1) {
          p.x = Math.random() * 2 - 1;
          p.y = Math.random() * 2 - 1;
          p.life = 0;
        }
        const sx = cx + p.x * radiusPx;
        const sy = cy + p.y * radiusPx;
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(sx - wvx * 24 * dpr, sy - wvy * 24 * dpr);
        ctx.stroke();
      }

      // Grades cruzadas e aneis de distancia (33%, 66%, 100%)
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.22)';
      ctx.lineWidth = 1 * dpr;
      for (const frac of [0.333, 0.666, 1.0]) {
        ctx.beginPath();
        ctx.arc(cx, cy, radiusPx * frac, 0, Math.PI * 2);
        ctx.stroke();
      }

      ctx.beginPath();
      ctx.moveTo(cx - radiusPx, cy);
      ctx.lineTo(cx + radiusPx, cy);
      ctx.moveTo(cx, cy - radiusPx);
      ctx.lineTo(cx, cy + radiusPx);
      ctx.stroke();

      // Feixe rotativo de varredura Doppler (360°)
      const sweepAngle = ((now * 0.0014) % (Math.PI * 2));
      const beamGrad = ctx.createConicGradient(sweepAngle - 0.55, cx, cy);
      beamGrad.addColorStop(0, 'rgba(0, 229, 255, 0)');
      beamGrad.addColorStop(0.085, 'rgba(0, 229, 255, 0.22)');
      beamGrad.addColorStop(0.09, 'rgba(0, 229, 255, 0)');
      ctx.fillStyle = beamGrad;
      ctx.beginPath();
      ctx.arc(cx, cy, radiusPx, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = 'rgba(0, 229, 255, 0.85)';
      ctx.lineWidth = 1.6 * dpr;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + Math.cos(sweepAngle) * radiusPx, cy + Math.sin(sweepAngle) * radiusPx);
      ctx.stroke();

      // Desenha a silhueta real do circuito atual bem no centro (0,0) do radar!
      const bp = trackData?.basePath;
      if (Array.isArray(bp) && bp.length > 4) {
        let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
        for (const pt of bp) {
          if (pt[0] < minX) minX = pt[0];
          if (pt[0] > maxX) maxX = pt[0];
          if (pt[1] < minZ) minZ = pt[1];
          if (pt[1] > maxZ) maxZ = pt[1];
        }
        const tcx = (minX + maxX) / 2;
        const tcz = (minZ + maxZ) / 2;
        const spanM = Math.max(400, maxX - minX, maxZ - minZ);
        // Escala realista (exibida com leve destaque minimo de ~14% do raio para ficar legivel)
        const trackRadiusPx = Math.max(radiusPx * 0.14, ((spanM / 1000) / radarRangeKm) * radiusPx);
        const s = trackRadiusPx / (spanM / 2);

        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2.2 * dpr;
        ctx.beginPath();
        bp.forEach((pt, idx) => {
          const px = cx + (pt[0] - tcx) * s;
          const py = cy + (pt[1] - tcz) * s;
          if (idx === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        });
        ctx.closePath();
        ctx.stroke();
      } else {
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(cx, cy, 4 * dpr, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore();

      // Borda externa e pontos cardeais (N, S, L, O) + etiquetas de km
      ctx.strokeStyle = '#1e3a5f';
      ctx.lineWidth = 2 * dpr;
      ctx.beginPath();
      ctx.arc(cx, cy, radiusPx, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = '#94a3b8';
      ctx.font = `700 ${11 * dpr}px "JetBrains Mono", monospace`;
      ctx.textAlign = 'center';
      ctx.fillText('N', cx, cy - radiusPx + 14 * dpr);
      ctx.fillText('S', cx, cy + radiusPx - 6 * dpr);
      ctx.fillText('O', cx - radiusPx + 11 * dpr, cy + 4 * dpr);
      ctx.fillText('L', cx + radiusPx - 11 * dpr, cy + 4 * dpr);

      ctx.fillStyle = 'rgba(148, 163, 184, 0.72)';
      ctx.font = `600 ${9.5 * dpr}px "JetBrains Mono", monospace`;
      ctx.fillText(`${Math.round(radarRangeKm * 0.33)}km`, cx + radiusPx * 0.33, cy - 4 * dpr);
      ctx.fillText(`${Math.round(radarRangeKm * 0.66)}km`, cx + radiusPx * 0.66, cy - 4 * dpr);
      ctx.fillText(`${radarRangeKm}km`, cx + radiusPx - 18 * dpr, cy - 14 * dpr);

      // Atualiza acumulo de lamina d'agua na pista + previsao futura a cada 400ms
      const centerVal = sampleRadarField(scenario, 0, 0, elapsedMin);
      const rainInput = centerVal >= 0.34 ? (centerVal - 0.3) * 18 : -4.2; // Seca gradualmente quando sem chuva
      surfaceWaterRef.current = Math.max(
        0,
        Math.min(100, surfaceWaterRef.current + rainInput * dtSec * 0.45)
      );

      if (now - lastStatPush > 450) {
        lastStatPush = now;
        const futureOffsetsMin = [0, 2, 4, 6, 9, 12];
        const timeline = futureOffsetsMin.map((m) =>
          Math.round(sampleRadarField(scenario, 0, 0, elapsedMin + m) * 100)
        );

        let etaText = 'Sem chuva prevista nos próximos 12 min';
        if (centerVal >= 0.34) {
          const dryIdx = timeline.findIndex((v, i) => i > 0 && v < 34);
          etaText =
            dryIdx > 0
              ? `Chovendo na pista · Estiagem em ~${futureOffsetsMin[dryIdx]} min`
              : 'Chuva contínua sobre o autódromo';
        } else {
          const rainIdx = timeline.findIndex((v) => v >= 34);
          if (rainIdx > 0) {
            etaText = `Alerta: Frente de chuva chega à pista em ~${futureOffsetsMin[rainIdx]} min!`;
          }
        }

        setForecastStats({
          centerRain: Math.round(centerVal * 100),
          surfaceWaterPct: Number(surfaceWaterRef.current.toFixed(1)),
          timeline,
          etaText,
        });
      }
    };

    rafId = requestAnimationFrame(renderRadar);
    return () => cancelAnimationFrame(rafId);
  }, [scenario, radarRangeKm, trackData]);

  // Cruza a lamina d'agua do radar + sensor real de aderencia do PS5 para recomendar pneu!
  const realGrip = telemetry.coach?.gripPct ?? 98;
  const waterPct = forecastStats.surfaceWaterPct;
  const effectiveWetness = Math.max(waterPct, realGrip < 85 ? (92 - realGrip) * 1.8 : 0);

  let recTire = { code: 'SLICK (RS / RM / RH)', cls: 'slick', desc: 'Pista seca (< 30% água) · Máxima aderência' };
  if (effectiveWetness >= 65) {
    recTire = { code: 'CHUVA FORTE (W)', cls: 'wet', desc: 'Acima de 65% de água · Risco severo de aquaplanagem!' };
  } else if (effectiveWetness >= 31) {
    recTire = { code: 'INTERMEDIÁRIO (IM)', cls: 'inter', desc: 'Faixa ideal de crossover (31% – 65% de água)' };
  }

  // Calculadora de Pit-Stop e Economia de Combustivel (Lift & Coast)
  const { fuel, timing, environment } = telemetry;
  const lapsLeftInRace =
    timing.totalLaps > 0 && timing.currentLap > 0
      ? Math.max(0, timing.totalLaps - timing.currentLap + 1)
      : null;
  const targetFuelPerLap =
    lapsLeftInRace && lapsLeftInRace > 0 ? fuel.liters / lapsLeftInRace : null;
  const needPit =
    lapsLeftInRace !== null &&
    fuel.lapsRemaining !== null &&
    fuel.lapsRemaining < lapsLeftInRace - 0.15;

  return (
    <div className="weather-grid">
      {/* ==================== ESQUERDA/CENTRO: RADAR DOPPLER METEOROLOGICO ==================== */}
      <div className="motec-box doppler-radar-card">
        <div className="box-header">
          <span>RADAR METEOROLÓGICO DOPPLER · {trackData?.trackName || 'CIRCUITO ATIVO'}</span>
          <div className="radar-controls-top">
            <div className="range-pills">
              {[15, 30, 50].map((km) => (
                <button
                  key={km}
                  type="button"
                  className={`cam-pill ${radarRangeKm === km ? 'active' : ''}`}
                  onClick={() => setRadarRangeKm(km)}
                >
                  {km} KM
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="radar-scenario-bar">
          <span className="mini-label">CENÁRIO / SIMULAÇÃO TÁTICA:</span>
          <div className="scenario-btns">
            {Object.entries(WEATHER_SCENARIOS).map(([key, cfg]) => (
              <button
                key={key}
                type="button"
                className={`cam-pill ${scenarioKey === key ? 'active' : ''}`}
                onClick={() => setScenarioKey(key)}
              >
                {cfg.label}
              </button>
            ))}
          </div>
        </div>

        <div className="radar-canvas-stage">
          <canvas ref={canvasRef} className="doppler-canvas" />
        </div>

        <div className="doppler-scale-footer">
          <div className="doppler-legend-strip">
            <span className="d-chip cloud">NUVEM</span>
            <span className="d-chip light">FRACA</span>
            <span className="d-chip mod">MOD (IM)</span>
            <span className="d-chip heavy">FORTE (W)</span>
            <span className="d-chip storm">SEVERA</span>
          </div>
          <span className="wind-readout">
            VENTO {scenario.windKmh} KM/H ({scenario.windDeg}°)
          </span>
        </div>
      </div>

      {/* ==================== DIREITA: PREVISAO, LAMINA D'AGUA GT7 & ESTRATEGIA DE BOX ==================== */}
      <section className="panel-col weather-side-col">
        {/* Relogio Oficial da Pista + Previsao 12 min */}
        <div className="motec-box forecast-card">
          <div className="box-header">
            <span>HORA NA PISTA & PREVISÃO (12 MIN)</span>
            <span className="time-mult-pill">ESCALA {environment?.timeMultiplier || 1}x</span>
          </div>

          <div className="clock-eta-row">
            <div>
              <span className="mini-label">RELÓGIO DO AUTÓDROMO</span>
              <strong className="track-clock-digits">{environment?.trackClock || '12:00:00'}</strong>
            </div>
            <div className="eta-alert-box">
              <strong>{forecastStats.etaText}</strong>
            </div>
          </div>

          <div className="forecast-bars-6">
            {['AGORA', '+2m', '+4m', '+6m', '+9m', '+12m'].map((lbl, idx) => {
              const v = forecastStats.timeline[idx] || 0;
              const col =
                v >= 78 ? '#ef4444' : v >= 64 ? '#10b981' : v >= 34 ? '#38bdf8' : '#334155';
              return (
                <div key={lbl} className="fbar-col">
                  <div className="fbar-vtrack">
                    <div
                      className="fbar-vfill"
                      style={{ height: `${Math.max(6, v)}%`, backgroundColor: col }}
                    />
                  </div>
                  <span className="fbar-lbl">{lbl}</span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Medidor Oficial de Lamina d'Agua estilo GT7 (Crossover Slick / IM / Wet) */}
        <div className="motec-box surface-water-card">
          <div className="box-header">
            <span>LÂMINA D'ÁGUA & ADERÊNCIA DA PISTA</span>
            <span className="box-sub">GRIP UDP: {realGrip}%</span>
          </div>

          <div className={`tire-rec-banner ${recTire.cls}`}>
            <div>
              <span className="mini-label">COMPOSTO IDEAL AGORA</span>
              <strong>{recTire.code}</strong>
            </div>
            <small>{recTire.desc}</small>
          </div>

          <div className="gt7-water-meter">
            <div className="water-zones-labels">
              <span>SECO (SLICK)</span>
              <span>INTER (IM · 33%)</span>
              <span>CHUVA (W · 66%)</span>
            </div>
            <div className="gt7-water-track">
              <div className="water-divider" style={{ left: '33.3%' }} />
              <div className="water-divider" style={{ left: '66.6%' }} />
              <div
                className="gt7-water-fill"
                style={{ width: `${Math.min(100, effectiveWetness)}%` }}
              />
            </div>
          </div>
        </div>

        {/* Estrategia de Pit-Stop & Lift-and-Coast */}
        <div className="motec-box strategy-pit-card">
          <div className="box-header">
            <span>ESTRATÉGIA DE CORRIDA & FUEL SAVING</span>
          </div>

          <div className="pit-grid-2">
            <div className="vital-cell">
              <span className="vital-label">AUTONOMIA ATUAL</span>
              <span className="vital-val accent-cyan">
                {fuel.lapsRemaining !== null ? `${fuel.lapsRemaining.toFixed(1)} v` : '--'}
              </span>
            </div>
            <div className="vital-cell">
              <span className="vital-label">STATUS DE PARADA</span>
              <span className={`vital-val ${needPit ? 'warn' : ''}`}>
                {lapsLeftInRace === null
                  ? 'TREINO LIVRE'
                  : needPit
                  ? 'BOX OBRIGATÓRIO'
                  : 'FECHA SEM BOX'}
              </span>
            </div>
          </div>

          <div className="fuel-save-Advice">
            {targetFuelPerLap !== null && fuel.perLap !== null ? (
              needPit ? (
                <span>
                  Consumo atual: <strong>{fuel.perLap.toFixed(2)} L/v</strong> · Para ir até o fim sem parar,
                  reduza mapa/tire o pé para <strong>{targetFuelPerLap.toFixed(2)} L/v</strong>.
                </span>
              ) : (
                <span>
                  Margem positiva! Você pode gastar até <strong>{targetFuelPerLap.toFixed(2)} L/v</strong> (atual:{' '}
                  <strong>{fuel.perLap.toFixed(2)} L/v</strong>) para fechar as {lapsLeftInRace} voltas restantes.
                </span>
              )
            ) : (
              <span>
                Complete voltas em corrida para calcular automaticamente a meta de Lift & Coast e janela de Box.
              </span>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
