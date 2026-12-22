const assert = require('assert');
const { AudioWorkerPool } = require('./pool');

const pool = new AudioWorkerPool({ rootDir: '/tmp/nour-audio-workers', concurrency: 1 });
assert.throws(() => pool.enqueue({ provider: 'unknown', inputPath: 'a', outputPath: 'b' }), /unsupported/);
const rejected = pool.enqueue({ provider: 'rnnoise', inputPath: '../escape', outputPath: 'b' });
assert.equal(pool.get(rejected).status, 'failed');
process.env.RNNOISE_WORKER_COMMAND = '__missing_audio_worker__';
const id = pool.enqueue({ provider: 'rnnoise', inputPath: 'input.wav', outputPath: 'output.wav' });
assert.equal(pool.get(id).status, 'running');
setTimeout(() => { assert.equal(pool.get(id).status, 'failed'); console.log('audio worker pool tests passed'); }, 1000);
