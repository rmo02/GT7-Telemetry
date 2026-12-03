// Implementacao 100% universal (Uint8Array + DataView, zero Node Buffer) da cifra Salsa20/20 do Gran Turismo 7

const GT7_KEY_ASCII = 'Simulator Interface Packet GT7 ver 0.0';
const GT7_KEY_BYTES = new Uint8Array(32);
for (let i = 0; i < 32; i++) {
  GT7_KEY_BYTES[i] = GT7_KEY_ASCII.charCodeAt(i);
}
const GT7_KEY_VIEW = new DataView(GT7_KEY_BYTES.buffer);

export const GT7_MAGIC = 0x47375330; // "0S7G" LE
const IV_MASKS = [0xdeadbeaf, 0xdeadbeef, 0x55fabb4f];

const B64_LOOKUP = new Uint8Array(128);
const B64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
for (let i = 0; i < B64_CHARS.length; i++) {
  B64_LOOKUP[B64_CHARS.charCodeAt(i)] = i;
}

export function base64ToUint8Array(b64) {
  let clean = b64.replace(/[\r\n\s]/g, '');
  let pad = 0;
  if (clean.endsWith('==')) pad = 2;
  else if (clean.endsWith('=')) pad = 1;

  const outLen = Math.floor((clean.length * 3) / 4) - pad;
  const out = new Uint8Array(outLen);
  let outIdx = 0;

  for (let i = 0; i < clean.length; i += 4) {
    const c0 = B64_LOOKUP[clean.charCodeAt(i)] || 0;
    const c1 = B64_LOOKUP[clean.charCodeAt(i + 1)] || 0;
    const c2 = B64_LOOKUP[clean.charCodeAt(i + 2)] || 0;
    const c3 = B64_LOOKUP[clean.charCodeAt(i + 3)] || 0;
    const triple = (c0 << 18) | (c1 << 12) | (c2 << 6) | c3;

    if (outIdx < outLen) out[outIdx++] = (triple >>> 16) & 0xff;
    if (outIdx < outLen) out[outIdx++] = (triple >>> 8) & 0xff;
    if (outIdx < outLen) out[outIdx++] = triple & 0xff;
  }
  return out;
}

function rotl32(v, c) {
  return ((v << c) | (v >>> (32 - c))) >>> 0;
}

function quarterRound(z, a, b, c, d) {
  z[b] = (z[b] ^ rotl32((z[a] + z[d]) | 0, 7)) >>> 0;
  z[c] = (z[c] ^ rotl32((z[b] + z[a]) | 0, 9)) >>> 0;
  z[d] = (z[d] ^ rotl32((z[c] + z[b]) | 0, 13)) >>> 0;
  z[a] = (z[a] ^ rotl32((z[d] + z[c]) | 0, 18)) >>> 0;
}

function salsa20Block(state, outBytes) {
  const z = new Uint32Array(state);

  for (let i = 0; i < 10; i++) {
    quarterRound(z, 0, 4, 8, 12);
    quarterRound(z, 5, 9, 13, 1);
    quarterRound(z, 10, 14, 2, 6);
    quarterRound(z, 15, 3, 7, 11);

    quarterRound(z, 0, 1, 2, 3);
    quarterRound(z, 5, 6, 7, 4);
    quarterRound(z, 10, 11, 8, 9);
    quarterRound(z, 15, 12, 13, 14);
  }

  for (let i = 0; i < 16; i++) {
    const word = (z[i] + state[i]) >>> 0;
    const offset = i * 4;
    outBytes[offset] = word & 0xff;
    outBytes[offset + 1] = (word >>> 8) & 0xff;
    outBytes[offset + 2] = (word >>> 16) & 0xff;
    outBytes[offset + 3] = (word >>> 24) & 0xff;
  }
}

export function salsa20Crypt(inputBytes, iv1, iv2) {
  const state = new Uint32Array(16);
  state[0] = 0x61707865;
  state[1] = GT7_KEY_VIEW.getUint32(0, true);
  state[2] = GT7_KEY_VIEW.getUint32(4, true);
  state[3] = GT7_KEY_VIEW.getUint32(8, true);
  state[4] = GT7_KEY_VIEW.getUint32(12, true);
  state[5] = 0x3320646e;
  state[6] = iv2 >>> 0;
  state[7] = iv1 >>> 0;
  state[8] = 0;
  state[9] = 0;
  state[10] = 0x79622d32;
  state[11] = GT7_KEY_VIEW.getUint32(16, true);
  state[12] = GT7_KEY_VIEW.getUint32(20, true);
  state[13] = GT7_KEY_VIEW.getUint32(24, true);
  state[14] = GT7_KEY_VIEW.getUint32(28, true);
  state[15] = 0x6b206574;

  const out = new Uint8Array(inputBytes.length);
  const keystream = new Uint8Array(64);

  for (let offset = 0; offset < inputBytes.length; offset += 64) {
    salsa20Block(state, keystream);
    state[8] = (state[8] + 1) >>> 0;
    if (state[8] === 0) state[9] = (state[9] + 1) >>> 0;

    const chunkLen = Math.min(64, inputBytes.length - offset);
    for (let i = 0; i < chunkLen; i++) {
      out[offset + i] = inputBytes[offset + i] ^ keystream[i];
    }
  }
  return out;
}

export function decryptGt7Packet(rawInput) {
  const encryptedBytes =
    typeof rawInput === 'string' ? base64ToUint8Array(rawInput) : rawInput;

  if (!encryptedBytes || encryptedBytes.byteLength < 296) {
    return null;
  }

  const inView = new DataView(
    encryptedBytes.buffer,
    encryptedBytes.byteOffset,
    encryptedBytes.byteLength
  );
  const iv1 = inView.getUint32(0x40, true);

  for (const mask of IV_MASKS) {
    const iv2 = (iv1 ^ mask) >>> 0;
    const head = salsa20Crypt(encryptedBytes.subarray(0, 64), iv1, iv2);
    const headView = new DataView(head.buffer, head.byteOffset, head.byteLength);
    if (headView.getUint32(0x00, true) === GT7_MAGIC) {
      const decrypted = salsa20Crypt(encryptedBytes, iv1, iv2);
      const decView = new DataView(decrypted.buffer, decrypted.byteOffset, decrypted.byteLength);
      decView.setUint32(0x40, iv1, true);
      return decrypted;
    }
  }

  return null;
}

export function encryptGt7PacketForTest(plainBytes, iv1 = 0x12345678, xorMask = 0xdeadbeaf) {
  const iv2 = (iv1 ^ xorMask) >>> 0;
  const encrypted = salsa20Crypt(plainBytes, iv1, iv2);
  const view = new DataView(encrypted.buffer, encrypted.byteOffset, encrypted.byteLength);
  view.setUint32(0x40, iv1 >>> 0, true);
  return encrypted;
}

