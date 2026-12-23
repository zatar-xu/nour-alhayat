const path = require('path');
const crypto = require('crypto');
const { Worker } = require('worker_threads');

const PROVIDERS = new Set(['rnnoise', 'deepfilternet', 'demucs', 'onnx', 'dpdfnet', 'mossformer2']);

class AudioWorkerPool {
  constructor({ rootDir, concurrency = 1 } = {}) {
    this.rootDir = path.resolve(rootDir);
    this.concurrency = Math.max(1, Number(concurrency) || 1);
    this.queue = [];
    this.active = 0;
    this.jobs = new Map();
  }
  enqueue(input) {
    if (!PROVIDERS.has(input.provider)) throw new Error('unsupported audio worker provider');
    const id = crypto.randomUUID();
    const job = { id, provider: input.provider, status: 'queued', createdAt: Date.now() };
    this.jobs.set(id, job);
    this.queue.push({ id, input });
    this.#drain();
    return id;
  }
  get(id) { return this.jobs.get(id) || null; }
  list() { return [...this.jobs.values()].slice(-100).reverse(); }
  #safeFile(value) {
    const resolved = path.resolve(this.rootDir, String(value || ''));
    if (resolved !== this.rootDir && !resolved.startsWith(`${this.rootDir}${path.sep}`)) throw new Error('worker path escapes media root');
    return resolved;
  }
  #safeModel(value) {
    if (!value) return '';
    const resolved = path.resolve(String(value));
    const bundled = path.resolve(__dirname, 'models');
    if (resolved !== bundled && !resolved.startsWith(`${bundled}${path.sep}`)) throw new Error('worker model path is not bundled');
    return resolved;
  }
  #drain() {
    while (this.active < this.concurrency && this.queue.length) {
      const item = this.queue.shift(); const job = this.jobs.get(item.id);
      let inputPath; let outputPath; let modelPath;
      try {
        inputPath = this.#safeFile(item.input.inputPath); outputPath = this.#safeFile(item.input.outputPath);
        modelPath = item.input.modelPath ? this.#safeModel(item.input.modelPath) : '';
      } catch (error) {
        Object.assign(job, { status: 'failed', error: error.message, finishedAt: Date.now() });
        continue;
      }
      this.active++; job.status = 'running'; job.startedAt = Date.now();
      const worker = new Worker(path.join(__dirname, 'worker.js'));
      worker.once('message', (message) => {
        const finishedAt = Date.now();
        Object.assign(job, message.ok ? { status: 'completed', result: message.result } : { status: 'failed', error: message.error }, { finishedAt, latencyMs: finishedAt - job.createdAt, processingMs: message.result?.processingMs || null });
        void worker.terminate(); this.active--; this.#drain();
      });
      worker.once('error', (error) => { Object.assign(job, { status: 'failed', error: error.message, finishedAt: Date.now() }); this.active--; this.#drain(); });
      worker.postMessage({ id: item.id, job: { provider: item.input.provider, inputPath, outputPath, modelPath } });
    }
  }
}

module.exports = { AudioWorkerPool };
