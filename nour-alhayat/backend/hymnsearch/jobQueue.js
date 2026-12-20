const crypto = require('crypto');
class JobQueue {
  constructor({ concurrency = 1 } = {}) { this.concurrency = concurrency; this.active = 0; this.queue = []; this.jobs = new Map(); }
  enqueue(type, task) { const id = crypto.randomUUID(); this.jobs.set(id, { id, type, status: 'queued', createdAt: Date.now() }); this.queue.push({ id, task }); this.drain(); return id; }
  drain() { while (this.active < this.concurrency && this.queue.length) { const item = this.queue.shift(); const job = this.jobs.get(item.id); this.active++; job.status = 'running'; job.startedAt = Date.now(); Promise.resolve().then(item.task).then((result) => Object.assign(job, { status: 'completed', result, finishedAt: Date.now() }), (error) => Object.assign(job, { status: 'failed', error: error.message, finishedAt: Date.now() })).finally(() => { this.active--; this.drain(); }); } }
  get(id) { return this.jobs.get(id) || null; }
  list() { return [...this.jobs.values()].slice(-100).reverse(); }
}
module.exports = { JobQueue };
