'use dom';

import React, { useState, useEffect, useRef, useMemo, useCallback, forwardRef } from 'react';
import { useDOMImperativeHandle } from 'expo/dom';
import '../index.css';

import { decryptGt7Packet } from '../core/salsa20.js';
import { parseGt7Packet, TelemetrySessionTracker } from '../core/gt7Parser.js';
import { listAvailableGt7Tracks } from '../core/gt7Tracks.js';
import { Gt3Simulator } from '../core/simulator.js';

import { TopBar } from '../components/TopBar.jsx';
import { ShiftLights } from '../components/ShiftLights.jsx';
import { TiresModule } from '../components/TiresModule.jsx';
import { CenterCluster } from '../components/CenterCluster.jsx';
import { TimingAndFuelModule } from '../components/TimingAndFuelModule.jsx';
import { ThreeTrackMap } from '../components/ThreeTrackMap.jsx';
import { AnimatedDialCluster } from '../components/AnimatedDialCluster.jsx';
import { EngineeringView } from '../components/EngineeringView.jsx';
import { WeatherRadarView } from '../components/WeatherRadarView.jsx';

const INITIAL_TELEMETRY = {
  source: 'simulator',
  packetType: '~',
  carCode: 3311,
  car: {
    id: 3311,
    name: "911 RSR (991) '17",
    maker: 'Porsche',
    archetype: 'gt3',
    color: '#00e5ff',
  },
  speedKmh: 0,
  speedExact: 0,
  calcMaxSpeed: 285,
  rpm: 0,
  minAlertRpm: 7500,
  maxAlertRpm: 9000,
  rpmPct: 0,
  gear: 'N',
  suggestedGear: null,
  throttle: 0,
  brake: 0,
  rawThrottle: 0,
  rawBrake: 0,
  clutch: 0,
  steeringDeg: 0,
  ffbTorque: 0,
  gearbox: {
    ratios: [3.12, 2.28, 1.78, 1.44, 1.21, 1.03],
    topSpeedKmh: 285,
    clutchPedal: 0,
    clutchEngagement: 100,
    gearboxRpm: 0,
  },
  fuel: {
    liters: 0,
    capacity: 100,
    pct: 0,
    perLap: null,
    lapsRemaining: null,
  },
  engine: {
    hasTurbo: false,
    turboBar: 0,
    oilPressure: 0,
    waterTemp: 85,
    oilTemp: 100,
  },
  tires: {
    fl: { temp: 75, susp: 60, rps: 0, status: 'ok', slipRatio: 0 },
    fr: { temp: 75, susp: 60, rps: 0, status: 'ok', slipRatio: 0 },
    rl: { temp: 75, susp: 60, rps: 0, status: 'ok', slipRatio: 0 },
    rr: { temp: 75, susp: 60, rps: 0, status: 'ok', slipRatio: 0 },
  },
  timing: {
    currentLap: 0,
    totalLaps: 0,
    currentLapMs: 0,
    bestLapMs: -1,
    lastLapMs: -1,
    deltaLastBestMs: null,
    liveDeltaMs: null,
    lapProgress: 0,
    sectors: {
      current: [null, null, null],
      last: [null, null, null],
      best: [null, null, null],
      optimalLapMs: null,
    },
    lapHistory: [],
    position: null,
    totalCars: null,
  },
  coach: {
    fullThrottlePct: 0,
    trailBrakePct: 0,
    coastingPct: 0,
    balance: 0,
    gripPct: 98,
    lastBraking: null,
  },
  surface: {
    slopeDeg: 0,
    bankingDeg: 0,
  },
  environment: {
    trackClock: '12:00:00',
    timeMultiplier: 1,
  },
  gForce: { lon: 0, lat: 0, vert: 0 },
  attitude: { pitch: 0, yaw: 0, roll: 0, north: 0 },
  coords: { x: 0, y: 0, z: 0 },
  flags: {
    inRace: false,
    isPaused: false,
    isLoading: false,
    inGear: true,
    revLimiterBlink: false,
    handbrake: false,
    lights: false,
    highBeam: false,
    lowBeam: false,
    asmActive: false,
    tcsActive: false,
  },
};

