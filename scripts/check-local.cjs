// A single local gate. Reference/backend credentials are never forwarded.
const { spawnSync } = require('node:child_process');
const { resolve } = require('node:path');
const root = resolve(__dirname, '..');
const env = { ...process.env, NG_CLI_ANALYTICS: 'false' };
for (const key of Object.keys(env)) {
  if (key.toUpperCase() === 'KM_PASSWORD') delete env[key];
}
for (const args of [
  [
    '--test',
    'scripts/build-info.test.cjs',
    'scripts/check-local.test.cjs',
    'scripts/dependency-inventory.test.cjs',
  ],
  ['node_modules/typescript/bin/tsc', '--project', 'tsconfig.app.json', '--noEmit'],
  ['node_modules/typescript/bin/tsc', '--project', 'tsconfig.spec.json', '--noEmit'],
  [
    'scripts/dependency-inventory.cjs',
    '--sbom-only',
    '--check',
    '--output',
    'lieferung/frontend.cdx.json',
  ],
  ['node_modules/@angular/cli/bin/ng.js', 'test', '--run-in-band'],
  ['scripts/build-info.cjs'],
  ['node_modules/@angular/cli/bin/ng.js', 'build'],
  ['--test', '--test-isolation=none', 'scripts/local-preview.test.cjs'],
  ['node_modules/@angular/cli/bin/ng.js', 'lint'],
]) {
  console.log(`node ${args.join(' ')}`);
  const result = spawnSync(process.execPath, args, { cwd: root, env, stdio: 'inherit' });
  if (result.error) console.error(result.error.message);
  if (result.status !== 0) process.exit(result.status || 1);
}
