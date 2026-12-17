const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createSbom, serializeSbom } = require('./dependency-inventory.cjs');
const { readFileSync, writeFileSync, mkdirSync, mkdtempSync, rmSync } = require('node:fs');
const { resolve, join } = require('node:path');
const { runInNewContext } = require('node:vm');

const manifest = {
  name: 'fixture',
  version: '1.0.0',
  dependencies: { dep: '^2' },
  devDependencies: { shared: '^3' },
};
const lock = {
  lockfileVersion: 3,
  packages: {
    '': manifest,
    'node_modules/dep': {
      version: '2.0.1',
      license: 'MIT',
      dependencies: { shared: '^3' },
      resolved: 'https://registry.npmjs.org/dep/-/dep-2.0.1.tgz',
    },
    'node_modules/shared': { version: '3.1.0', dev: true, license: '(MIT OR CC0-1.0)' },
    'node_modules/optional': { version: '1.2.3', dev: true, optional: true },
  },
};

test('CycloneDX identifies every lock component and resolved dependency without installed packages', () => {
  const bom = createSbom(manifest, lock);
  assert.equal(bom.bomFormat, 'CycloneDX');
  assert.equal(bom.specVersion, '1.5');
  assert.equal(bom.components.length, 3);
  assert.equal(bom.components.find((c) => c.name === 'dep').purl, 'pkg:npm/dep@2.0.1');
  assert.deepEqual(bom.dependencies.find((d) => d.ref === 'node_modules/dep').dependsOn, [
    'node_modules/shared',
  ]);
  assert.deepEqual(bom.dependencies.find((d) => d.ref === 'application').dependsOn, [
    'node_modules/dep',
    'node_modules/shared',
  ]);
  assert.equal(
    bom.components
      .find((c) => c.name === 'optional')
      .properties.find((p) => p.name === 'kommonitor:optional').value,
    'true'
  );
  assert.match(
    bom.metadata.properties.find((p) => p.name === 'kommonitor:scope').value,
    /not a browser bundle/
  );
});

test('SBOM serialization is deterministic independent of lock key order', () => {
  const reverse = {
    ...lock,
    packages: Object.fromEntries(Object.entries(lock.packages).reverse()),
  };
  assert.equal(serializeSbom(manifest, lock), serializeSbom(manifest, reverse));
});

test('inventory rejects unsupported lock and credential-bearing or unexpected origins', () => {
  assert.throws(() => createSbom(manifest, { packages: {} }), /lockfileVersion/);
  for (const resolved of ['https://user:password@registry.npmjs.org/a', 'https://example.org/a']) {
    assert.throws(
      () =>
        createSbom(manifest, {
          ...lock,
          packages: { 'node_modules/dep': { version: '2', resolved } },
        }),
      /origin/
    );
  }
});

test('unresolved edges are explicit, nested resolution uses the nearest package', () => {
  const bom = createSbom(manifest, {
    ...lock,
    packages: {
      ...lock.packages,
      'node_modules/dep/node_modules/shared': { version: '3.2.0' },
      'node_modules/lonely': { version: '1', dependencies: { missing: '^1' } },
    },
  });
  assert.deepEqual(bom.dependencies.find((d) => d.ref === 'node_modules/dep').dependsOn, [
    'node_modules/dep/node_modules/shared',
  ]);
  assert.equal(
    bom.components
      .find((c) => c.name === 'lonely')
      .properties.find((p) => p.name === 'kommonitor:unresolved-dependencies').value,
    'missing'
  );
});

test('CLI check rejects stale SBOM and accepts deterministic generation', () => {
  const root = resolve(__dirname, '..');
  const scratch = resolve(root, '../.worktree');
  mkdirSync(scratch, { recursive: true });
  const directory = mkdtempSync(join(scratch, 'sbom-test-'));
  const output = join(directory, 'frontend.cdx.json');
  // Execute the real CLI entry point in-process; no process-spawn permission is needed.
  const source = readFileSync(resolve(__dirname, 'dependency-inventory.cjs'), 'utf8');
  const run = (...args) => {
    const mainModule = { exports: {} };
    const cliRequire = (name) => require(name);
    cliRequire.main = mainModule;
    runInNewContext(source, {
      __dirname,
      require: cliRequire,
      module: mainModule,
      process: { argv: ['node', 'inventory', '--sbom-only', '--output', output, ...args] },
      console: { log() {} },
      Buffer,
      URL,
    });
  };
  try {
    run();
    const first = readFileSync(output, 'utf8');
    run('--check');
    run();
    assert.equal(readFileSync(output, 'utf8'), first);
    writeFileSync(output, '{}\n');
    assert.throws(() => run('--check'), /SBOM differs/);
  } finally {
    rmSync(directory, { recursive: true });
  }
});
