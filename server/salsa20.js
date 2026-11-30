// Implementacao pura em JS da cifra Salsa20/20 usada na telemetria UDP do Gran Turismo 7

const GT7_KEY_STRING = 'Simulator Interface Packet GT7 ver 0.0';
const GT7_KEY_BYTES = Buffer.from(GT7_KEY_STRING, 'ascii').subarray(0, 32);

export const GT7_MAGIC = 0x47375330; // "0S7G" em Little-Endian

// Mascaras XOR para os tipos de pacote suportados pelo GT7:
// "A" (296 bytes) -> 0xDEADBEAF
// "B" (316 bytes) -> 0xDEADBEEF
// "~" (344 bytes) -> 0x55FABB4F
const IV_MASKS = [0xdeadbeaf, 0xdeadbeef, 0x55fabb4f];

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
    // Column round
    quarterRound(z, 0, 4, 8, 12);
    quarterRound(z, 5, 9, 13, 1);
    quarterRound(z, 10, 14, 2, 6);
    quarterRound(z, 15, 3, 7, 11);
    // Row round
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

export function salsa20Crypt(inputBuf, keyBuf, nonceBuf) {
  const state = new Uint32Array(16);
  // "expand 32-byte k"
  state[0] = 0x61707865;
  state[1] = keyBuf.readUInt32LE(0);
  state[2] = keyBuf.readUInt32LE(4);
  state[3] = keyBuf.readUInt32LE(8);
  state[4] = keyBuf.readUInt32LE(12);
  state[5] = 0x3320646e;
  state[6] = nonceBuf.readUInt32LE(0);
  state[7] = nonceBuf.readUInt32LE(4);
  state[8] = 0;
  state[9] = 0;
  state[10] = 0x79622d32;
  state[11] = keyBuf.readUInt32LE(16);
  state[12] = keyBuf.readUInt32LE(20);
  state[13] = keyBuf.readUInt32LE(24);
  state[14] = keyBuf.readUInt32LE(28);
  state[15] = 0x6b206574;

  const out = Buffer.allocUnsafe(inputBuf.length);
  const keystream = new Uint8Array(64);

  for (let offset = 0; offset < inputBuf.length; offset += 64) {
    salsa20Block(state, keystream);

    // Incrementa contador de 64 bits
    state[8] = (state[8] + 1) >>> 0;
    if (state[8] === 0) {
      state[9] = (state[9] + 1) >>> 0;
    }

    const chunkLen = Math.min(64, inputBuf.length - offset);
    for (let i = 0; i < chunkLen; i++) {
      out[offset + i] = inputBuf[offset + i] ^ keystream[i];
    }
  }

  return out;
}

export function buildGt7Nonce(iv1, xorMask = 0xdeadbeaf) {
  const iv2 = (iv1 ^ xorMask) >>> 0;
  const nonce = Buffer.allocUnsafe(8);
  nonce.writeUInt32LE(iv2, 0);
  nonce.writeUInt32LE(iv1 >>> 0, 4);
  return nonce;
}

export function decryptGt7Packet(encryptedBuf) {
  if (!encryptedBuf || encryptedBuf.length < 296) {
    return null;
  }

  const iv1 = encryptedBuf.readUInt32LE(0x40);

  for (const mask of IV_MASKS) {
    const nonce = buildGt7Nonce(iv1, mask);
    // Verifica primeiro apenas os 64 bytes iniciais para validar o Magic Header rapido
    const head = salsa20Crypt(encryptedBuf.subarray(0, 64), GT7_KEY_BYTES, nonce);
    if (head.readUInt32LE(0x00) === GT7_MAGIC) {
      const decrypted = salsa20Crypt(encryptedBuf, GT7_KEY_BYTES, nonce);
      // Preserva o iv1 original no offset 0x40 caso necessario
      decrypted.writeUInt32LE(iv1, 0x40);
      return decrypted;
    }
  }

  return null;
}

export function encryptGt7PacketForTest(plainBuf, iv1 = 0x12345678, xorMask = 0xdeadbeaf) {
  const nonce = buildGt7Nonce(iv1, xorMask);
  const encrypted = salsa20Crypt(plainBuf, GT7_KEY_BYTES, nonce);
  encrypted.writeUInt32LE(iv1 >>> 0, 0x40);
  return encrypted;
}
