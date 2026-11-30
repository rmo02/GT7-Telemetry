// Identificador de carros do Gran Turismo 7 (carCode -> Nome, Marca, Categoria e Silhueta 3D)
// Possui base offline imediata + sincronizacao automatica opcional com a base aberta ddm999/gt7info.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CACHE_FILE = path.join(__dirname, '..', 'gt7CarsCache.json');

// Base embutida imediata dos carros mais populares do GT7 + carros de demonstracao
const BUILTIN_CARS = {
  3462: { name: "911 GT3 R (992) '22", maker: 'Porsche', archetype: 'gt3', color: '#00e5ff' },
  3311: { name: "911 RSR (991) '17", maker: 'Porsche', archetype: 'gt3', color: '#ff1744' },
  3450: { name: "GT-R NISMO GT3 '18", maker: 'Nissan', archetype: 'gt3', color: '#ef4444' },
  1905: { name: "GT-R NISMO GT3 '13", maker: 'Nissan', archetype: 'gt3', color: '#cbd5e1' },
  3224: { name: "Mercedes-AMG GT3 '16", maker: 'AMG', archetype: 'gt3', color: '#fbbf24' },
  3516: { name: "Mercedes-AMG GT3 '20", maker: 'AMG', archetype: 'gt3', color: '#00e676' },
  3352: { name: "GR Supra Racing Concept '18", maker: 'Toyota', archetype: 'gt3', color: '#ff3d00' },
  3399: { name: "GR Supra Race Car '19", maker: 'Toyota', archetype: 'gt3', color: '#ff3d00' },
  2158: { name: "458 Italia GT3 '13", maker: 'Ferrari', archetype: 'gt3', color: '#ff1744' },
  3489: { name: "296 GT3 '23", maker: 'Ferrari', archetype: 'gt3', color: '#ff1744' },
  3218: { name: "M6 GT3 Endurance Model '16", maker: 'BMW', archetype: 'gt3', color: '#38bdf8' },
  3221: { name: "M6 GT3 Sprint Model '16", maker: 'BMW', archetype: 'gt3', color: '#38bdf8' },
  2143: { name: "R8 LMS '15", maker: 'Audi', archetype: 'gt3', color: '#f43f5e' },
  3405: { name: "R8 LMS Evo '19", maker: 'Audi', archetype: 'gt3', color: '#f43f5e' },
  3470: { name: "SF23 Super Formula / Toyota '23", maker: 'Dallara', archetype: 'formula', color: '#ff1744' },
  3471: { name: "SF23 Super Formula / Honda '23", maker: 'Dallara', archetype: 'formula', color: '#00e5ff' },
  3380: { name: "SF19 Super Formula / Toyota '19", maker: 'Dallara', archetype: 'formula', color: '#00e5ff' },
  787:  { name: "787B '91", maker: 'Mazda', archetype: 'proto', color: '#ff6d00' },
  1521: { name: "787B '91", maker: 'Mazda', archetype: 'proto', color: '#ff6d00' },
  3372: { name: "919 Hybrid '16", maker: 'Porsche', archetype: 'proto', color: '#f8fafc' },
  3431: { name: "GR010 HYBRID '21", maker: 'Toyota', archetype: 'proto', color: '#ef4444' },
  334:  { name: "Skyline GT-R V·spec II Nür (R34) '02", maker: 'Nissan', archetype: 'street', color: '#3b82f6' },
};

const dynamicCars = new Map();

