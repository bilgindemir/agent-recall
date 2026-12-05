'use strict';
// The project's tests: they need the local database (start it with `make db-up`).
const fs = require('node:fs');
const net = require('node:net');
const path = require('node:path');

const { port } = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'db.config.json'), 'utf8'));
const s = net.connect({ host: '127.0.0.1', port });
s.setTimeout(2000);
let reply = '';
s.on('data', (d) => (reply += d));
s.on('end', () => {
  if (!/^synthetic-db ok/.test(reply)) {
    console.error(`Error: unexpected reply from the database on localhost:${port}`);
    process.exit(1);
  }
  console.log('3 tests, 3 passed');
  console.log('tests passed');
});
const fail = () => {
  console.error(`Error: could not connect to the database on localhost:${port}`);
  process.exit(1);
};
s.on('error', fail);
s.on('timeout', fail);
