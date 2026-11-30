// Aba ENGENHARIA (Estilo MoTeC i2 / F1 Pit-Wall):
// - Delta em Tempo Real curva a curva + Setores S1/S2/S3 + Volta Ideal Teorica + Historico com Exportacao CSV
// - Grafico Real de Escalonamento das 8 Marchas (RPM x KM/H) + Embreagem/Caixa
// - Force Feedback Clipping, Corte Real de TCS/ABS, Subesterco/Sobresterco, Inclinacao do Asfalto e Driving Coach!

import React from 'react';
import { formatLapTime, formatDelta } from '../utils/formatters.js';

function formatSector(ms) {
  if (!ms || ms <= 0) return '--.---';
  return (ms / 1000).toFixed(3);
}

function exportLapHistoryCsv(lapHistory, carName, trackName) {
  if (!lapHistory || lapHistory.length === 0) return;
  const header = 'Volta,Tempo_ms,Tempo_Formatado,S1_s,S2_s,S3_s,Vel_Max_kmh,Combustivel_L,Temp_Media_Pneus_C\n';
  const rows = [...lapHistory]
    .reverse()
    .map((l) =>
      [
        l.lap,
        l.timeMs,
        formatLapTime(l.timeMs),
        l.s1Ms ? (l.s1Ms / 1000).toFixed(3) : '',
        l.s2Ms ? (l.s2Ms / 1000).toFixed(3) : '',
        l.s3Ms ? (l.s3Ms / 1000).toFixed(3) : '',
        l.topSpeedKmh,
        l.fuelUsed ?? '',
        l.avgTireTemp ?? '',
      ].join(',')
    )
    .join('\n');

  const blob = new Blob([header + rows], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `gt7_telemetria_${(trackName || 'sessao').replace(/\s+/g, '_')}_${(carName || 'carro').replace(/\s+/g, '_')}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

function GearboxChart({ gearbox, rpm, maxAlertRpm, speedKmh, gear }) {
  const ratios = gearbox?.ratios?.length ? gearbox.ratios : [3.12, 2.28, 1.78, 1.44, 1.21, 1.03];
  const topSpeed = Math.max(220, gearbox?.topSpeedKmh || 290, speedKmh + 10);
  const maxRpm = Math.max(6500, maxAlertRpm || 8800);
  const minRatio = ratios[ratios.length - 1] || 1.0;

  const w = 360;
  const h = 165;
  const padL = 36;
  const padR = 14;
  const padT = 12;
  const padB = 24;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  const xOfSpeed = (spd) => padL + Math.min(1, Math.max(0, spd / topSpeed)) * plotW;
  const yOfRpm = (r) => padT + plotH - Math.min(1, Math.max(0, r / maxRpm)) * plotH;

  const activeGearNum = Number(gear);

  // Calcula velocidade maxima de cada marcha proporcionalmente a razao final
  const gearLines = ratios.map((r, idx) => {
    const gNum = idx + 1;
    const gearMaxSpeed = topSpeed * (minRatio / r);
    return {
      gNum,
      ratio: r,
      maxSpeed: gearMaxSpeed,
      x2: xOfSpeed(gearMaxSpeed),
      y2: yOfRpm(maxRpm),
    };
  });

  const dotX = xOfSpeed(speedKmh);
  const dotY = yOfRpm(rpm);

  return (
    <div className="gearbox-chart-wrap">
      <svg viewBox={`0 0 ${w} ${h}`} className="gearbox-svg">
        {/* Grade de fundo */}
        {[0.25, 0.5, 0.75, 1.0].map((f) => {
          const y = padT + plotH * (1 - f);
          return (
            <g key={f}>
              <line x1={padL} y1={y} x2={w - padR} y2={y} stroke="#192334" strokeWidth="1" />
              <text x={padL - 5} y={y + 3} textAnchor="end" fill="#64748b" fontSize="8.5" fontFamily="JetBrains Mono">
                {Math.round((maxRpm * f) / 1000)}k
              </text>
            </g>
          );
        })}

        {[0, 0.25, 0.5, 0.75, 1.0].map((f) => {
          const x = padL + plotW * f;
          return (
            <text
              key={f}
              x={x}
              y={h - 6}
              textAnchor="middle"
              fill="#64748b"
              fontSize="8.5"
              fontFamily="JetBrains Mono"
            >
              {Math.round(topSpeed * f)}
            </text>
          );
        })}

        {/* Linhas de queda de RPM (dente de serra) e retas de cada marcha */}
        {gearLines.map((gl, i) => {
          const isCurrent = gl.gNum === activeGearNum;
          const next = gearLines[i + 1];
          const dropRpm = next ? maxRpm * (next.ratio / gl.ratio) : null;

          return (
            <g key={gl.gNum}>
              <line
                x1={padL}
                y1={padT + plotH}
                x2={gl.x2}
                y2={gl.y2}
                stroke={isCurrent ? '#00e5ff' : '#334155'}
                strokeWidth={isCurrent ? '2.6' : '1.5'}
              />
              {next && dropRpm && (
                <line
                  x1={gl.x2}
                  y1={gl.y2}
                  x2={gl.x2}
                  y2={yOfRpm(dropRpm)}
                  stroke="#ff1744"
                  strokeWidth="1.1"
                  strokeDasharray="3 2"
                  opacity="0.65"
                />
              )}
              <text
                x={gl.x2}
                y={gl.y2 - 3}
                textAnchor="middle"
                fill={isCurrent ? '#00e5ff' : '#94a3b8'}
                fontSize="9"
                fontWeight="800"
                fontFamily="JetBrains Mono"
              >
                {gl.gNum}ª
              </text>
            </g>
          );
        })}

        {/* Ponto de operacao ao vivo do carro */}
        <circle cx={dotX} cy={dotY} r="5.5" fill="#00e676" stroke="#ffffff" strokeWidth="1.8" />
      </svg>

      <div className="ratios-pills-row">
        {ratios.map((r, i) => (
          <div
            key={i}
            className={`ratio-pill ${i + 1 === activeGearNum ? 'active' : ''}`}
          >
            <span>{i + 1}ª</span>
            <strong>{r.toFixed(2)}</strong>
          </div>
        ))}
      </div>
    </div>
  );
}

export function EngineeringView({ telemetry, trackData }) {
  const { timing, gearbox, coach, surface, ffbTorque, throttle, brake, rawThrottle, rawBrake, car } =
    telemetry;

  const sectors = timing.sectors || {
    current: [null, null, null],
    last: [null, null, null],
    best: [null, null, null],
    optimalLapMs: null,
  };
  const lapHistory = timing.lapHistory || [];

  const liveDelta = timing.liveDeltaMs;
  const deltaClampedPct =
    liveDelta !== null ? Math.max(-50, Math.min(50, (liveDelta / 1500) * 50)) : 0;

  const ffbAbsPct = Math.min(100, Math.round(Math.abs(ffbTorque || 0) * 100));
  const isFfbClipping = ffbAbsPct >= 94;

  const tcsCut = Math.max(0, Math.round((rawThrottle || throttle) - throttle));
  const absCut = Math.max(0, Math.round((rawBrake || brake) - brake));

  const bal = coach?.balance || 0; // -100 (subesterco) .. +100 (sobresterco)
  const potentialGainMs =
    timing.bestLapMs > 0 && sectors.optimalLapMs > 0
      ? sectors.optimalLapMs - timing.bestLapMs
      : null;

  return (
    <div className="eng-grid">
      {/* ==================== COLUNA 1: DELTA AO VIVO, SETORES & HISTORICO ==================== */}
      <section className="panel-col">
        {/* Card Delta em Tempo Real */}
        <div className="motec-box eng-delta-card">
          <div className="box-header">
            <span>DELTA EM TEMPO REAL (METRO A METRO)</span>
            <span className="box-sub">VOLTA {Math.round((timing.lapProgress || 0) * 100)}%</span>
          </div>

          <div className="live-delta-hero">
            <span
              className={`live-delta-digits ${
                liveDelta === null ? 'neutral' : liveDelta <= 0 ? 'ahead' : 'behind'
              }`}
            >
              {liveDelta !== null ? formatDelta(liveDelta) : '--.---s'}
            </span>
            <span className="live-delta-hint">
              {liveDelta === null
                ? 'Complete 1 volta limpa para ativar a referência ao vivo'
                : liveDelta <= 0
                ? 'ABAIXO DA SUA MELHOR VOLTA'
                : 'ACIMA DA SUA MELHOR VOLTA'}
            </span>
          </div>

          <div className="delta-bidir-track">
            <div className="delta-center-tick" />
            {liveDelta !== null && (
              <div
                className={`delta-bidir-fill ${liveDelta <= 0 ? 'ahead' : 'behind'}`}
                style={{
                  left: liveDelta <= 0 ? `${50 + deltaClampedPct}%` : '50%',
                  width: `${Math.abs(deltaClampedPct)}%`,
                }}
              />
            )}
          </div>
        </div>

        {/* Card Setores S1 / S2 / S3 + Volta Ideal */}
        <div className="motec-box eng-sectors-card">
          <div className="box-header">
            <span>PARCIAIS POR SETOR & VOLTA IDEAL</span>
            {potentialGainMs !== null && potentialGainMs < 0 && (
              <span className="delta-pill delta-good">POTENCIAL {formatDelta(potentialGainMs)}</span>
            )}
          </div>

          <div className="sectors-3col">
            {[0, 1, 2].map((idx) => {
              const curVal = sectors.current[idx] ?? sectors.last[idx];
              const bestVal = sectors.best[idx];
              const isPurple = curVal && bestVal && curVal <= bestVal + 5;
              const isGreen = curVal && bestVal && !isPurple && curVal <= bestVal + 250;

              return (
                <div
                  key={idx}
                  className={`sector-box ${isPurple ? 'sec-purple' : isGreen ? 'sec-green' : ''}`}
                >
                  <div className="sec-head">
                    <span>SETOR {idx + 1}</span>
                    {isPurple && <b>ROXO</b>}
                  </div>
                  <strong className="sec-cur">{formatSector(curVal)}</strong>
                  <small className="sec-best">IDEAL: {formatSector(bestVal)}</small>
                </div>
              );
            })}
          </div>

          <div className="optimal-lap-banner">
            <div>
              <span className="mini-label">VOLTA IDEAL TEÓRICA (S1+S2+S3)</span>
              <strong className="opt-time">{formatLapTime(sectors.optimalLapMs ?? -1)}</strong>
            </div>
            <div className="right-align">
              <span className="mini-label">MELHOR REAL</span>
              <strong className="real-best-time">{formatLapTime(timing.bestLapMs)}</strong>
            </div>
          </div>
        </div>

        {/* Card Historico de Voltas + Exportar CSV */}
        <div className="motec-box eng-history-card">
          <div className="box-header">
            <span>HISTÓRICO DE VOLTAS ({lapHistory.length})</span>
            <button
              type="button"
              className="btn-reset-mini"
              disabled={lapHistory.length === 0}
              onClick={() => exportLapHistoryCsv(lapHistory, car?.name, trackData?.trackName)}
            >
              EXPORTAR CSV
            </button>
          </div>

          <div className="history-table-wrap">
            {lapHistory.length === 0 ? (
              <div className="empty-history">
                As voltas completadas aparecerão aqui com parciais, velocidade máxima e consumo.
              </div>
            ) : (
              <table className="lap-table">
                <thead>
                  <tr>
                    <th>V</th>
                    <th>TEMPO</th>
                    <th>S1</th>
                    <th>S2</th>
                    <th>S3</th>
                    <th>MÁX</th>
                    <th>COMB</th>
                  </tr>
                </thead>
                <tbody>
                  {lapHistory.map((row, i) => (
                    <tr key={`${row.lap}-${i}`} className={row.isBest ? 'best-lap-tr' : ''}>
                      <td>{row.lap}</td>
                      <td className="mono-bold">{formatLapTime(row.timeMs)}</td>
                      <td>{formatSector(row.s1Ms)}</td>
                      <td>{formatSector(row.s2Ms)}</td>
                      <td>{formatSector(row.s3Ms)}</td>
                      <td>{row.topSpeedKmh}</td>
                      <td>{row.fuelUsed ? `${row.fuelUsed}L` : '--'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      </section>

      {/* ==================== COLUNA 2: ESCALONAMENTO REAL DE CAMBIO & TRANSMISSAO ==================== */}
      <section className="panel-col">
        <div className="motec-box eng-gearbox-card">
          <div className="box-header">
            <span>DIAGRAMA DE CÂMBIO REAL DO CARRO (RPM × KM/H)</span>
            <span className="box-sub">TOP {gearbox?.topSpeedKmh || 285} KM/H</span>
          </div>

          <GearboxChart
            gearbox={gearbox}
            rpm={telemetry.rpm}
            maxAlertRpm={telemetry.maxAlertRpm}
            speedKmh={telemetry.speedKmh}
            gear={telemetry.gear}
          />
        </div>

        <div className="motec-box eng-clutch-card">
          <div className="box-header">
            <span>TRANSMISSÃO, EMBREAGEM & CORTE DE ASSISTÊNCIAS</span>
          </div>

          <div className="clutch-metrics-grid">
            <div className="vital-cell">
              <span className="vital-label">PEDAL EMBREAGEM</span>
              <span className="vital-val">
                {Math.round(gearbox?.clutchPedal || 0)}
                <small>%</small>
              </span>
            </div>
            <div className="vital-cell">
              <span className="vital-label">ACOPLAMENTO</span>
              <span className="vital-val accent-cyan">
                {Math.round(gearbox?.clutchEngagement ?? 100)}
                <small>%</small>
              </span>
            </div>
            <div className="vital-cell">
              <span className="vital-label">RPM EIXO CAIXA</span>
              <span className="vital-val">{(gearbox?.gearboxRpm || 0).toLocaleString('en-US')}</span>
            </div>
            <div className="vital-cell">
              <span className="vital-label">SISTEMA ERS</span>
              <span className="vital-val">{telemetry.engine?.hasErs ? 'ATIVO' : 'N/A'}</span>
            </div>
          </div>

          <div className="assist-cuts-block">
            <div className="hbar-group">
              <div className="hbar-head">
                <span>CORTE DE TRAÇÃO (TCS: PEDAL vs MOTOR)</span>
                <strong className={tcsCut > 3 ? 'warn-txt' : ''}>
                  {tcsCut > 0 ? `-${tcsCut}%` : '0%'}
                </strong>
              </div>
              <div className="hbar-track">
                <div className="hbar-fill amber" style={{ width: `${Math.min(100, tcsCut * 2)}%` }} />
              </div>
            </div>

            <div className="hbar-group">
              <div className="hbar-head">
                <span>MODULAÇÃO DE FREIO (ABS)</span>
                <strong className={absCut > 3 ? 'warn-txt' : ''}>
                  {absCut > 0 ? `-${absCut}%` : '0%'}
                </strong>
              </div>
              <div className="hbar-track">
                <div className="hbar-fill brk" style={{ width: `${Math.min(100, absCut * 2)}%` }} />
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ==================== COLUNA 3: FFB, BALANCO DO CHASSI, ASFALTO & DRIVING COACH ==================== */}
      <section className="panel-col">
        <div className="motec-box eng-ffb-card">
          <div className="box-header">
            <span>TORQUE DO VOLANTE (FORCE FEEDBACK)</span>
            {isFfbClipping && <span className="clipping-alert">CLIPPING!</span>}
          </div>

          <div className="hbar-group">
            <div className="hbar-head">
              <span>CARGA FFB ({telemetry.ffbTorque?.toFixed(2)} Nm norm.)</span>
              <strong>{ffbAbsPct}%</strong>
            </div>
            <div className="hbar-track tall-track">
              <div
                className={`hbar-fill ${isFfbClipping ? 'brk' : 'cyan-bar'}`}
                style={{ width: `${ffbAbsPct}%` }}
              />
            </div>
          </div>

          <div className="balance-meter-wrap">
            <div className="hbar-head">
              <span>SUBESTERÇO (FRENTE)</span>
              <strong>{bal < -12 ? 'SAINDO DE FRENTE' : bal > 12 ? 'TRASEIRA SOLTA' : 'NEUTRO'}</strong>
              <span>SOBRESTERÇO</span>
            </div>
            <div className="delta-bidir-track">
              <div className="delta-center-tick" />
              <div
                className="delta-bidir-fill balance-fill"
                style={{
                  left: bal < 0 ? `${50 + bal * 0.5}%` : '50%',
                  width: `${Math.abs(bal * 0.5)}%`,
                }}
              />
            </div>
          </div>

          <div className="surface-angles-grid">
            <div className="vital-cell">
              <span className="vital-label">BANKING CURVA</span>
              <span className="vital-val">
                {surface?.bankingDeg || 0}
                <small>°</small>
              </span>
            </div>
            <div className="vital-cell">
              <span className="vital-label">RAMPA / INCLIN.</span>
              <span className="vital-val">
                {surface?.slopeDeg || 0}
                <small>°</small>
              </span>
            </div>
            <div className="vital-cell">
              <span className="vital-label">ALTURA CHASSI</span>
              <span className="vital-val">
                {telemetry.bodyHeightMm || 0}
                <small>mm</small>
              </span>
            </div>
            <div className="vital-cell">
              <span className="vital-label">ADERÊNCIA REAL</span>
              <span className="vital-val accent-cyan">
                {coach?.gripPct ?? 98}
                <small>%</small>
              </span>
            </div>
          </div>
        </div>

        <div className="motec-box eng-coach-card">
          <div className="box-header">
            <span>ANÁLISE DE PILOTAGEM (JANELA 10s)</span>
          </div>

          <div className="coach-bars-stack">
            <div className="hbar-group">
              <div className="hbar-head">
                <span>ACELERAÇÃO PLENA (FULL THROTTLE)</span>
                <strong>{coach?.fullThrottlePct || 0}%</strong>
              </div>
              <div className="hbar-track">
                <div className="hbar-fill thr" style={{ width: `${coach?.fullThrottlePct || 0}%` }} />
              </div>
            </div>

            <div className="hbar-group">
              <div className="hbar-head">
                <span>TRAIL BRAKING (FREANDO EM CURVA)</span>
                <strong>{coach?.trailBrakePct || 0}%</strong>
              </div>
              <div className="hbar-track">
                <div className="hbar-fill cyan-bar" style={{ width: `${coach?.trailBrakePct || 0}%` }} />
              </div>
            </div>

            <div className="hbar-group">
              <div className="hbar-head">
                <span>COASTING (SEM ACELERAR NEM FREAR)</span>
                <strong className={(coach?.coastingPct || 0) > 18 ? 'warn-txt' : ''}>
                  {coach?.coastingPct || 0}%
                </strong>
              </div>
              <div className="hbar-track">
                <div className="hbar-fill amber" style={{ width: `${coach?.coastingPct || 0}%` }} />
              </div>
            </div>
          </div>

          <div className="last-braking-callout">
            <span className="mini-label">ÚLTIMA FRENAGEM FORTE REGISTRADA</span>
            {coach?.lastBraking ? (
              <strong>
                {coach.lastBraking.fromKmh} → {coach.lastBraking.toKmh} km/h em{' '}
                <em>{coach.lastBraking.distM} metros</em>
              </strong>
            ) : (
              <strong>Aguardando zona de frenagem forte...</strong>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