const TelemetryDomView = forwardRef(function TelemetryDomView(
  {
    initialMode = 'simulator',
    initialPsIp = '',
    initialBridgeHost = '',
    nativeUdpAvailable = false,
    onSaveConfig,
    onNativeCommand,
  },
  ref
) {
  const simulatorRef = useRef(null);
  if (!simulatorRef.current) {
    simulatorRef.current = new Gt3Simulator();
  }

  const trackerRef = useRef(null);
  if (!trackerRef.current) {
    trackerRef.current = new TelemetrySessionTracker();
  }

  const availableTracks = useMemo(() => listAvailableGt7Tracks(), []);

  const [viewMode, setViewMode] = useState('track3d');
  const [cockpitMode, setCockpitMode] = useState(false);
  const [telemetry, setTelemetry] = useState(INITIAL_TELEMETRY);
  const [trackData, setTrackData] = useState(() => simulatorRef.current.getTrackSnapshot());

  const [config, setConfig] = useState({
    mode: initialMode || 'simulator',
    psIp: initialPsIp || '',
    bridgeHost: initialBridgeHost || '',
  });

  const [liveMeta, setLiveMeta] = useState({
    wsConnected: false,
    gt7Live: false,
    packetType: '~',
    packetRateHz: 0,
    udpError: null,
  });

  const telemetryRef = useRef(INITIAL_TELEMETRY);
  const pedalHistoryRef = useRef({
    throttle: new Array(120).fill(0),
    brake: new Array(120).fill(0),
  });

  const rafPendingRef = useRef(false);
  const packetsCounterRef = useRef(0);
  const lastPacketAtRef = useRef(0);
  const lastPacketTypeRef = useRef('~');
  const modeRef = useRef(config.mode);
  modeRef.current = config.mode;

  const commitFrame = useCallback((frame) => {
    telemetryRef.current = frame;
    const hist = pedalHistoryRef.current;
    hist.throttle.push(frame.throttle || 0);
    if (hist.throttle.length > 120) hist.throttle.shift();
    hist.brake.push(frame.brake || 0);
    if (hist.brake.length > 120) hist.brake.shift();

    if (!rafPendingRef.current) {
      rafPendingRef.current = true;
      requestAnimationFrame(() => {
        rafPendingRef.current = false;
        setTelemetry(telemetryRef.current);
      });
    }
  }, []);

  // Carrega fontes esportivas de forma assincrona sem bloquear redes Wi-Fi sem internet
  useEffect(() => {
    try {
      if (!document.getElementById('gt7-racing-fonts')) {
        const link = document.createElement('link');
        link.id = 'gt7-racing-fonts';
        link.rel = 'stylesheet';
        link.href =
          'https://fonts.googleapis.com/css2?family=Chakra+Petch:ital,wght@0,500;0,600;0,700;1,700&family=JetBrains+Mono:wght@500;700;800&display=swap';
        document.head.appendChild(link);
      }
    } catch {
      // Usa system-ui / monospace caso offline
    }
  }, []);

  // Sincroniza configuracao persistida quando carregada do AsyncStorage nativo
  useEffect(() => {
    setConfig((prev) => ({
      mode: initialMode || prev.mode,
      psIp: initialPsIp || prev.psIp,
      bridgeHost: initialBridgeHost || prev.bridgeHost,
    }));
  }, [initialMode, initialPsIp, initialBridgeHost]);

  // Canal imperativo de alta frequencia (60 Hz) vindo do modulo Kotlin Gt7UdpModule
  useDOMImperativeHandle(
    ref,
    () => ({
      onRawUdpPacket(b64, timestampMs) {
        if (modeRef.current !== 'gt7') return;
        const decrypted = decryptGt7Packet(b64);
        if (!decrypted) return;

        const parsed = parseGt7Packet(
          decrypted,
          trackerRef.current,
          typeof timestampMs === 'number' && timestampMs > 0 ? timestampMs : Date.now()
        );
        if (!parsed) return;

        packetsCounterRef.current += 1;
        lastPacketAtRef.current = Date.now();
        lastPacketTypeRef.current = parsed.packetType || '~';

        commitFrame(parsed);

        if (trackerRef.current.consumeTrackBroadcastFlag()) {
          setTrackData(trackerRef.current.getActiveTrackSnapshot());
        }
      },
      onUdpStatus(state, detail) {
        if (state === 'error' || state === 'invalid_ip') {
          setLiveMeta((prev) => ({ ...prev, udpError: detail || 'Falha no socket UDP' }));
        } else if (state === 'listening') {
          setLiveMeta((prev) => ({ ...prev, udpError: null }));
        }
      },
    }),
    [commitFrame]
  );

  // Motor local de 60 Hz no modo DEMO + controle de ciclo UDP no modo PS5/PS4 LIVE
  useEffect(() => {
    if (config.mode === 'simulator') {
      onNativeCommand?.({ action: 'stop' });
      setTrackData(simulatorRef.current.getTrackSnapshot());
      setLiveMeta((prev) => ({
        ...prev,
        gt7Live: false,
        packetRateHz: 60,
        udpError: null,
      }));

      let lastStepMs = Date.now();
      const timer = setInterval(() => {
        const now = Date.now();
        const dtSec = Math.max(0.004, Math.min(0.05, (now - lastStepMs) / 1000));
        lastStepMs = now;
        const frame = simulatorRef.current.step(dtSec);
        commitFrame(frame);
      }, 16);

      return () => clearInterval(timer);
    }

    // Modo PS5 / PS4 LIVE
    setTrackData(trackerRef.current.getActiveTrackSnapshot());

    if (nativeUdpAvailable) {
      onNativeCommand?.({ action: 'start', psIp: config.psIp });
    }

    const hzTimer = setInterval(() => {
      const hz = packetsCounterRef.current;
      packetsCounterRef.current = 0;
      const alive = Date.now() - lastPacketAtRef.current < 2500;
      setLiveMeta((prev) => ({
        ...prev,
        gt7Live: alive,
        packetRateHz: alive ? hz : 0,
        packetType: lastPacketTypeRef.current,
      }));
    }, 1000);

    return () => {
      clearInterval(hzTimer);
    };
  }, [config.mode, config.psIp, nativeUdpAvailable, commitFrame, onNativeCommand]);

  // Fallback opcional via WebSocket para testes no Expo Go / Web quando sem modulo nativo
  useEffect(() => {
    if (nativeUdpAvailable || config.mode !== 'gt7' || !config.bridgeHost) {
      return undefined;
    }

    let ws = null;
    let reconnectTimer = null;
    let disposed = false;

    const cleanHost = config.bridgeHost
      .replace(/^https?:\/\//i, '')
      .replace(/^wss?:\/\//i, '')
      .replace(/\/.*$/, '');
    const wsUrl = `ws://${cleanHost.includes(':') ? cleanHost : `${cleanHost}:3001`}/ws`;

    function connectWs() {
      if (disposed) return;
      try {
        ws = new WebSocket(wsUrl);
      } catch {
        return;
      }

      ws.onopen = () => {
        setLiveMeta((prev) => ({ ...prev, wsConnected: true, udpError: null }));
        ws.send(JSON.stringify({ type: 'config', mode: 'gt7', psIp: config.psIp }));
      };

      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(ev.data);
          if (msg.type === 'telemetry' && msg.data) {
            packetsCounterRef.current += 1;
            lastPacketAtRef.current = Date.now();
            lastPacketTypeRef.current = msg.data.packetType || '~';
            commitFrame(msg.data);
          } else if (msg.type === 'track' && msg.track) {
            setTrackData(msg.track);
          }
        } catch {
          // Ignora frame malformado
        }
      };

      ws.onclose = () => {
        setLiveMeta((prev) => ({ ...prev, wsConnected: false }));
        if (!disposed) {
          reconnectTimer = setTimeout(connectWs, 2000);
        }
      };
    }

    connectWs();

    return () => {
      disposed = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (ws) ws.close();
    };
  }, [nativeUdpAvailable, config.mode, config.bridgeHost, config.psIp, commitFrame]);

  const updateConfig = useCallback(
    (patch) => {
      if (patch.manualTrackId !== undefined) {
        trackerRef.current.setManualTrack(patch.manualTrackId);
        setTrackData(trackerRef.current.getActiveTrackSnapshot());
      }

      if (patch.resetSession) {
        if (config.mode === 'simulator') {
          simulatorRef.current.reset();
          setTrackData(simulatorRef.current.getTrackSnapshot());
        } else {
          trackerRef.current.reset();
          setTrackData(trackerRef.current.getActiveTrackSnapshot());
        }
      }

      if (
        patch.mode !== undefined ||
        patch.psIp !== undefined ||
        patch.bridgeHost !== undefined
      ) {
        setConfig((prev) => {
          const next = {
            mode: patch.mode !== undefined ? patch.mode : prev.mode,
            psIp: patch.psIp !== undefined ? patch.psIp : prev.psIp,
            bridgeHost: patch.bridgeHost !== undefined ? patch.bridgeHost : prev.bridgeHost,
          };
          onSaveConfig?.(next);
          if (nativeUdpAvailable && next.mode === 'gt7' && patch.psIp !== undefined) {
            onNativeCommand?.({ action: 'setPsIp', psIp: next.psIp });
          }
          return next;
        });
      }
    },
    [config.mode, nativeUdpAvailable, onSaveConfig, onNativeCommand]
  );

  const serverStatus = {
    mode: config.mode,
    psIp: config.psIp,
    bridgeHost: config.bridgeHost,
    wsConnected: nativeUdpAvailable || liveMeta.wsConnected,
    gt7Live: liveMeta.gt7Live,
    packetType: liveMeta.packetType,
    packetRateHz: liveMeta.packetRateHz,
    udpError: liveMeta.udpError,
  };

  return (
    <div className={`dash-shell ${cockpitMode ? 'is-cockpit' : ''}`}>
      <TopBar
        serverStatus={serverStatus}
        carInfo={telemetry.car}
        nativeUdpAvailable={nativeUdpAvailable}
        onUpdateConfig={updateConfig}
        viewMode={viewMode}
        onChangeViewMode={setViewMode}
        cockpitMode={cockpitMode}
        onToggleCockpitMode={() => setCockpitMode((v) => !v)}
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
              isLiveGt7={config.mode === 'gt7'}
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
});

export default TelemetryDomView;
