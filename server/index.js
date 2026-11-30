import http from 'node:http';
import dgram from 'node:dgram';
import fs from 'node:fs';
import path from 'node:path';
import { networkInterfaces } from 'node:os';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';

import { decryptGt7Packet } from './salsa20.js';
import { parseGt7Packet, TelemetrySessionTracker } from './gt7Parser.js';
import { Gt3Simulator } from './simulator.js';
import { syncGt7CarDatabase } from './gt7Cars.js';
import { listAvailableGt7Tracks } from './gt7Tracks.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const DIST_DIR = path.join(ROOT_DIR, 'dist');
const CONFIG_PATH = path.join(ROOT_DIR, 'gt7.config.json');

const HTTP_PORT = Number(process.env.PORT || 3001);
const GT7_SEND_PORT = 33739;
const GT7_RECV_PORT = Number(process.env.GT7_RECV_PORT || 33740);
const IS_PROD = process.argv.includes('--prod');

// Sincroniza base de 500+ carros do GT7 em segundo plano (com fallback offline imediato)
syncGt7CarDatabase();

function getLanIp() {
  const nets = networkInterfaces();
  for (const name of Object.keys(nets)) {
    for (const net of nets[name] || []) {
      if (net.family === 'IPv4' && !net.internal) {
        return net.address;
      }
    }
  }
  return '127.0.0.1';
}

function loadSavedConfig() {
  try {
    if (fs.existsSync(CONFIG_PATH)) {
      const parsed = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf-8'));
      return {
        psIp: typeof parsed.psIp === 'string' ? parsed.psIp.trim() : '',
        mode: parsed.mode === 'gt7' ? 'gt7' : 'simulator',
        simCar: parsed.simCar || 'gt3',
      };
    }
  } catch {
    // Ignora erro de leitura
  }
  return { psIp: '', mode: 'simulator', simCar: 'gt3' };
}

function saveConfig(cfg) {
  try {
    fs.writeFileSync(CONFIG_PATH, JSON.stringify(cfg, null, 2), 'utf-8');
  } catch {
    // Ignora erro de escrita
  }
}

const saved = loadSavedConfig();
const state = {
  mode: saved.mode,
  psIp: saved.psIp,
  simCar: saved.simCar,
  udpBound: false,
  udpError: null,
  lastGt7PacketAt: 0,
  activePacketType: '~',
  heartbeatToggle: 0,
  packetsReceived: 0,
  packetsThisSec: 0,
  packetRateHz: 0,
  lanIp: getLanIp(),
};

const tracker = new TelemetrySessionTracker();
const simulator = new Gt3Simulator();
simulator.setCarPreset(state.simCar);

function getActiveTrack() {
  return state.mode === 'simulator'
    ? simulator.getTrackSnapshot()
    : tracker.getActiveTrackSnapshot();
}

function getPublicStatus() {
  const now = Date.now();
  const gt7Live = state.lastGt7PacketAt > 0 && now - state.lastGt7PacketAt < 2500;
  return {
    mode: state.mode,
    psIp: state.psIp,
    simCar: state.simCar,
    udpBound: state.udpBound,
    udpError: state.udpError,
    gt7Live,
    packetType: gt7Live ? state.activePacketType : '~',
    lastGt7PacketAt: state.lastGt7PacketAt,
    packetsReceived: state.packetsReceived,
    packetRateHz: state.mode === 'simulator' ? 60 : state.packetRateHz,
    lanIp: state.lanIp,
    uiPort: IS_PROD ? HTTP_PORT : 5173,
  };
}

// ==================== SERVIDOR HTTP + ARQUIVOS ESTATICOS ====================

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

const server = http.createServer((req, res) => {
  const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);

  if (url.pathname === '/api/status' && req.method === 'GET') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(getPublicStatus()));
    return;
  }

  if (url.pathname === '/api/tracks' && req.method === 'GET') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(listAvailableGt7Tracks()));
    return;
  }

  if (url.pathname === '/api/config' && req.method === 'POST') {
    let body = '';
    req.on('data', (chunk) => {
      body += chunk;
    });
    req.on('end', () => {
      try {
        const payload = JSON.parse(body || '{}');
        applyConfigUpdate(payload);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(getPublicStatus()));
      } catch {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'JSON invalido' }));
      }
    });
    return;
  }

  if (IS_PROD && fs.existsSync(DIST_DIR)) {
    let filePath = path.join(DIST_DIR, url.pathname === '/' ? 'index.html' : url.pathname);
    if (!filePath.startsWith(DIST_DIR)) {
      res.writeHead(403);
      res.end('Forbidden');
      return;
    }
    if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
      filePath = path.join(DIST_DIR, 'index.html');
    }
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
    fs.createReadStream(filePath).pipe(res);
    return;
  }

  res.writeHead(200, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ service: 'GT7 3D Telemetry Server', status: getPublicStatus() }));
});

// ==================== WEBSOCKET SERVER ====================

const wss = new WebSocketServer({ server, path: '/ws' });

function broadcastJson(obj) {
  if (wss.clients.size === 0) return;
  const raw = JSON.stringify(obj);
  for (const client of wss.clients) {
    if (client.readyState === 1) {
      client.send(raw);
    }
  }
}

