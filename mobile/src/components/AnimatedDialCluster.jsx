// Osciloscopio 3 canais (Velocidade + Acelerador + Freio) + Tacometro Circular Animado
import React, { useEffect, useRef } from 'react';

export function polarToCartesian(cx, cy, r, angleDeg) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  };
}

export function describeArc(cx, cy, r, startAngle, endAngle) {
  if (Math.abs(endAngle - startAngle) < 0.2) return '';
  const start = polarToCartesian(cx, cy, r, endAngle);
  const end = polarToCartesian(cx, cy, r, startAngle);
  const largeArc = endAngle - startAngle <= 180 ? '0' : '1';
  return `M ${start.x} ${start.y} A ${r} ${r} 0 ${largeArc} 0 ${end.x} ${end.y}`;
}

export function PedalTraceCanvas({ pedalHistoryRef, maxSpeedRef = 300, tall = false }) {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    let rafId = 0;

    const draw = () => {
      rafId = requestAnimationFrame(draw);
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const rect = canvas.getBoundingClientRect();
      const w = Math.max(10, Math.floor(rect.width * dpr));
      const h = Math.max(10, Math.floor(rect.height * dpr));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }

      ctx.clearRect(0, 0, w, h);

      ctx.strokeStyle = 'rgba(148, 163, 184, 0.12)';
      ctx.lineWidth = 1 * dpr;
      for (const frac of [0.25, 0.5, 0.75]) {
        const y = h * frac;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
        ctx.stroke();
      }

      const hist = pedalHistoryRef.current || [];
      if (hist.length < 2) return;

      const maxPts = 220;
      const topScale = Math.max(220, maxSpeedRef || 300);

      const drawCurve = (getter, stroke, fill = null, lineWidth = 2.0) => {
        ctx.beginPath();
        for (let i = 0; i < hist.length; i++) {
          const x = ((i + (maxPts - hist.length)) / (maxPts - 1)) * w;
          const pct = Math.max(0, Math.min(100, getter(hist[i])));
          const y = h - (pct / 100) * (h - 8 * dpr) - 4 * dpr;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.strokeStyle = stroke;
        ctx.lineWidth = lineWidth * dpr;
        ctx.stroke();

        if (fill) {
          const firstX = ((maxPts - hist.length) / (maxPts - 1)) * w;
          ctx.lineTo(w, h);
          ctx.lineTo(firstX, h);
          ctx.closePath();
          ctx.fillStyle = fill;
          ctx.fill();
        }
      };

      drawCurve((d) => d.b || 0, '#ff1744', 'rgba(255, 23, 68, 0.12)', 1.9);
      drawCurve((d) => d.t || 0, '#00e676', 'rgba(0, 230, 118, 0.12)', 1.9);
      drawCurve((d) => ((d.s || 0) / topScale) * 100, '#00e5ff', null, 2.2);
    };

    rafId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafId);
  }, [pedalHistoryRef, maxSpeedRef]);

  return (
    <div className={`trace-box motec-box ${tall ? 'trace-tall' : ''}`}>
      <div className="box-header">
        <span>GRÁFICO AO VIVO (VEL · ACEL · FREIO)</span>
        <div className="trace-legend">
          <span className="t-spd">● VEL</span>
          <span className="t-thr">● ACEL</span>
          <span className="t-brk">● FREIO</span>
        </div>
      </div>
      <canvas ref={canvasRef} className="trace-canvas" />
    </div>
  );
}

