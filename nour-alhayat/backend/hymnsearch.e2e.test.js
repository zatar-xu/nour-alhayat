const assert = require('assert/strict');
const { spawn } = require('child_process');
const path = require('path');
(async () => {
  const port = 3137;
  const server = spawn(process.execPath, [path.join(__dirname, 'index.js')], { env: { ...process.env, PORT: String(port), BRAVE_SEARCH_API_KEY: '' }, stdio: 'ignore' });
  try {
    for (let i = 0; i < 30; i++) { try { if ((await fetch(`http://127.0.0.1:${port}/ready`)).ok) break; } catch {} await new Promise((resolve) => setTimeout(resolve, 100)); }
    const ready = await fetch(`http://127.0.0.1:${port}/ready`); assert.equal(ready.status, 200);
    const blank = await fetch(`http://127.0.0.1:${port}/api/v1/search?q=`); assert.equal(blank.status, 400);
    const search = await fetch(`http://127.0.0.1:${port}/api/v1/search?q=Amen&limit=2`); assert.equal(search.status, 200); const body = await search.json(); assert.ok(Array.isArray(body.results));
    const jobResponse = await fetch(`http://127.0.0.1:${port}/api/v1/jobs/index`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ q: 'Amen' }) }); assert.equal(jobResponse.status, 202); const job = await jobResponse.json(); assert.match(job.id, /^[0-9a-f-]{36}$/);
    console.log('hymnsearch API E2E contract passed');
  } finally { server.kill('SIGTERM'); }
})().catch((error) => { console.error(error); process.exitCode = 1; });
