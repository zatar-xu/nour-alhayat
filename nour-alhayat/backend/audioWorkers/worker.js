const { parentPort } = require('worker_threads');
const { spawn } = require('child_process');
const fs = require('fs');

const PROVIDERS = {
  rnnoise: { command: 'RNNOISE_WORKER_COMMAND', args: 'RNNOISE_WORKER_ARGS' },
  deepfilternet: { command: 'DEEPFILTERNET_WORKER_COMMAND', args: 'DEEPFILTERNET_WORKER_ARGS' },
  demucs: { command: 'DEMUCS_WORKER_COMMAND', args: 'DEMUCS_WORKER_ARGS' },
  onnx: { command: 'ONNX_WORKER_COMMAND', args: 'ONNX_WORKER_ARGS' },
  dpdfnet: { command: 'DPDFNET_WORKER_COMMAND', args: 'DPDFNET_WORKER_ARGS' },
  mossformer2: { command: 'MOSSFORMER2_WORKER_COMMAND', args: 'MOSSFORMER2_WORKER_ARGS' },
};

function run(job) {
  const startedAt = performance.now();
  const provider = PROVIDERS[job.provider];
  if (!provider) throw new Error(`unsupported audio worker: ${job.provider}`);
  const command = process.env[provider.command] || (['rnnoise', 'deepfilternet', 'demucs', 'dpdfnet', 'mossformer2'].includes(job.provider) ? 'python3' : null);
  if (!command) throw new Error(`${job.provider} worker is not configured`);
  const configuredArgs = process.env[provider.args]
    ? JSON.parse(process.env[provider.args])
    : ['audioWorkers/model_runner.py', '--provider', job.provider, '--input', '{input}', '--output', '{output}', '--model', '{model}'];
  const args = configuredArgs.map((value) => String(value).replaceAll('{input}', job.inputPath).replaceAll('{output}', job.outputPath).replaceAll('{model}', job.modelPath || ''));
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: ['ignore', 'pipe', 'pipe'], shell: false });
    let stdout = ''; let stderr = '';
    child.stdout.on('data', (chunk) => { stdout += chunk; });
    child.stderr.on('data', (chunk) => { stderr += chunk; });
    child.on('error', reject);
    child.on('close', (code) => code === 0
      ? resolve({ provider: job.provider, stdout: stdout.slice(-4000), outputPath: job.outputPath, processingMs: Math.round(performance.now() - startedAt) })
      : reject(new Error(`${job.provider} exited with ${code}: ${stderr.slice(-2000)}`)));
  });
}

async function runRemote(job) {
  const baseUrl = String(process.env.AUDIO_WORKER_SERVICE_URL || '').replace(/\/$/, '');
  if (!baseUrl) return null;
  const input = fs.readFileSync(job.inputPath).toString('base64');
  const startedAt = performance.now();
  const request = {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(process.env.AUDIO_WORKER_SERVICE_TOKEN ? { 'x-worker-token': process.env.AUDIO_WORKER_SERVICE_TOKEN } : {}) },
    body: JSON.stringify({ provider: job.provider, model: job.modelPath || '', audioBase64: input }),
    signal: AbortSignal.timeout(Number(process.env.AUDIO_WORKER_REQUEST_TIMEOUT_MS || 30000)),
  };
  let response = await fetch(`${baseUrl}/process`, request);
  if (response.status === 202) {
    const accepted = await response.json();
    if (!accepted.jobId) throw new Error('remote audio worker accepted without a job id');
    const deadline = Date.now() + Number(process.env.AUDIO_WORKER_SERVICE_TIMEOUT_MS || 300000);
    while (Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, Number(process.env.AUDIO_WORKER_POLL_MS || 1500)));
      response = await fetch(`${baseUrl}/process/${encodeURIComponent(accepted.jobId)}`, {
        headers: process.env.AUDIO_WORKER_SERVICE_TOKEN ? { 'x-worker-token': process.env.AUDIO_WORKER_SERVICE_TOKEN } : {},
        signal: AbortSignal.timeout(Number(process.env.AUDIO_WORKER_REQUEST_TIMEOUT_MS || 30000)),
      });
      if (response.status === 202) continue;
      break;
    }
    if (response.status === 202) throw new Error('remote audio worker timed out while polling');
  }
  if (!response.ok) throw new Error(`remote audio worker HTTP ${response.status}: ${(await response.text()).slice(-1000)}`);
  const payload = await response.json();
  if (!payload.audioBase64) throw new Error('remote audio worker returned no audio');
  fs.writeFileSync(job.outputPath, Buffer.from(payload.audioBase64, 'base64'));
  return { provider: job.provider, outputPath: job.outputPath, processingMs: payload.metrics?.processingMs || Math.round(performance.now() - startedAt), remote: true, metrics: payload.metrics || null };
}

parentPort.on('message', async ({ id, job }) => {
  try { parentPort.postMessage({ id, ok: true, result: (await runRemote(job)) || await run(job) }); }
  catch (error) { parentPort.postMessage({ id, ok: false, error: error.message }); }
});
