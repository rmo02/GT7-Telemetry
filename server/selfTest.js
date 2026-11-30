// Auto-teste ponta a ponta: Salsa20 (Pacote "~" 344B) + Identificacao de Carro + Volante + Pista 3D + WebSocket
import assert from 'node:assert/strict';
import dgram from 'node:dgram';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import WebSocket from 'ws';

import { GT7_MAGIC, encryptGt7PacketForTest, decryptGt7Packet } from './salsa20.js';
import { parseGt7Packet, TelemetrySessionTracker } from './gt7Parser.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const configPath = path.join(rootDir, 'gt7.config.json');

// 1. Teste Unitario: Pacote Estendido "~" (344 bytes, mascara 0x55FABB4F)
const plain = Buffer.alloc(344, 0);
plain.writeUInt32LE(GT7_MAGIC, 0x00);
plain.writeFloatLE(145.5, 0x04); // posX
plain.writeFloatLE(28.4, 0x08);  // posY (elevacao Raidillon!)
plain.writeFloatLE(15.2, 0x0c);  // posZ
plain.writeFloatLE(-0.03, 0x1c); // pitch
plain.writeFloatLE(0.52, 0x20);  // yaw
plain.writeFloatLE(0.04, 0x24);  // roll
plain.writeFloatLE(8350.0, 0x3c); // RPM
plain.writeFloatLE(48.6, 0x44); // Fuel L
plain.writeFloatLE(100.0, 0x48); // Fuel Cap
plain.writeFloatLE(70.0, 0x4c); // 252 km/h
plain.writeFloatLE(84.5, 0x60); // Tire FL
plain.writeFloatLE(85.2, 0x64); // Tire FR
plain.writeFloatLE(87.0, 0x68); // Tire RL
plain.writeFloatLE(86.8, 0x6c); // Tire RR
plain.writeInt16LE(2, 0x74); // Current Lap
plain.writeInt16LE(10, 0x76); // Total Laps
plain.writeUInt16LE(7600, 0x88);
plain.writeUInt16LE(8800, 0x8a);
plain.writeUInt16LE((1 << 0) | (1 << 3), 0x8e);
plain.writeUInt8((3 << 4) | 5, 0x90);
plain.writeUInt8(230, 0x91);
plain.writeUInt8(0, 0x92);
plain.writeInt32LE(3311, 0x124); // Porsche 911 RSR (991) '17
plain.writeFloatLE(Math.PI / 4, 0x128); // +45 graus de volante!
plain.writeFloatLE(1.65, 0x130); // sway Lat G
plain.writeFloatLE(0.12, 0x134); // heave Vert G
plain.writeFloatLE(0.55, 0x138); // surge Lon G

const encrypted = encryptGt7PacketForTest(plain, 0x11223344, 0x55fabb4f);
const decrypted = decryptGt7Packet(encrypted);
assert.ok(decrypted, 'Deve descriptografar pacote estendido "~" de 344 bytes');

const parsed = parseGt7Packet(decrypted, new TelemetrySessionTracker(), 1000);
assert.equal(parsed.packetType, '~');
assert.equal(parsed.speedKmh, 252);
assert.equal(parsed.steeringDeg, 45);
assert.equal(parsed.car.maker, 'Porsche');
assert.equal(parsed.coords.y, 28.4);

console.log('[1/2] OK: Pacote 3D estendido "~" (344B), carro e volante validados:', {
  car: `${parsed.car.maker} ${parsed.car.name}`,
  steeringDeg: parsed.steeringDeg,
  coords: parsed.coords,
});

// 2. Teste de Integracao UDP + Track 3D + WebSocket
const testHttpPort = '3099';
const testUdpPort = 33749;
const hadConfig = fs.existsSync(configPath);
const prevConfig = hadConfig ? fs.readFileSync(configPath, 'utf-8') : null;

const srv = spawn(process.execPath, [path.join(__dirname, 'index.js')], {
  cwd: rootDir,
  env: { ...process.env, PORT: testHttpPort, GT7_RECV_PORT: String(testUdpPort) },
  stdio: ['ignore', 'pipe', 'pipe'],
});

try {
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Timeout iniciando servidor')), 5000);
    srv.stdout.on('data', (chunk) => {
      if (chunk.toString().includes('WebSocket e API prontos')) {
        clearTimeout(timer);
        resolve();
      }
    });
    srv.on('error', reject);
  });

  const ws = new WebSocket(`ws://127.0.0.1:${testHttpPort}/ws`);
  await new Promise((resolve, reject) => {
    ws.once('open', resolve);
    ws.once('error', reject);
  });

  ws.send(JSON.stringify({ type: 'config', mode: 'simulator', simCar: 'gt3' }));

  const initialTrack = await new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('Timeout aguardando circuito 3D inicial')), 3000);
    ws.on('message', function onTrack(raw) {
      const msg = JSON.parse(raw.toString());
      if (msg.type === 'track' && msg.track?.points?.length > 100) {
        clearTimeout(t);
        ws.off('message', onTrack);
        resolve(msg.track);
      }
    });
  });
  assert.equal(initialTrack.isClosed, true);

  ws.send(JSON.stringify({ type: 'config', mode: 'gt7', psIp: '127.0.0.1' }));
  const gt7TrackPromise = new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('Timeout aguardando deteccao automatica de pista GT7')), 3000);
    ws.on('message', function onTrk(raw) {
      const msg = JSON.parse(raw.toString());
      if (msg.type === 'track' && Array.isArray(msg.track?.basePath) && msg.track.points.length >= 1) {
        clearTimeout(t);
        ws.off('message', onTrk);
        resolve(msg.track);
      }
    });
  });

  await new Promise((r) => setTimeout(r, 120));
  const sender = dgram.createSocket('udp4');
  sender.send(encrypted, testUdpPort, '127.0.0.1', () => sender.close());

  const detectedTrack = await gt7TrackPromise;
  assert.ok(detectedTrack.basePath.length > 20, 'Deve retornar o tracado completo da pista imediatamente');

  ws.close();
  console.log('[2/2] OK: Stream 3D completo (Circuito 3D + Carro + Volante + UDP 344B) 100% funcional!');
} finally {
  srv.kill();
  if (hadConfig && prevConfig !== null) {
    fs.writeFileSync(configPath, prevConfig, 'utf-8');
  } else if (fs.existsSync(configPath)) {
    fs.unlinkSync(configPath);
  }
}
