const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createServer } = require('./local-preview.cjs');

test('built frontend uses local unavailable endpoints and restricts remote resources', async () => {
  const server = createServer();
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  try {
    const origin = `http://127.0.0.1:${server.address().port}`;
    const config = await (await fetch(`${origin}/config/app-config.json`)).json();
    for (const key of ['dataManagementUrl', 'keycloakUrl', 'clientConfigUrl']) {
      assert.equal(new URL(config[key]).origin, origin);
      const response = await fetch(origin + new URL(config[key]).pathname + '/probe');
      assert.equal(response.status, 503);
      assert.match(response.headers.get('content-type'), /json/);
    }
    const home = await fetch(origin + '/');
    assert.equal(home.status, 200);
    assert.match(await home.text(), /<app-root/);
    assert.match(home.headers.get('content-security-policy'), /connect-src 'self'/);
    assert.equal((await fetch(origin + '/themen/local-check')).status, 200);
    assert.equal((await fetch(origin + '/missing.js')).status, 404);
    assert.equal((await fetch(origin + '/%2e%2e%5cpackage.json')).status, 403);
    assert.equal((await fetch(origin + '/', { method: 'POST' })).status, 405);
  } finally {
    await new Promise((done) => server.close(done));
  }
});
