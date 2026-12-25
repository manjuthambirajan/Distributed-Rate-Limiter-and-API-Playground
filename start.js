// Starts everything with one command: two API servers + the gateway.
//   npm start            -> each server counts in its own memory (NOT distributed)
//   npm run start:redis  -> both servers share counts in Redis (distributed)
const { spawn } = require('child_process');
const path = require('path');

const env = { ...process.env };
if (process.argv.includes('--redis')) {
  env.REDIS_URL = env.REDIS_URL || 'redis://127.0.0.1:6379';
} else {
  delete env.REDIS_URL;
}

const run = (file, extra) =>
  spawn(process.execPath, [path.join(__dirname, 'src', file)], {
    env: { ...env, ...extra },
    stdio: 'inherit',
  });

const children = [
  run('server.js', { PORT: '3001', SERVER_NAME: 'server-A' }),
  run('server.js', { PORT: '3002', SERVER_NAME: 'server-B' }),
  run('gateway.js', { PORT: '3000' }),
];

let stopping = false;
function stop(code) {
  if (stopping) return;
  stopping = true;
  children.forEach((child) => child.kill());
  process.exitCode = code;
}
children.forEach((child) => child.on('exit', (code) => stop(code || 0)));
process.on('SIGINT', () => stop(0));
process.on('SIGTERM', () => stop(0));
