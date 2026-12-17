const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const { runInNewContext } = require('node:vm');

const gate = readFileSync(resolve(__dirname, 'check-local.cjs'), 'utf8');
for (const keys of [
  ['KM_PASSWORD'],
  ['km_password'],
  ['Km_Password'],
  ['KM_PASSWORD', 'km_password', 'Km_Password'],
]) {
  test(`local gate removes reference credential keys ${keys.join(', ')} before every child`, () => {
    // The complete gate runs with synthetic process state and no real child processes.
    const env = { KEEP_ME: 'synthetic-preserved', NG_CLI_ANALYTICS: 'true' };
    for (const key of keys) env[key] = 'synthetic-reference-value';
    const original = { ...env };
    const calls = [];
    runInNewContext(gate, {
      __dirname,
      process: { env, execPath: 'synthetic-node', exit: () => assert.fail('gate exited') },
      console: { log() {}, error: () => assert.fail('gate reported an error') },
      require(name) {
        if (name === 'node:path') return { resolve };
        assert.equal(name, 'node:child_process');
        return {
          spawnSync(executable, args, options) {
            assert.equal(executable, 'synthetic-node');
            assert.equal(options.cwd, resolve(__dirname, '..'));
            assert.equal(options.stdio, 'inherit');
            assert.equal(
              Object.keys(options.env).some((key) => key.toUpperCase() === 'KM_PASSWORD'),
              false
            );
            assert.equal(options.env.KEEP_ME, 'synthetic-preserved');
            assert.equal(options.env.NG_CLI_ANALYTICS, 'false');
            calls.push(Array.from(args));
            return { status: 0 };
          },
        };
      },
    });
    assert.equal(calls.length, 9);
    assert.deepEqual(calls, [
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
    ]);
    assert.deepEqual(env, original);
  });
}

test('local gate propagates a failed typecheck and stops before tests/build', () => {
  const calls = [];
  const stop = new Error('synthetic exit');
  assert.throws(
    () =>
      runInNewContext(gate, {
        __dirname,
        process: {
          env: {},
          execPath: 'node',
          exit(code) {
            assert.equal(code, 2);
            throw stop;
          },
        },
        console: { log() {}, error() {} },
        require(name) {
          if (name === 'node:path') return { resolve };
          return {
            spawnSync(executable, args) {
              calls.push(Array.from(args));
              return { status: args.includes('tsconfig.spec.json') ? 2 : 0 };
            },
          };
        },
      }),
    (error) => error === stop
  );
  assert.equal(calls.length, 3);
  assert.equal(calls.at(-1).includes('tsconfig.spec.json'), true);
});
