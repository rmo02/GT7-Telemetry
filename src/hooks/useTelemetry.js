import { useEffect, useRef, useState, useCallback } from 'react';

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

export function useTelemetry() {
  const [telemetry, setTelemetry] = useState(INITIAL_TELEMETRY);
  const [trackData, setTrackData] = useState({
    version: 0,
    trackId: null,
    trackName: 'Carregando Pista...',
    lengthM: null,
    confidence: 'mapping',
    isClosed: false,
    basePath: null,
    points: [],
  });
  const [availableTracks, setAvailableTracks] = useState([]);
  const [serverStatus, setServerStatus] = useState({
    wsConnected: false,
    mode: 'simulator',
    psIp: '',
    simCar: 'gt3',
    gt7Live: false,
    packetType: '~',
    udpBound: false,
    udpError: null,
    packetRateHz: 0,
    lanIp: window.location.hostname,
    uiPort: window.location.port || '5173',
  });

  const telemetryRef = useRef(INITIAL_TELEMETRY);
  const pedalHistoryRef = useRef([]);
  const wsRef = useRef(null);
  const latestFrameRef = useRef(null);
  const rafIdRef = useRef(null);

  useEffect(() => {
    fetch('/api/tracks')
      .then((r) => (r.ok ? r.json() : []))
      .then((list) => {
        if (Array.isArray(list)) setAvailableTracks(list);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    let unmounted = false;
    let reconnectTimer = null;

    function flushFrame() {
      rafIdRef.current = null;
      if (latestFrameRef.current && !unmounted) {
        setTelemetry(latestFrameRef.current);
      }
    }

    function connect() {
      if (unmounted) return;
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const wsUrl = `${protocol}//${window.location.host}/ws`;
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onopen = () => {
        if (!unmounted) {
          setServerStatus((prev) => ({ ...prev, wsConnected: true }));
        }
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data);
          if (msg.type === 'telemetry' && msg.data) {
            telemetryRef.current = msg.data;
            latestFrameRef.current = msg.data;

            const hist = pedalHistoryRef.current;
            hist.push({
              t: msg.data.throttle,
              b: msg.data.brake,
              s: msg.data.speedKmh,
            });
            if (hist.length > 220) hist.shift();

            if (rafIdRef.current === null) {
              rafIdRef.current = requestAnimationFrame(flushFrame);
            }
          } else if (msg.type === 'track' && msg.track) {
            setTrackData(msg.track);
          } else if (msg.type === 'status' && msg.status) {
            setServerStatus((prev) => ({
              ...prev,
              ...msg.status,
              wsConnected: true,
            }));
          }
        } catch {
          // Ignora pacotes malformados
        }
      };

      ws.onclose = () => {
        if (!unmounted) {
          setServerStatus((prev) => ({ ...prev, wsConnected: false }));
          reconnectTimer = setTimeout(connect, 1500);
        }
      };

      ws.onerror = () => {
        ws.close();
      };
    }

    connect();

    return () => {
      unmounted = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (rafIdRef.current !== null) cancelAnimationFrame(rafIdRef.current);
      if (wsRef.current) wsRef.current.close();
    };
  }, []);

  const updateConfig = useCallback((configPatch) => {
    const payload = { type: 'config', ...configPatch };
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(payload));
    } else {
      fetch('/api/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(configPatch),
      }).catch(() => {});
    }
  }, []);

  return {
    telemetry,
    telemetryRef,
    pedalHistoryRef,
    trackData,
    availableTracks,
    serverStatus,
    updateConfig,
  };
}
