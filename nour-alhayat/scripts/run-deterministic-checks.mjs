import { existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const tests = [
  'services/hymns/lyrics.test.ts',
  'services/hymns/playbackPosition.test.ts',
  'services/mixer/automation.test.ts',
  'services/mixer/presetTransfer.test.ts',
  'services/mixer/presetTransfer.validation.test.ts',
  'services/mixer/presets.validation.test.ts',
  'services/mixer/presets.factory.test.ts',
  'services/mixer/routing.test.ts',
  'services/mixer/routing.graph.test.ts',
  'services/storage/hymnManifest.test.ts',
];

function run(label, command, args, options = {}) {
  console.log(`\n== ${label} ==`);
  const result = spawnSync(command, args, { cwd: root, stdio: 'inherit', shell: false, ...options });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`${label} failed with exit status ${result.status}`);
}

for (const test of tests) {
  run(`pure test: ${test}`, npm, ['exec', '--', 'tsx', test]);
}

run('HymnSearch parser/provider fixtures', 'node', ['backend/hymnsearch.integration.test.js']);

run('TypeScript', npm, ['exec', '--', 'tsc', '--noEmit']);
run('Web export', npm, ['run', 'web:build']);
run('Web static validation', npm, ['run', 'web:validate']);

const androidValidator = resolve(root, 'scripts/verify-android-native.sh');
if (!existsSync(androidValidator)) throw new Error('Android native validator is missing');
run('Android native static validation', 'bash', [androidValidator]);
run('Git whitespace validation', 'git', ['diff', '--check']);

const cmake = spawnSync('cmake', ['--version'], { stdio: 'ignore' });
const juceHeaders = resolve(root, 'third_party/JUCE/modules/juce_core/juce_core.h');
if (cmake.status === 0 && existsSync(juceHeaders)) {
  run('JUCE configure', 'cmake', ['-S', 'native/audio-core', '-B', 'build/audio-core', '-DNOUR_AUDIO_CORE_TESTS=ON', '-DCMAKE_BUILD_TYPE=Release']);
  run('JUCE build', 'cmake', ['--build', 'build/audio-core', '--parallel', '2']);
  run('JUCE deterministic tests', 'ctest', ['--test-dir', 'build/audio-core', '--output-on-failure']);
} else {
  const reason = cmake.status !== 0 ? 'cmake is not installed' : 'pinned JUCE source is not present';
  console.log(`\n== JUCE deterministic tests ==\nSKIPPED: ${reason}; the JUCE workflow remains the verification gate.`);
}

console.log('\nDeterministic checks completed. Physical-device, APK, EAS, and iOS build gates were not run.');