function applyConfigUpdate(payload) {
  let shouldPushTrack = false;

  if (typeof payload.psIp === 'string') {
    state.psIp = payload.psIp.trim();
  }
  if (payload.mode === 'gt7' || payload.mode === 'simulator') {
    if (state.mode !== payload.mode) shouldPushTrack = true;
    state.mode = payload.mode;
  }
  if (typeof payload.simCar === 'string') {
    state.simCar = payload.simCar;
    simulator.setCarPreset(payload.simCar);
    shouldPushTrack = true;
  }
  if (typeof payload.manualTrackId === 'string') {
    tracker.setManualTrack(payload.manualTrackId);
    shouldPushTrack = true;
  }
  if (payload.resetSession) {
    tracker.reset();
    simulator.reset();
    shouldPushTrack = true;
  }

  saveConfig({ psIp: state.psIp, mode: state.mode, simCar: state.simCar });

  if (state.psIp) {
    sendGt7Heartbeat();
  }
  broadcastJson({ type: 'status', status: getPublicStatus() });
  if (shouldPushTrack) {
    broadcastJson({ type: 'track', track: getActiveTrack() });
  }
}

wss.on('connection', (ws) => {
  ws.send(JSON.stringify({ type: 'status', status: getPublicStatus() }));
  ws.send(JSON.stringify({ type: 'track', track: getActiveTrack() }));

  ws.on('message', (msg) => {
    try {
      const parsed = JSON.parse(msg.toString());
      if (parsed.type === 'config') {
        applyConfigUpdate(parsed);
      }
    } catch {
      // Ignora mensagens malformadas
    }
  });
});

// ==================== CLIENTE/SERVIDOR UDP GRAN TURISMO 7 ====================

const udpSocket = dgram.createSocket({ type: 'udp4', reuseAddr: true });

// Negociacao inteligente de Heartbeat:
// Envia "~" (344B: volante + G-force + pedais brutos) por padrao.
// Caso ainda nao tenha conectado, alterna com "B" e "A" para compatibilidade com qualquer versao do jogo.
function sendGt7Heartbeat() {
  if (!state.udpBound || !state.psIp) return;
  const gt7Live = state.lastGt7PacketAt > 0 && Date.now() - state.lastGt7PacketAt < 2500;

  let hbChar = '~';
  if (gt7Live) {
    hbChar = state.activePacketType || '~';
  } else {
    const cycle = ['~', 'B', 'A'];
    hbChar = cycle[state.heartbeatToggle % cycle.length];
    state.heartbeatToggle++;
  }

  udpSocket.send(Buffer.from(hbChar, 'ascii'), GT7_SEND_PORT, state.psIp, (err) => {
    if (err) {
      state.udpError = `Falha ao enviar heartbeat para ${state.psIp}: ${err.message}`;
    } else if (state.udpError && state.udpError.startsWith('Falha ao enviar')) {
      state.udpError = null;
    }
  });
}

udpSocket.on('error', (err) => {
  state.udpBound = false;
  if (err.code === 'EADDRINUSE') {
    state.udpError = `Porta UDP ${GT7_RECV_PORT} em uso (feche o SimHub ou outro app de telemetria).`;
  } else {
    state.udpError = `Erro UDP: ${err.message}`;
  }
  console.warn(`[GT7 UDP] ${state.udpError}`);
});

udpSocket.on('listening', () => {
  state.udpBound = true;
  state.udpError = null;
  const addr = udpSocket.address();
  console.log(`[GT7 UDP] Escutando pacotes do PS4/PS5 em ${addr.address}:${addr.port}`);
  if (state.psIp) {
    sendGt7Heartbeat();
  }
});

udpSocket.on('message', (msg, rinfo) => {
  const decrypted = decryptGt7Packet(msg);
  if (!decrypted) return;

  const now = Date.now();
  state.lastGt7PacketAt = now;
  state.activePacketType = decrypted.length >= 344 ? '~' : decrypted.length >= 316 ? 'B' : 'A';
  state.packetsReceived++;
  state.packetsThisSec++;

  if (!state.psIp && rinfo?.address) {
    state.psIp = rinfo.address;
    saveConfig({ psIp: state.psIp, mode: state.mode, simCar: state.simCar });
  }

  if (state.packetsReceived % 100 === 0) {
    sendGt7Heartbeat();
  }

  const telemetry = parseGt7Packet(decrypted, tracker, now);
  const trackUpdated = tracker.consumeTrackBroadcastFlag();

  if (state.mode === 'gt7') {
    if (telemetry) {
      broadcastJson({ type: 'telemetry', data: telemetry });
    }
    if (trackUpdated) {
      broadcastJson({ type: 'track', track: tracker.getActiveTrackSnapshot() });
    }
  }
});

udpSocket.bind(GT7_RECV_PORT);

setInterval(() => {
  if (state.psIp) {
    sendGt7Heartbeat();
  }
}, 4000);

setInterval(() => {
  state.packetRateHz = state.packetsThisSec;
  state.packetsThisSec = 0;
  state.lanIp = getLanIp();
  broadcastJson({ type: 'status', status: getPublicStatus() });
}, 1000);

setInterval(() => {
  if (state.mode === 'simulator' && wss.clients.size > 0) {
    const simData = simulator.step(1 / 60);
    broadcastJson({ type: 'telemetry', data: simData });
  }
}, 1000 / 60);

server.listen(HTTP_PORT, '0.0.0.0', () => {
  console.log(`[Servidor] WebSocket e API prontos em http://0.0.0.0:${HTTP_PORT}`);
  if (IS_PROD) {
    console.log(`[Producao] Abra no PC:      http://localhost:${HTTP_PORT}`);
    console.log(`[Producao] Abra no Celular: http://${state.lanIp}:${HTTP_PORT}`);
  }
});
