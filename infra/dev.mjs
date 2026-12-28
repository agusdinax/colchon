import { spawn } from 'node:child_process';

const envFile = '--env-file-if-exists=.env';
const children = [
  spawn(process.execPath, [envFile, 'apps/api/src/server.js'], { stdio: 'inherit' }),
  spawn(process.execPath, [envFile, 'node_modules/vite/bin/vite.js', '--config', 'apps/web/vite.config.mjs', '--port', '5173', '--strictPort'], { stdio: 'inherit' }),
];
let stopping = false;
function stop(code) {
  if (stopping) return;
  stopping = true;
  process.exitCode = code;
  for (const child of children) child.kill();
}
for (const child of children) {
  child.on('exit', code => stop(code ?? 1));
  child.on('error', error => { console.error(error.message); stop(1); });
}
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => stop(0));
