// Base offline completa dos 550+ carros do Gran Turismo 7 para execucao nativa no Android (sem node:fs)
import carsData from './gt7CarsData.json';

const FALLBACK_CARS = {
  3311: { name: "911 RSR (991) '17", maker: 'Porsche', archetype: 'gt3', color: '#00e5ff' },
  3450: { name: "GT-R NISMO GT3 '18", maker: 'Nissan', archetype: 'gt3', color: '#ef4444' },
  3238: { name: "RCZ Gr.3", maker: 'Peugeot', archetype: 'gt3', color: '#00e5ff' },
  3371: { name: "SF19 Super Formula / Toyota '19", maker: 'Dallara', archetype: 'formula', color: '#ff1744' },
  296: { name: "787B '91", maker: 'Mazda', archetype: 'proto', color: '#ff9100' },
  210: { name: "R34 GT-R V-spec II Nur '02", maker: 'Nissan', archetype: 'street', color: '#38bdf8' },
};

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
  const key = String(carCode);
  const found = carsData?.[key] || FALLBACK_CARS[carCode];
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
