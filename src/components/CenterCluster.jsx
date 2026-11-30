import React from 'react';

function GForceMeter({ gForce }) {
  const maxG = 2.5;
  const clampedX = Math.max(-1, Math.min(1, gForce.lat / maxG));
  const clampedY = Math.max(-1, Math.min(1, -gForce.lon / maxG));
  const totalG = Math.hypot(gForce.lat, gForce.lon).toFixed(1);

  return (
    <div className="gforce-widget">
      <div className="gforce-circle">
        <div className="gforce-cross-h" />
        <div className="gforce-cross-v" />
        <div className="gforce-ring-inner" />
        <div
          className="gforce-dot"
          style={{
            left: `${50 + clampedX * 42}%`,
            top: `${50 + clampedY * 42}%`,
          }}
        />
      </div>
      <div className="gforce-readout">
        <span className="gforce-label">FORÇA G</span>
        <span className="gforce-val">{totalG}G</span>
      </div>
    </div>
  );
}

export function CenterCluster({
  gear,
  suggestedGear,
  speedKmh,
  rpm,
  maxAlertRpm,
  revLimiterBlink,
  throttle,
  brake,
  gForce,
  isPaused,
}) {
  const isShiftNow = revLimiterBlink || (maxAlertRpm > 0 && rpm >= maxAlertRpm * 0.985);

  return (
    <section className="panel-col center-col">
      <div className="center-main-deck">
        {/* Coluna vertical de Freio */}
        <div className="pedal-column brake-col">
          <span className="pedal-pct">{Math.round(brake)}</span>
          <div className="pedal-bar-outer">
            <div className="pedal-bar-fill brake-fill" style={{ height: `${brake}%` }} />
            <div className="pedal-grid-lines">
              <span />
              <span />
              <span />
            </div>
          </div>
          <span className="pedal-tag">BRK</span>
        </div>

        {/* Bloco Central de Marcha, Sugerida, Velocidade e RPM */}
        <div className={`gear-speed-core ${isShiftNow ? 'core-shift-alert' : ''}`}>
          <div className="rpm-numeric-top">
            <span className="rpm-tag">RPM</span>
            <span className="rpm-digits">{rpm.toLocaleString('en-US')}</span>
          </div>

          <div className="gear-stage">
            <div className={`gear-giant ${isShiftNow ? 'gear-shift' : ''}`}>{gear}</div>

            {suggestedGear !== null && (
              <div className="suggested-gear-badge" title="Marcha sugerida pelo GT7 para a proxima curva">
                <span className="sug-title">SUG</span>
                <span className="sug-num">{suggestedGear}</span>
              </div>
            )}
          </div>

          <div className="speed-stage">
            <span className="speed-digits">{speedKmh}</span>
            <span className="speed-unit">KM/H</span>
          </div>

          {isPaused && <div className="paused-banner">PAUSADO</div>}
        </div>

        {/* Coluna vertical de Acelerador */}
        <div className="pedal-column throttle-col">
          <span className="pedal-pct">{Math.round(throttle)}</span>
          <div className="pedal-bar-outer">
            <div className="pedal-bar-fill throttle-fill" style={{ height: `${throttle}%` }} />
            <div className="pedal-grid-lines">
              <span />
              <span />
              <span />
            </div>
          </div>
          <span className="pedal-tag">THR</span>
        </div>
      </div>

      {/* Rodape do centro: Forca G + Barras lineares rapidas */}
      <div className="motec-box dynamics-footer">
        <GForceMeter gForce={gForce} />
        <div className="dynamics-stats">
          <div className="dyn-stat">
            <span className="dyn-lbl">LAT G</span>
            <span className="dyn-num">
              {gForce.lat >= 0 ? '+' : ''}
              {gForce.lat.toFixed(2)}
            </span>
          </div>
          <div className="dyn-stat">
            <span className="dyn-lbl">LON G</span>
            <span className="dyn-num">
              {gForce.lon >= 0 ? '+' : ''}
              {gForce.lon.toFixed(2)}
            </span>
          </div>
          <div className="dyn-stat">
            <span className="dyn-lbl">CORTE</span>
            <span className="dyn-num">{maxAlertRpm}</span>
          </div>
        </div>
      </div>
    </section>
  );
}