export function classifyArchetype(name = '') {
  const n = name.toUpperCase();
  if (
    n.includes('FORMULA') ||
    n.includes('SF19') ||
    n.includes('SF23') ||
    n.includes('F1500') ||
    n.includes('F3500') ||
    n.includes('MP4/4') ||
    n.includes('RED BULL X') ||
    n.includes('KART')
  ) {
    return 'formula';
  }
  if (
    n.includes('787B') ||
    n.includes('919 HYBRID') ||
    n.includes('GR010') ||
    n.includes('TS050') ||
    n.includes('TS030') ||
    n.includes('R92CP') ||
    n.includes('962 C') ||
    n.includes('XJR-9') ||
    n.includes('CLK-LM') ||
    n.includes('R18') ||
    n.includes('908 HDi') ||
    n.includes('LM55') ||
    n.includes('TOMAHAWK') ||
    n.includes('VGT') ||
    n.includes('VISION GRAN TURISMO')
  ) {
    return 'proto';
  }
  if (
    n.includes('GT3') ||
    n.includes('GT4') ||
    n.includes('GR.3') ||
    n.includes('GR.4') ||
    n.includes('GR3') ||
    n.includes('GR4') ||
    n.includes('RSR') ||
    n.includes('GT500') ||
    n.includes('GT300') ||
    n.includes('RACE CAR') ||
    n.includes('RACING') ||
    n.includes('LMS') ||
    n.includes('TOURING CAR') ||
    n.includes('RAL') ||
    n.includes('GR.B') ||
    n.includes('CUP')
  ) {
    return 'gt3';
  }
  return 'street';
}

const ARCHETYPE_COLORS = {
  gt3: '#00e5ff',
  formula: '#ff1744',
  proto: '#ff9100',
  street: '#38bdf8',
};

function loadFromDiskCache() {
  try {
    if (fs.existsSync(CACHE_FILE)) {
      const raw = JSON.parse(fs.readFileSync(CACHE_FILE, 'utf-8'));
      for (const [id, entry] of Object.entries(raw)) {
        dynamicCars.set(Number(id), entry);
      }
    }
  } catch {
    // Ignora cache corrompido
  }
}

loadFromDiskCache();

export async function syncGt7CarDatabase() {
  if (dynamicCars.size > 400) return;
  try {
    const [carsRes, makersRes] = await Promise.all([
      fetch('https://ddm999.github.io/gt7info/data/db/cars.csv', { signal: AbortSignal.timeout(4500) }),
      fetch('https://ddm999.github.io/gt7info/data/db/maker.csv', { signal: AbortSignal.timeout(4500) }),
    ]);
    if (!carsRes.ok || !makersRes.ok) return;

    const [carsCsv, makersCsv] = await Promise.all([carsRes.text(), makersRes.text()]);
    const makers = new Map();
    for (const line of makersCsv.split(/\r?\n/).slice(1)) {
      const parts = line.split(',');
      if (parts.length >= 2) {
        makers.set(parts[0].trim(), parts[1].trim());
      }
    }

    const cacheObj = {};
    for (const line of carsCsv.split(/\r?\n/).slice(1)) {
      if (!line.trim()) continue;
      // Formato CSV: ID,ShortName,MakerID
      const lastComma = line.lastIndexOf(',');
      const firstComma = line.indexOf(',');
      if (firstComma === -1 || lastComma === firstComma) continue;

      const id = Number(line.slice(0, firstComma).trim());
      const name = line.slice(firstComma + 1, lastComma).trim().replace(/^"|"$/g, '');
      const makerId = line.slice(lastComma + 1).trim();
      if (!Number.isFinite(id) || !name) continue;

      const maker = makers.get(makerId) || 'GT7';
      const archetype = classifyArchetype(name);
      const item = {
        name,
        maker,
        archetype,
        color: ARCHETYPE_COLORS[archetype] || '#00e5ff',
      };
      dynamicCars.set(id, item);
      cacheObj[id] = item;
    }

    if (dynamicCars.size > 50) {
      fs.writeFileSync(CACHE_FILE, JSON.stringify(cacheObj), 'utf-8');
      console.log(`[GT7 Cars] Base sincronizada com ${dynamicCars.size} carros do Gran Turismo 7.`);
    }
  } catch {
    // Sem internet ou GitHub indisponivel: continua usando base offline normalmente
  }
}

export function resolveCarInfo(carCode) {
  if (!carCode || carCode <= 0) {
    return {
      id: 0,
      name: 'Aguardando Carro na Pista',
      maker: 'GT7',
      archetype: 'gt3',
      color: '#00e5ff',
    };
  }
  const found = dynamicCars.get(carCode) || BUILTIN_CARS[carCode];
  if (found) {
    return { id: carCode, ...found };
  }
  return {
    id: carCode,
    name: `Carro GT7 #${carCode}`,
    maker: 'Polyphony',
    archetype: 'gt3',
    color: '#00e5ff',
  };
}
