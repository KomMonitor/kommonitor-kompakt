const { test } = require('node:test');
const assert = require('node:assert/strict');
const { mkdtempSync, mkdirSync, writeFileSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { sourceDigest } = require('./build-info.cjs');

test('fingerprint includes declared development configuration', () => {
  const dir = mkdtempSync(join(tmpdir(), 'kompakt-build-dev-test-'));
  try {
    mkdirSync(join(dir, 'dev-assets'));
    writeFileSync(join(dir, 'dev-assets/app-config.json'), '{"dataSource":"one"}');
    const original = sourceDigest(dir);
    writeFileSync(join(dir, 'dev-assets/app-config.json'), '{"dataSource":"two"}');
    assert.notEqual(sourceDigest(dir), original);
    const edited = sourceDigest(dir);
    writeFileSync(join(dir, 'dev-assets/local-only.json'), '{"ignored":true}');
    assert.equal(sourceDigest(dir), edited);
  } finally {
    rmSync(dir, { recursive: true });
  }
});

test('fingerprint detects source edits and new files but ignores generated assets and checkout line endings', () => {
  const dir = mkdtempSync(join(tmpdir(), 'kompakt-build-test-'));
  try {
    mkdirSync(join(dir, 'src'));
    writeFileSync(join(dir, 'src/app.ts'), 'a\r\n');
    const original = sourceDigest(dir);
    writeFileSync(join(dir, 'src/app.ts'), 'a\n');
    assert.equal(sourceDigest(dir), original);
    writeFileSync(join(dir, '.env'), 'synthetic-secret-must-not-be-read');
    writeFileSync(join(dir, 'arbitrary-local.log'), 'local artifact');
    writeFileSync(join(dir, 'src/credentials.json'), 'synthetic-secret-must-not-be-read');
    assert.equal(sourceDigest(dir), original);
    mkdirSync(join(dir, 'public'));
    writeFileSync(join(dir, 'public/build-info.json'), '{}');
    mkdirSync(join(dir, 'dist'));
    writeFileSync(join(dir, 'dist/output.js'), 'build');
    assert.equal(sourceDigest(dir), original);
    writeFileSync(join(dir, 'src/app.ts'), 'b\n');
    assert.notEqual(sourceDigest(dir), original);
    const edited = sourceDigest(dir);
    writeFileSync(join(dir, 'src/new.ts'), 'new source');
    assert.notEqual(sourceDigest(dir), edited);
  } finally {
    rmSync(dir, { recursive: true });
  }
});
