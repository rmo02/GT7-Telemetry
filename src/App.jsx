import React, { useState, useCallback, useEffect } from 'react';
import { useTelemetry } from './hooks/useTelemetry.js';
import { TopBar } from './components/TopBar.jsx';
import { ShiftLights } from './components/ShiftLights.jsx';
import { TiresModule } from './components/TiresModule.jsx';
import { CenterCluster } from './components/CenterCluster.jsx';
import { TimingAndFuelModule } from './components/TimingAndFuelModule.jsx';
import { ThreeTrackMap } from './components/ThreeTrackMap.jsx';
import { AnimatedDialCluster } from './components/AnimatedDialCluster.jsx';
import { EngineeringView } from './components/EngineeringView.jsx';
import { WeatherRadarView } from './components/WeatherRadarView.jsx';

export default function App() {
  const {
    telemetry,
    telemetryRef,
    pedalHistoryRef,
    trackData,
    availableTracks,
    serverStatus,
    updateConfig,
  } = useTelemetry();
  const [viewMode, setViewMode] = useState('track3d'); // 'track3d' | 'motec2d' | 'engineering' | 'weather'
  const [cockpitMode, setCockpitMode] = useState(false);

  useEffect(() => {
    let wakeLock = null;
    async function requestWakeLock() {
      if ('wakeLock' in navigator) {
        try {
          wakeLock = await navigator.wakeLock.request('screen');
        } catch {
          // Ignora caso o navegador exija clique previo
        }
      }
    }
    requestWakeLock();

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') requestWakeLock();
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      if (wakeLock) wakeLock.release().catch(() => {});
    };
  }, []);

  const toggleCockpitMode = useCallback(async () => {
    const next = !cockpitMode;
    setCockpitMode(next);
    try {
      if (next && !document.fullscreenElement && document.documentElement.requestFullscreen) {
        await document.documentElement.requestFullscreen();
      } else if (!next && document.fullscreenElement && document.exitFullscreen) {
        await document.exitFullscreen();
      }
    } catch {
      // Fallback silencioso para iOS Safari
    }
  }, [cockpitMode]);

  return (
    <div className={`dash-shell ${cockpitMode ? 'is-cockpit' : ''}`}>
      <TopBar
        serverStatus={serverStatus}
        carInfo={telemetry.car}
        onUpdateConfig={updateConfig}
        viewMode={viewMode}
        onChangeViewMode={setViewMode}
        cockpitMode={cockpitMode}
        onToggleCockpitMode={toggleCockpitMode}
      />

      <main className="motec-frame">
        <ShiftLights
          rpm={telemetry.rpm}
          minAlertRpm={telemetry.minAlertRpm}
          maxAlertRpm={telemetry.maxAlertRpm}
          revLimiterBlink={telemetry.flags.revLimiterBlink}
        />

        {viewMode === 'track3d' && (
          <div className="track3d-grid">
            <ThreeTrackMap
              telemetryRef={telemetryRef}
              trackData={trackData}
              availableTracks={availableTracks}
              isLiveGt7={serverStatus.mode === 'gt7'}
              onSelectManualTrack={(id) => updateConfig({ manualTrackId: id })}
              compact={false}
            />

            <div className="track3d-side">
              <AnimatedDialCluster
                rpm={telemetry.rpm}
                minAlertRpm={telemetry.minAlertRpm}
                maxAlertRpm={telemetry.maxAlertRpm}
                revLimiterBlink={telemetry.flags.revLimiterBlink}
                speedKmh={telemetry.speedKmh}
                gear={telemetry.gear}
                suggestedGear={telemetry.suggestedGear}
                steeringDeg={telemetry.steeringDeg}
                throttle={telemetry.throttle}
                brake={telemetry.brake}
                pedalHistoryRef={pedalHistoryRef}
              />
            </div>

            <TimingAndFuelModule
              timing={telemetry.timing}
              fuel={telemetry.fuel}
              onResetSession={() => updateConfig({ resetSession: true })}
            />
          </div>
        )}

        {viewMode === 'motec2d' && (
          <div className="motec-grid">
            <TiresModule
              tires={telemetry.tires}
              engine={telemetry.engine}
              flags={telemetry.flags}
            />

            <CenterCluster
              gear={telemetry.gear}
              suggestedGear={telemetry.suggestedGear}
              speedKmh={telemetry.speedKmh}
              rpm={telemetry.rpm}
              maxAlertRpm={telemetry.maxAlertRpm}
              revLimiterBlink={telemetry.flags.revLimiterBlink}
              throttle={telemetry.throttle}
              brake={telemetry.brake}
              gForce={telemetry.gForce}
              isPaused={telemetry.flags.isPaused}
            />

            <TimingAndFuelModule
              timing={telemetry.timing}
              fuel={telemetry.fuel}
              onResetSession={() => updateConfig({ resetSession: true })}
            />
          </div>
        )}

        {viewMode === 'engineering' && (
          <EngineeringView telemetry={telemetry} trackData={trackData} />
        )}

        {viewMode === 'weather' && (
          <WeatherRadarView telemetry={telemetry} trackData={trackData} />
        )}
      </main>
    </div>
  );
}
