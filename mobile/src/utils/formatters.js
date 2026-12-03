export function formatLapTime(ms) {
  if (ms === null || ms === undefined || ms < 0) {
    return '--:--.---';
  }
  const totalMs = Math.round(ms);
  const minutes = Math.floor(totalMs / 60000);
  const seconds = Math.floor((totalMs % 60000) / 1000);
  const millis = totalMs % 1000;

  return `${minutes}:${String(seconds).padStart(2, '0')}.${String(millis).padStart(3, '0')}`;
}

export function formatDelta(deltaMs) {
  if (deltaMs === null || deltaMs === undefined || Number.isNaN(deltaMs)) {
    return '---';
  }
  const sign = deltaMs > 0 ? '+' : deltaMs < 0 ? '-' : '±';
  const absSec = (Math.abs(deltaMs) / 1000).toFixed(3);
  return `${sign}${absSec}s`;
}

export function getTireTempTheme(tempC) {
  if (tempC < 60) {
    return {
      label: 'FRIO',
      bg: 'rgba(33, 150, 243, 0.16)',
      border: '#29b6f6',
      text: '#81d4fa',
      bar: '#29b6f6',
    };
  }
  if (tempC < 74) {
    return {
      label: 'AQUEC.',
      bg: 'rgba(0, 229, 255, 0.14)',
      border: '#00e5ff',
      text: '#84ffff',
      bar: '#00e5ff',
    };
  }
  if (tempC <= 94) {
    return {
      label: 'IDEAL',
      bg: 'rgba(0, 230, 118, 0.16)',
      border: '#00e676',
      text: '#69f0ae',
      bar: '#00e676',
    };
  }
  if (tempC <= 104) {
    return {
      label: 'QUENTE',
      bg: 'rgba(255, 179, 0, 0.18)',
      border: '#ffb300',
      text: '#ffe082',
      bar: '#ffb300',
    };
  }
  return {
    label: 'SUPER.',
    bg: 'rgba(255, 23, 68, 0.24)',
    border: '#ff1744',
    text: '#ff8a80',
    bar: '#ff1744',
  };
}
