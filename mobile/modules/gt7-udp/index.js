import { requireOptionalNativeModule } from 'expo';

const Gt7UdpNative = requireOptionalNativeModule('Gt7Udp');

export const isNativeUdpAvailable = Boolean(Gt7UdpNative);

export async function startGt7Udp(psIp = '') {
  if (!Gt7UdpNative) return false;
  await Gt7UdpNative.start(String(psIp || '').trim());
  return true;
}

export async function setGt7PsIp(psIp = '') {
  if (!Gt7UdpNative) return false;
  await Gt7UdpNative.setPsIp(String(psIp || '').trim());
  return true;
}

export async function stopGt7Udp() {
  if (!Gt7UdpNative) return;
  await Gt7UdpNative.stop();
}

export function addGt7PacketListener(listener) {
  if (!Gt7UdpNative) return { remove: () => {} };
  return Gt7UdpNative.addListener('onUdpPacket', listener);
}

export function addGt7StatusListener(listener) {
  if (!Gt7UdpNative) return { remove: () => {} };
  return Gt7UdpNative.addListener('onUdpStatus', listener);
}
