import React from 'react';
import { getTireTempTheme } from '../utils/formatters.js';

function TireCard({ code, label, tire, side }) {
  const theme = getTireTempTheme(tire.temp);
  const suspPct = Math.max(5, Math.min(100, tire.susp));
  const isLock = tire.status === 'lock';
  const isSpin = tire.status === 'spin';

  return (
    <div
      className={`tire-card ${side} ${isLock ? 'tire-lock' : ''} ${isSpin ? 'tire-spin' : ''}`}
      style={{
        backgroundColor: theme.bg,
        borderColor: isLock ? '#ffea00' : isSpin ? '#e040fb' : theme.border,
      }}
    >
      <div className="tire-card-header">
        <span className="tire-pos">{code}</span>
        {isLock ? (
          <span className="tire-alert lock">LOCK</span>
        ) : isSpin ? (
          <span className="tire-alert spin">SPIN</span>
        ) : (
          <span className="tire-state" style={{ color: theme.text }}>
            {theme.label}
          </span>
        )}
      </div>

      <div className="tire-body">
        {side === 'left' && (
          <div className="susp-mini-track" title={`Altura suspensao ${label}: ${tire.susp} mm`}>
            <div className="susp-mini-fill" style={{ height: `${suspPct}%`, backgroundColor: theme.bar }} />
          </div>
        )}

        <div className="tire-temp-value">
          <span className="temp-num">{Math.round(tire.temp)}</span>
          <span className="temp-unit">°C</span>
        </div>

        {side === 'right' && (
          <div className="susp-mini-track" title={`Altura suspensao ${label}: ${tire.susp} mm`}>
            <div className="susp-mini-fill" style={{ height: `${suspPct}%`, backgroundColor: theme.bar }} />
          </div>
        )}
      </div>

      <div className="tire-footer">
        <span>SUSP {tire.susp}mm</span>
      </div>
    </div>
  );
}

export function TiresModule({ tires, engine, flags }) {
  return (
    <section className="panel-col left-col">
      <div className="motec-box tires-box">
        <div className="box-header">
          <span>TEMPERATURA & CARGA DOS PNEUS</span>
          <span className="box-sub">IDEAL 75–94°C</span>
        </div>

        <div className="tires-grid">
          <TireCard code="FL" label="Dianteiro Esq" tire={tires.fl} side="left" />
          <TireCard code="FR" label="Dianteiro Dir" tire={tires.fr} side="right" />
          <TireCard code="RL" label="Traseiro Esq" tire={tires.rl} side="left" />
          <TireCard code="RR" label="Traseiro Dir" tire={tires.rr} side="right" />
        </div>
      </div>

      <div className="motec-box vitals-box">
        <div className="box-header">
          <span>MOTOR & PRESSÕES</span>
        </div>
        <div className="vitals-grid">
          <div className="vital-cell">
            <span className="vital-label">ÁGUA</span>
            <span className={`vital-val ${engine.waterTemp > 105 ? 'warn' : ''}`}>
              {engine.waterTemp}
              <small>°C</small>
            </span>
          </div>
          <div className="vital-cell">
            <span className="vital-label">ÓLEO</span>
            <span className={`vital-val ${engine.oilTemp > 125 ? 'warn' : ''}`}>
              {engine.oilTemp}
              <small>°C</small>
            </span>
          </div>
          <div className="vital-cell">
            <span className="vital-label">PRESS. ÓLEO</span>
            <span className="vital-val">
              {engine.oilPressure.toFixed(1)}
              <small>bar</small>
            </span>
          </div>
          <div className="vital-cell">
            <span className="vital-label">TURBO</span>
            <span className={`vital-val ${engine.turboBar > 0.05 ? 'accent-cyan' : ''}`}>
              {engine.hasTurbo
                ? `${engine.turboBar >= 0 ? '+' : ''}${engine.turboBar.toFixed(2)}`
                : 'N/A'}
              {engine.hasTurbo && <small>bar</small>}
            </span>
          </div>
        </div>
      </div>

      <div className="assists-row">
        <div className={`assist-pill ${flags.tcsActive ? 'active-amber' : ''}`}>TCS</div>
        <div className={`assist-pill ${flags.asmActive ? 'active-amber' : ''}`}>ASM</div>
        <div className={`assist-pill ${flags.lights ? 'active-cyan' : ''}`}>
          {flags.highBeam ? 'FAROL ALTO' : 'FAROL'}
        </div>
        <div className={`assist-pill ${flags.handbrake ? 'active-red' : ''}`}>FREIO MÃO</div>
      </div>
    </section>
  );
}
