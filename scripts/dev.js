import { spawn } from 'node:child_process';
import { networkInterfaces } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

function getLanIp() {
  const nets = networkInterfaces();
  for (const name of Object.keys(nets)) {
    for (const net of nets[name] || []) {
      if (net.family === 'IPv4' && !net.internal) {
        return net.address;
      }
    }
  }
  return 'localhost';
}

const lanIp = getLanIp();
console.log('\n======================================================');
console.log('  GT7 MoTeC Telemetry Dash - Modo Desenvolvimento');
console.log(`  PC:            http://localhost:5173`);
console.log(`  Celular/Wi-Fi: http://${lanIp}:5173`);
console.log('======================================================\n');

const serverProc = spawn(process.execPath, [path.join(rootDir, 'server', 'index.js')], {
  cwd: rootDir,
  stdio: 'inherit',
});

const viteBin = path.join(rootDir, 'node_modules', 'vite', 'bin', 'vite.js');
const clientProc = spawn(process.execPath, [viteBin], {
  cwd: rootDir,
  stdio: 'inherit',
});

function shutdown() {
  serverProc.kill();
  clientProc.kill();
  process.exit(0);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

serverProc.on('exit', (code) => {
  if (code !== 0 && code !== null) {
    console.error(`[Backend] encerrado com codigo ${code}`);
  }
});
