const assert = require('node:assert/strict');
const {
  readFileSync,
  writeFileSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  existsSync,
  copyFileSync,
} = require('node:fs');
const { resolve, join } = require('node:path');
const { tmpdir } = require('node:os');
const { spawnSync } = require('node:child_process');
const { test } = require('node:test');
const script = readFileSync(resolve(__dirname, '../docker/40-app-config.sh'), 'utf8');
const shell = process.env.KOMPAKT_TEST_SH || 'sh';
const jq = process.env.KOMPAKT_TEST_JQ || 'jq';
const available = spawnSync(jq, ['--version'], { encoding: 'utf8' }).status === 0;
const full = {
  dataManagementUrl: 'https://api.invalid',
  keycloakUrl: 'https://auth.invalid',
  keycloakRealm: 'demo',
  keycloakClientId: 'demo',
  clientConfigUrl: 'https://config.invalid',
  dataSource: 'Test',
};
const expectedDesign = JSON.parse(
  readFileSync(resolve(__dirname, '../public/config/examples/design-essen.json'), 'utf8')
).design;
if (process.env.CI && !available)
  throw new Error('jq is required for the runtime configuration gate');
function run(env = {}, { profile, mounted } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'kompakt-runtime-config-'));
  try {
    const posix = (path) => path.replaceAll('\\', '/');
    const target = join(dir, 'app-config.json');
    const profileDir = join(dir, 'examples');
    mkdirSync(profileDir);
    writeFileSync(
      join(profileDir, 'design-essen.json'),
      profile === undefined ? JSON.stringify({ design: expectedDesign }) : profile
    );
    writeFileSync(target, 'previous configuration');
    writeFileSync(
      join(dir, 'entrypoint.sh'),
      script
        .replace('ziel=/usr/share/nginx/html/config/app-config.json', `ziel='${posix(target)}'`)
        .replace(
          'profil_dir=/usr/share/nginx/html/config/examples',
          `profil_dir='${posix(profileDir)}'`
        )
    );
    const syntheticEnv = {
      PATH:
        (process.platform === 'win32'
          ? require('node:path').dirname(shell) + require('node:path').delimiter
          : '') + process.env.PATH,
      SystemRoot: process.env.SystemRoot,
      TEMP: dir,
      TMP: dir,
    };
    if (jq !== 'jq') {
      const bin = join(dir, 'bin');
      mkdirSync(bin);
      copyFileSync(jq, join(bin, 'jq.exe'));
      syntheticEnv.PATH = bin + require('node:path').delimiter + syntheticEnv.PATH;
    }
    if (mounted !== undefined) {
      const file = join(dir, 'mounted.json');
      writeFileSync(file, mounted);
      env = { ...env, KOMPAKT_APP_CONFIG_FILE: posix(file) };
    }
    const result = spawnSync(shell, [posix(join(dir, 'entrypoint.sh'))], {
      env: { ...syntheticEnv, ...env },
      encoding: 'utf8',
    });
    assert.ifError(result.error);
    return { ...result, output: existsSync(target) ? readFileSync(target, 'utf8') : null };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
const options = { skip: available ? false : 'jq required; CI fails when it is unavailable' };
test(
  'Essen deployment generates complete endpoint config and blue five-class equal intervals',
  options,
  () => {
    const env = {
      KOMPAKT_DESIGN_PROFILE: 'essen',
      KOMPAKT_DATA_MANAGEMENT_URL: full.dataManagementUrl,
      KOMPAKT_KEYCLOAK_URL: full.keycloakUrl,
      KOMPAKT_KEYCLOAK_REALM: full.keycloakRealm,
      KOMPAKT_KEYCLOAK_CLIENT_ID: full.keycloakClientId,
      KOMPAKT_CLIENT_CONFIG_URL: full.clientConfigUrl,
      KOMPAKT_TOPIC_VIEWS_API_URL: 'https://config.invalid/api/topic-views',
      KOMPAKT_DATA_SOURCE: full.dataSource,
      KOMPAKT_PRODUCT_URL: 'https://kompakt.example.test/',
    };
    const result = run(env);
    assert.equal(result.status, 0, result.stderr);
    const output = JSON.parse(result.output);
    for (const [key, value] of Object.entries(full)) assert.equal(output[key], value);
    assert.equal(output.topicViewsApiUrl, env.KOMPAKT_TOPIC_VIEWS_API_URL);
    assert.equal(output.intendedProductUrl, env.KOMPAKT_PRODUCT_URL);
    assert.deepEqual(output.design, expectedDesign);
  }
);
test(
  'generic installation keeps its default configuration without municipal override',
  options,
  () => {
    const result = run();
    assert.equal(result.status, 0, result.stderr);
    const config = JSON.parse(result.output);
    assert.equal(config.intendedProductUrl, '');
    assert.equal(config.dataSource, 'KomMonitor-Daten');
    assert.equal(config.design, undefined);
    assert.match(result.stdout, /runtime configuration written/);
  }
);
for (const [name, env, profile] of [
  ['unknown profile', { KOMPAKT_DESIGN_PROFILE: 'other' }],
  ['path traversal', { KOMPAKT_DESIGN_PROFILE: '../essen' }],
  ['malformed profile', { KOMPAKT_DESIGN_PROFILE: 'essen' }, '{'],
  ['missing design', { KOMPAKT_DESIGN_PROFILE: 'essen' }, '{}'],
  [
    'multiple profile documents',
    { KOMPAKT_DESIGN_PROFILE: 'essen' },
    '{"design":{}}\n{"design":{}}',
  ],
])
  test(`${name} fails before changing the served configuration`, options, () => {
    const result = run(env, { profile });
    assert.notEqual(result.status, 0);
    assert.equal(result.output, 'previous configuration');
  });
test('full installation mount remains authoritative including its own design', options, () => {
  const config = { ...full, design: { name: 'Other municipality' } };
  const result = run({ KOMPAKT_DESIGN_PROFILE: 'essen' }, { mounted: JSON.stringify(config) });
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(JSON.parse(result.output), config);
});
for (const mounted of ['{', '{}', JSON.stringify(full) + '\n' + JSON.stringify(full)])
  test('invalid full config leaves previous served config unchanged', options, () => {
    const result = run({ KOMPAKT_DESIGN_PROFILE: 'essen' }, { mounted });
    assert.notEqual(result.status, 0);
    assert.equal(result.output, 'previous configuration');
  });
