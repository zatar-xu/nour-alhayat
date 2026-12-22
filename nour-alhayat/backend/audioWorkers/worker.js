const { parentPort } = require('worker_threads');
const { spawn } = require('child_process');

const PROVIDERS = {
  rnnoise: { command: 'RNNOISE_WORKER_COMMAND', args: 'RNNOISE_WORKER_ARGS' },
  deepfilternet: { command: 'DEEPFILTERNET_WORKER_COMMAND', args: 'DEEPFILTERNET_WORKER_ARGS' },
  demucs: { command: 'DEMUCS_WORKER_COMMAND', args: 'DEMUCS_WORKER_ARGS' },
  onnx: { command: 'ONNX_WORKER_COMMAND', args: 'ONNX_WORKER_ARGS' },
};

function run(job) {
  const startedAt = performance.now();
  const provider = PROVIDERS[job.provider];
  if (!provider) throw new Error(`unsupported audio worker: ${job.provider}`);
  const command = process.env[provider.command] || (['rnnoise', 'deepfilternet', 'demucs'].includes(job.provider) ? 'python3' : null);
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

parentPort.on('message', async ({ id, job }) => {
  try { parentPort.postMessage({ id, ok: true, result: await run(job) }); }
  catch (error) { parentPort.postMessage({ id, ok: false, error: error.message }); }
});
