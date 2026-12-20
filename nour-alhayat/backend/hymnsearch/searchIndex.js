const fs = require('fs');
const path = require('path');
const { normalizeText, tokens } = require('./normalization');
class SearchIndex {
  constructor(file) { this.file = file; this.records = new Map(); this.loaded = false; }
  async load() { if (this.loaded) return; this.loaded = true; try { const data = JSON.parse(await fs.promises.readFile(this.file, 'utf8')); for (const item of data) this.records.set(item.id, item); } catch {} }
  async add(records) { await this.load(); for (const record of records) this.records.set(record.id, { ...record, normalizedTitle: normalizeText(record.title || ''), tokenList: tokens(record.title || '') }); await this.flush(); }
  async flush() { const tmp = `${this.file}.${process.pid}.tmp`; await fs.promises.mkdir(path.dirname(this.file), { recursive: true }); await fs.promises.writeFile(tmp, JSON.stringify([...this.records.values()]), 'utf8'); await fs.promises.rename(tmp, this.file); }
  async search(query, limit = 20) { await this.load(); const q = normalizeText(query); return [...this.records.values()].filter((item) => item.normalizedTitle?.includes(q) || normalizeText(item.description || '').includes(q)).slice(0, limit); }
}
module.exports = { SearchIndex };
