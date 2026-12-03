import assert from 'node:assert/strict';
import { register } from 'node:module';

const jsonLoader = `
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
export async function load(url, context, nextLoad) {
  if (url.endsWith('.json')) {
    const raw = fs.readFileSync(fileURLToPath(url), 'utf8');
    return { format: 'json', shortCircuit: true, source: raw };
  }
  return nextLoad(url, context);
}
`;
register(`data:text/javascript,${encodeURIComponent(jsonLoader)}`);

const { GT7_MAGIC, encryptGt7PacketForTest, decryptGt7Packet } = await import(
  '../src/core/salsa20.js'
);
const { parseGt7Packet, TelemetrySessionTracker } = await import('../src/core/gt7Parser.js');
const { listAvailableGt7Tracks } = await import('../src/core/gt7Tracks.js');
const { Gt3Simulator } = await import('../src/core/simulator.js');

// 1. Monta pacote binario de 344 bytes ("~") usando apenas Uint8Array + DataView
const plain = new Uint8Array(344);
const view = new DataView(plain.buffer);
view.setUint32(0x00, GT7_MAGIC, true);
view.setFloat32(0x04, 145.5, true); // posX
view.setFloat32(0x08, 28.4, true); // posY
view.setFloat32(0x0c, 15.2, true); // posZ
view.setFloat32(0x1c, -0.03, true); // pitch
view.setFloat32(0x20, 0.52, true); // yaw
view.setFloat32(0x24, 0.04, true); // roll
view.setFloat32(0x3c, 8350.0, true); // RPM
view.setFloat32(0x44, 48.6, true); // Fuel L
view.setFloat32(0x48, 100.0, true); // Fuel Cap
view.setFloat32(0x4c, 70.0, true); // 252 km/h
view.setFloat32(0x60, 84.5, true); // Tire FL
view.setFloat32(0x64, 85.2, true); // Tire FR
view.setFloat32(0x68, 87.0, true); // Tire RL
view.setFloat32(0x6c, 86.8, true); // Tire RR
view.setInt16(0x74, 2, true); // Lap 2
view.setInt16(0x76, 10, true); // Total 10
view.setUint16(0x88, 7600, true);
view.setUint16(0x8a, 8800, true);
view.setUint16(0x8e, (1 << 0) | (1 << 3), true);
view.setUint8(0x90, (3 << 4) | 5);
view.setUint8(0x91, 230);
view.setUint8(0x92, 0);
view.setInt32(0x124, 3311, true); // Porsche 911 RSR (991) '17
view.setFloat32(0x128, Math.PI / 4, true); // +45 deg steering
view.setFloat32(0x130, 1.65, true);
view.setFloat32(0x134, 0.12, true);
view.setFloat32(0x138, 0.55, true);

const encryptedBytes = encryptGt7PacketForTest(plain, 0x11223344, 0x55fabb4f);

// Simula o payload Base64 emitido pelo modulo Kotlin Gt7UdpModule no Android
const b64Payload = Buffer.from(encryptedBytes).toString('base64');
const decryptedBytes = decryptGt7Packet(b64Payload);
assert.ok(decryptedBytes instanceof Uint8Array, 'Deve descriptografar Base64 para Uint8Array');
assert.equal(decryptedBytes.byteLength, 344);

const tracker = new TelemetrySessionTracker();
const parsed = parseGt7Packet(decryptedBytes, tracker, 1000);
assert.equal(parsed.packetType, '~');
assert.equal(parsed.speedKmh, 252);
assert.equal(parsed.steeringDeg, 45);
assert.equal(parsed.car.maker, 'Porsche');
assert.equal(parsed.coords.y, 28.4);

// 2. Valida base offline de 78 circuitos e simulador 60 Hz
const tracks = listAvailableGt7Tracks();
assert.ok(tracks.length >= 75, `Esperado >= 75 circuitos offline, encontrado ${tracks.length}`);

const sim = new Gt3Simulator();
const simFrame = sim.step(1 / 60);
assert.equal(simFrame.source, 'simulator');
assert.equal(sim.getTrackSnapshot().isClosed, true);

console.log('[Android Core OK] Salsa20 Base64 + Parser 344B + 78 Pistas + Simulador 60 Hz validados:', {
  car: `${parsed.car.maker} ${parsed.car.name}`,
  tracksLoaded: tracks.length,
  speedKmh: parsed.speedKmh,
  steeringDeg: parsed.steeringDeg,
});
