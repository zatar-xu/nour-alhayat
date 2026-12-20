const assert = require('node:assert/strict');
const { createSharedLyricsRequest } = require('./lyricsRuntime');

async function run() {
  let clock = 1000;
  const cache = createSharedLyricsRequest({ negativeTtlMs: 100, now: () => clock });
  let calls = 0;
  let release;
  const pending = new Promise((resolve) => { release = resolve; });
  const first = cache.request('captions', 'video-1', async () => { calls += 1; await pending; return null; });
  const second = cache.request('captions', 'video-1', async () => { calls += 1; return { lines: [] }; });
  assert.equal(first, second, 'same key must share the in-flight promise');
  assert.equal(calls, 0, 'resolver is deferred but deduplicated');
  release();
  assert.equal(await first, null);
  assert.equal(calls, 1);
  assert.deepEqual(cache.sizes(), { inFlight: 0, negative: 1 });
  assert.equal(await cache.request('captions', 'video-1', async () => { calls += 1; return { lines: [] }; }), null, 'negative cache must suppress retries');
  assert.equal(calls, 1);
  clock += 101;
  assert.deepEqual(cache.sizes(), { inFlight: 0, negative: 1 });
  assert.deepEqual(await cache.request('captions', 'video-1', async () => { calls += 1; return { lines: ['ok'] }; }), { lines: ['ok'] });
  assert.equal(calls, 2);
  assert.deepEqual(cache.sizes(), { inFlight: 0, negative: 0 });
  console.log('backend lyrics runtime tests passed');
}

run().catch((error) => { console.error(error); process.exitCode = 1; });
