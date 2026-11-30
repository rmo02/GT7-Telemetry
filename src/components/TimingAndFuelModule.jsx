import React from 'react';
import { formatLapTime, formatDelta } from '../utils/formatters.js';

export function TimingAndFuelModule({ timing, fuel, onResetSession }) {
  const hasDelta = timing.deltaLastBestMs !== null;
  const isDeltaGood = hasDelta && timing.deltaLastBestMs <= 0;

  const isLowFuel =
    (fuel.lapsRemaining !== null && fuel.lapsRemaining < 2.0) ||
    (fuel.capacity > 0 && fuel.pct < 12);
  const isWarnFuel =
    !isLowFuel &&
    ((fuel.lapsRemaining !== null && fuel.lapsRemaining < 3.5) ||
      (fuel.capacity > 0 && fuel.pct < 22));

  return (
    <section className="panel-col right-col">
      {/* Cabecalho de Posicao e Volta */}
      <div className="race-pos-row">
        <div className="motec-box pos-card">
          <span className="mini-label">POSIÇÃO</span>
          <div className="pos-value">
            {timing.position ? (
              <>
                <span className="pos-p">P</span>
                <span className="pos-main">{timing.position}</span>
                {timing.totalCars ? <span className="pos-total">/{timing.totalCars}</span> : null}
              </>
            ) : (
              <span className="pos-main">--</span>
            )}
          </div>
        </div>

        <div className="motec-box pos-card">
          <span className="mini-label">VOLTA</span>
          <div className="pos-value">
            <span className="pos-main">{timing.currentLap || 0}</span>
            {timing.totalLaps > 0 && <span className="pos-total">/{timing.totalLaps}</span>}
          </div>
        </div>
      </div>

      {/* Cronometragem de Voltas */}
      <div className="motec-box timing-box">
        <div className="box-header">
          <span>CRONOMETRAGEM</span>
          {hasDelta && (
            <span className={`delta-pill ${isDeltaGood ? 'delta-good' : 'delta-slow'}`}>
              {formatDelta(timing.deltaLastBestMs)}
            </span>
          )}
        </div>

        <div className="lap-row current-lap-row">
          <span className="lap-tag">ATUAL</span>
          <span className="lap-time current">{formatLapTime(timing.currentLapMs)}</span>
        </div>

        <div className="lap-row">
          <span className="lap-tag">ÚLTIMA</span>
          <span className="lap-time last">{formatLapTime(timing.lastLapMs)}</span>
        </div>

        <div className="lap-row">
          <span className="lap-tag best-tag">MELHOR</span>
          <span className="lap-time best">{formatLapTime(timing.bestLapMs)}</span>
        </div>
      </div>

      {/* Computador Estrategico de Combustivel */}
      <div
        className={`motec-box fuel-box ${isLowFuel ? 'fuel-critical' : isWarnFuel ? 'fuel-warn' : ''}`}
      >
        <div className="box-header">
          <span>COMBUSTÍVEL & ESTRATÉGIA</span>
          <button
            type="button"
            className="btn-reset-mini"
            onClick={onResetSession}
            title="Zerar media de consumo e sessao"
          >
            RESET
          </button>
        </div>

        <div className="fuel-main-row">
          <div className="fuel-liters-block">
            <span className="fuel-big">{fuel.liters.toFixed(1)}</span>
            <span className="fuel-unit">{fuel.capacity > 0 ? 'L' : '%'}</span>
          </div>

          <div className="fuel-laps-est">
            <span className="mini-label">EST. RESTANTE</span>
            <span className="fuel-laps-num">
              {fuel.lapsRemaining !== null ? `${fuel.lapsRemaining.toFixed(1)}` : '--.-'}
              <small> VOLTAS</small>
            </span>
          </div>
        </div>

        <div className="fuel-bar-track">
          <div
            className="fuel-bar-fill"
            style={{ width: `${Math.max(0, Math.min(100, fuel.pct))}%` }}
          />
        </div>

        <div className="fuel-sub-row">
          <span>TANQUE: {fuel.pct.toFixed(0)}%</span>
          <span>
            CONSUMO: <strong>{fuel.perLap !== null ? `${fuel.perLap.toFixed(2)} L/v` : 'Calc...'}</strong>
          </span>
        </div>

        {isLowFuel && <div className="box-alert-banner">BOX NESTA VOLTA · COMBUSTÍVEL BAIXO</div>}
      </div>
    </section>
  );
}
