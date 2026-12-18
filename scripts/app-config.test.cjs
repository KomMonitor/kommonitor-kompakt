const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const { spawnSync } = require('node:child_process');
const { test } = require('node:test');
const script = readFileSync(resolve(__dirname, '../docker/40-app-config.sh'), 'utf8');
const filter = script.match(/jq -s -e '([^']+)'/)?.[1];
const jq = process.env.KOMPAKT_TEST_JQ || 'jq';
const available = spawnSync(jq, ['--version'], { encoding: 'utf8' }).status === 0;
const config = {
  dataManagementUrl: 'https://api.invalid',
  keycloakUrl: 'https://auth.invalid',
  keycloakRealm: 'demo',
  keycloakClientId: 'demo',
  clientConfigUrl: 'https://config.invalid',
  dataSource: 'Test',
};
test('shipped defaults identify the data source without assuming a municipality', () => {
  const shipped = JSON.parse(
    readFileSync(resolve(__dirname, '../public/config/app-config.json'), 'utf8')
  );
  assert.equal(shipped.dataSource, 'KomMonitor-Daten');
  assert.equal(shipped.intendedProductUrl, undefined);
});
for (const [name, input, expected] of [
  ['single complete document', JSON.stringify(config), 0],
  ['multiple documents rejected', JSON.stringify(config) + '\n' + JSON.stringify(config), 1],
  ['empty document rejected', '', 1],
  ['required fields missing', '{}', 1],
  ['malformed JSON rejected', '{', 5],
]) {
  test(
    name,
    {
      skip: available
        ? false
        : 'Set KOMPAKT_TEST_JQ to a jq binary to check the Docker JSON filter',
    },
    () => {
      assert.ok(
        filter,
        'Docker file input must use jq slurp with an explicit single-document check'
      );
      const result = spawnSync(jq, ['-s', '-e', filter], { input, encoding: 'utf8' });
      assert.equal(result.status, expected, result.stderr);
    }
  );
}
