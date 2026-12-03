import React from 'react';

const LED_COUNT = 15;

function getLedColor(index, activeCount, isLimiterBlink) {
  if (isLimiterBlink) {
    return index % 2 === 0 ? '#00e5ff' : '#ff1744';
  }
  if (index >= activeCount) {
    return null;
  }
  if (index < 5) return '#00e676'; // Verde
  if (index < 10) return '#ffb300'; // Ambar
  if (index < 13) return '#ff1744'; // Vermelho
  return '#00e5ff'; // Azul/Ciano de troca (shift point)
}

export function ShiftLights({ rpm, minAlertRpm, maxAlertRpm, revLimiterBlink }) {
  const ceil = maxAlertRpm > 0 ? maxAlertRpm : 8500;
  const startRpm = Math.min(minAlertRpm * 0.72, ceil * 0.58);
  const span = Math.max(500, ceil - startRpm);
  const progress = Math.max(0, Math.min(1, (rpm - startRpm) / span));
  const activeCount = Math.round(progress * LED_COUNT);
  const barPct = Math.max(0, Math.min(100, (rpm / ceil) * 100));
  const isShiftFlash = revLimiterBlink || rpm >= ceil * 0.985;

  return (
    <div className={`shift-module ${isShiftFlash ? 'shift-flash' : ''}`}>
      <div className="shift-leds-row">
        {Array.from({ length: LED_COUNT }).map((_, idx) => {
          const color = getLedColor(idx, activeCount, isShiftFlash);
          return (
            <div
              key={idx}
              className={`shift-led ${color ? 'lit' : ''}`}
              style={
                color
                  ? {
                      backgroundColor: color,
                      boxShadow: `0 0 14px ${color}, 0 0 4px #ffffff`,
                      borderColor: color,
                    }
                  : undefined
              }
            />
          );
        })}
      </div>

      <div className="rpm-strip-track">
        <div
          className={`rpm-strip-fill ${isShiftFlash ? 'flash' : ''}`}
          style={{ width: `${barPct}%` }}
        />
        <div className="rpm-strip-ticks">
          <span>3</span>
          <span>4</span>
          <span>5</span>
          <span>6</span>
          <span>7</span>
          <span>8</span>
          <span>9+</span>
        </div>
      </div>
    </div>
  );
}
