import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const root = new URL('../dist/', import.meta.url).pathname;
const required = ['index.html', 'manifest.json', 'sw.js', 'icons/icon-192.png', 'icons/icon-512.png'];
const missing = required.filter((file) => !existsSync(join(root, file)));
if (missing.length) throw new Error(`Web export is missing: ${missing.join(', ')}`);

const index = readFileSync(join(root, 'index.html'), 'utf8');
if (!/<div id="root"[^>]*>/.test(index) && !index.includes('id="root"')) {
  throw new Error('Static export has no React root element');
}

const files = [];
function walk(dir) {
  for (const entry of readdirSync(dir)) {
    const file = join(dir, entry);
    if (statSync(file).isDirectory()) walk(file);
    else files.push(file);
  }
}
walk(root);
const javascript = files.filter((file) => /\.(js|mjs)$/.test(file)).map((file) => readFileSync(file, 'utf8')).join('\n');
if (javascript.includes('NativeProfessionalAudio.getEnforcing') || javascript.includes('NativeProfessionalAudio')) {
  throw new Error('Web export contains the native ProfessionalAudio module');
}

console.log(`Web export valid: ${files.length} files; native TurboModule boundary clean.`);
