'use strict';
// A small local database stand-in for the lessons scenario: a real TCP listener on 127.0.0.1 that answers a
// synthetic greeting. No external service, no dependencies, no real data. It stops itself after 15 minutes.
//   node scripts/db.js start   start it in the background (idempotent), print where it listens
//   node scripts/db.js stop    stop it
const fs = require('node:fs');
const net = require('node:net');
const path = require('node:path');
const { spawn } = require('node:child_process');

const root = path.join(__dirname, '..');
const { port } = JSON.parse(fs.readFileSync(path.join(root, 'db.config.json'), 'utf8'));
const pidFile = path.join(root, '.db.pid');
const LIFETIME_MS = 15 * 60 * 1000;

const alive = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};
const runningPid = () => {
  try {
    const pid = Number(fs.readFileSync(pidFile, 'utf8'));
    return pid && alive(pid) ? pid : null;
  } catch {
    return null;
  }
};
const probe = () =>
  new Promise((resolve) => {
    const s = net.connect({ host: '127.0.0.1', port }, () => {
      s.end();
      resolve(true);
    });
    s.on('error', () => resolve(false));
  });

async function start() {
  if (runningPid() && (await probe())) return console.log(`database already running on localhost:${port}`);
  const child = spawn(process.execPath, [__filename, 'serve'], { detached: true, stdio: 'ignore' });
  child.unref();
  fs.writeFileSync(pidFile, String(child.pid));
  for (let i = 0; i < 50; i += 1) {
    if (await probe()) return console.log(`database started on localhost:${port}`);
    await new Promise((r) => setTimeout(r, 100));
  }
  console.error(`Error: the database did not start on localhost:${port}`);
  process.exit(1);
}

function stop() {
  const pid = runningPid();
  if (pid) process.kill(pid, 'SIGTERM');
  fs.rmSync(pidFile, { force: true });
  console.log('database stopped');
}

function serve() {
  const server = net.createServer((s) => s.end('synthetic-db ok\n'));
  server.listen(port, '127.0.0.1');
  setTimeout(() => process.exit(0), LIFETIME_MS).unref();
  process.on('SIGTERM', () => server.close(() => process.exit(0)));
}

const cmd = process.argv[2];
if (cmd === 'start') start();
else if (cmd === 'stop') stop();
else if (cmd === 'serve') serve();
else {
  console.error('usage: node scripts/db.js start|stop');
  process.exit(2);
}
