const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { AudioWorkerPool } = require('./pool');

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nour-worker-smoke-'));
const input = path.join(root, 'input.wav');
fs.writeFileSync(input, Buffer.alloc(44));
process.env.RNNOISE_WORKER_COMMAND = '__missing__';
const pool = new AudioWorkerPool({ rootDir: root });
const job = pool.enqueue({ provider: 'rnnoise', inputPath: input, outputPath: path.join(root, 'output.wav') });
setTimeout(() => {
  assert.equal(pool.get(job).status, 'failed');
  assert.ok(pool.get(job).latencyMs >= 0);
  console.log('audio worker smoke harness passed');
}, 1000);