export function AnimatedDialCluster({
  rpm,
  minAlertRpm,
  maxAlertRpm,
  revLimiterBlink,
  speedKmh,
  gear,
  suggestedGear,
  steeringDeg,
  throttle,
  brake,
  pedalHistoryRef,
}) {
  const ceil = Math.max(6000, maxAlertRpm || 9000);
  const rpmRatio = Math.max(0, Math.min(1, rpm / ceil));
  const startDeg = -126;
  const endDeg = 126;
  const totalSweep = endDeg - startDeg;
  const needleAngle = startDeg + rpmRatio * totalSweep;

  const isRedline = revLimiterBlink || rpm >= (minAlertRpm || ceil * 0.86);
  const isShiftFlash = revLimiterBlink || rpm >= ceil * 0.985;

  const maxTicks = Math.ceil(ceil / 1000);
  const ticks = [];
  for (let k = 0; k <= maxTicks; k++) {
    const ratio = Math.min(1, (k * 1000) / ceil);
    const deg = startDeg + ratio * totalSweep;
    const pOuter = polarToCartesian(110, 110, 94, deg);
    const pInner = polarToCartesian(110, 110, 82, deg);
    const pLabel = polarToCartesian(110, 110, 69, deg);
    const isHigh = k * 1000 >= (minAlertRpm || ceil * 0.85);
    ticks.push({ k, pOuter, pInner, pLabel, isHigh });
  }

  const bgArc = describeArc(110, 110, 90, startDeg, endDeg);
  const redZoneStart = startDeg + Math.min(0.95, (minAlertRpm || ceil * 0.85) / ceil) * totalSweep;
  const redZoneArc = describeArc(110, 110, 90, redZoneStart, endDeg);
  const activeArc =
    rpmRatio > 0.01 ? describeArc(110, 110, 90, startDeg, startDeg + rpmRatio * totalSweep) : '';

  const clampedSteer = Math.max(-540, Math.min(540, steeringDeg || 0));

  return (
    <div className="dial-cluster-stack">
      <div className={`motec-box tach-dial-box ${isShiftFlash ? 'dial-shift-alert' : ''}`}>
        <div className="tach-svg-wrap">
          <svg viewBox="0 0 220 205" className="tach-svg">
            <defs>
              <linearGradient id="rpmArcGrad" x1="0%" y1="100%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="#00e676" />
                <stop offset="60%" stopColor="#00e5ff" />
                <stop offset="85%" stopColor="#ffb300" />
                <stop offset="100%" stopColor="#ff1744" />
              </linearGradient>
              <filter id="neonGlow" x="-20%" y="-20%" width="140%" height="140%">
                <feGaussianBlur stdDeviation="3.2" result="blur" />
                <feMerge>
                  <feMergeNode in="blur" />
                  <feMergeNode in="SourceGraphic" />
                </feMerge>
              </filter>
            </defs>

            <path d={bgArc} fill="none" stroke="#172133" strokeWidth="12" strokeLinecap="round" />
            <path
              d={redZoneArc}
              fill="none"
              stroke="rgba(255, 23, 68, 0.28)"
              strokeWidth="12"
              strokeLinecap="round"
            />
            {activeArc && (
              <path
                d={activeArc}
                fill="none"
                stroke="url(#rpmArcGrad)"
                strokeWidth="12"
                strokeLinecap="round"
                filter="url(#neonGlow)"
              />
            )}

            {ticks.map((tk) => (
              <g key={tk.k}>
                <line
                  x1={tk.pInner.x}
                  y1={tk.pInner.y}
                  x2={tk.pOuter.x}
                  y2={tk.pOuter.y}
                  stroke={tk.isHigh ? '#ff5252' : '#64748b'}
                  strokeWidth="2.2"
                />
                <text
                  x={tk.pLabel.x}
                  y={tk.pLabel.y + 3.5}
                  textAnchor="middle"
                  fill={tk.isHigh ? '#ff8a80' : '#94a3b8'}
                  fontSize="10"
                  fontFamily="JetBrains Mono, monospace"
                  fontWeight="700"
                >
                  {tk.k}
                </text>
              </g>
            ))}

            <g
              style={{
                transform: `rotate(${needleAngle}deg)`,
                transformOrigin: '110px 110px',
                transition: 'transform 0.045s linear',
              }}
            >
              <line
                x1="110"
                y1="114"
                x2="110"
                y2="24"
                stroke={isRedline ? '#ff1744' : '#00e5ff'}
                strokeWidth="3.2"
                strokeLinecap="round"
                filter="url(#neonGlow)"
              />
              <circle cx="110" cy="110" r="6" fill="#0f172a" stroke="#00e5ff" strokeWidth="2" />
            </g>
          </svg>

          <div className="tach-center-readout">
            <div className="tach-gear-row">
              <span className={`tach-gear ${isShiftFlash ? 'flash' : ''}`}>{gear}</span>
              {suggestedGear !== null && (
                <span className="tach-sug" title="Marcha sugerida GT7">
                  {suggestedGear}
                </span>
              )}
            </div>
            <div className="tach-speed">
              <strong>{speedKmh}</strong>
              <small>KM/H</small>
            </div>
            <div className="tach-rpm-sub">{rpm.toLocaleString('en-US')} RPM</div>
          </div>
        </div>
      </div>

      <div className="motec-box steering-pedals-box">
        <div className="steer-widget">
          <svg
            viewBox="0 0 100 100"
            className="steer-wheel-svg"
            style={{ transform: `rotate(${clampedSteer}deg)` }}
          >
            <path
              d="M 18 34 C 8 44, 8 62, 20 72 L 34 68 L 36 42 Z"
              fill="#1e293b"
              stroke="#475569"
              strokeWidth="2.5"
            />
            <path
              d="M 82 34 C 92 44, 92 62, 80 72 L 66 68 L 64 42 Z"
              fill="#1e293b"
              stroke="#475569"
              strokeWidth="2.5"
            />
            <rect x="26" y="34" width="48" height="28" rx="6" fill="#0f172a" stroke="#00e5ff" strokeWidth="2" />
            <rect x="47" y="14" width="6" height="10" rx="2" fill="#ff1744" />
            <path d="M 22 34 Q 50 14 78 34" fill="none" stroke="#334155" strokeWidth="5" strokeLinecap="round" />
            <circle cx="37" cy="46" r="3" fill="#00e676" />
            <circle cx="63" cy="46" r="3" fill="#ffb300" />
            <circle cx="37" cy="55" r="2.5" fill="#ff1744" />
            <circle cx="63" cy="55" r="2.5" fill="#00e5ff" />
          </svg>
          <div className="steer-angle-tag">
            <span>VOLANTE</span>
            <strong>
              {clampedSteer > 0 ? '+' : ''}
              {Math.round(clampedSteer)}°
            </strong>
          </div>
        </div>

        <div className="dual-bars-horiz">
          <div className="hbar-group">
            <div className="hbar-head">
              <span>ACELERADOR</span>
              <strong>{Math.round(throttle)}%</strong>
            </div>
            <div className="hbar-track">
              <div className="hbar-fill thr" style={{ width: `${throttle}%` }} />
            </div>
          </div>

          <div className="hbar-group">
            <div className="hbar-head">
              <span>FREIO</span>
              <strong>{Math.round(brake)}%</strong>
            </div>
            <div className="hbar-track">
              <div className="hbar-fill brk" style={{ width: `${brake}%` }} />
            </div>
          </div>
        </div>
      </div>

      <PedalTraceCanvas pedalHistoryRef={pedalHistoryRef} />
    </div>
  );
}
