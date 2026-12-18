const { createHash } = require('node:crypto');
const { readdirSync, readFileSync, writeFileSync } = require('node:fs');
const { join, relative, resolve } = require('node:path');
const { execFileSync } = require('node:child_process');

const root = resolve(__dirname, '..');
// Only declared Angular inputs, identical in checkout and Docker build context.
// Never scan arbitrary root files or local environment/credential files.
const inputDirs = new Set(['src', 'public', 'scripts']);
// angular.json declares exactly this additional development asset.
const developmentInput = 'dev-assets/app-config.json';
const inputFiles = new Set([
  'package.json',
  'package-lock.json',
  'angular.json',
  'tsconfig.json',
  'tsconfig.app.json',
  'tsconfig.spec.json',
  'jest.config.js',
  'setup-jest.ts',
  'eslint.config.js',
]);
function sourceDigest(directory = root) {
  const hash = createHash('sha256');
  function visit(folder) {
    for (const entry of readdirSync(folder, { withFileTypes: true }).sort((a, b) =>
      a.name < b.name ? -1 : a.name > b.name ? 1 : 0
    )) {
      if (
        folder === directory &&
        !inputDirs.has(entry.name) &&
        !inputFiles.has(entry.name) &&
        entry.name !== 'dev-assets'
      )
        continue;
      if (
        entry.name.startsWith('.') ||
        /(?:secret|credential|password)|\.(?:pem|key|p12|pfx)$/i.test(entry.name)
      )
        continue;
      const file = join(folder, entry.name);
      const name = relative(directory, file).replaceAll('\\', '/');
      if (name.startsWith('dev-assets/') && name !== developmentInput) continue;
      if (name === 'public/build-info.json') continue;
      if (entry.isDirectory()) visit(file);
      else if (entry.isFile()) {
        // Normalize checkout line endings, matching the source tree across Windows and Docker.
        const bytes = readFileSync(file);
        const content = /\.(?:ts|html|scss|css|json|js|cjs|svg|txt|md)$/.test(entry.name)
          ? Buffer.from(bytes.toString('utf8').replaceAll('\r\n', '\n'))
          : bytes;
        hash.update(name + '\0' + content.length + '\0');
        hash.update(content);
      } else throw new Error(`Unsupported source entry: ${name}`);
    }
  }
  visit(directory);
  return hash.digest('hex');
}
function git(...args) {
  try {
    return execFileSync('git', args, {
      cwd: root,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  } catch {
    return null;
  }
}
function generate() {
  const revision =
    process.env.KOMPAKT_BUILD_REVISION || git('rev-parse', 'HEAD') || 'Nicht verfügbar';
  const status = git('status', '--porcelain', '--', '.');
  const info = {
    revision,
    workingTree:
      status === null
        ? 'Git-Zustand nicht verfügbar'
        : status
          ? 'Mit lokalen Änderungen'
          : 'Sauber',
    sourceDigest: sourceDigest(),
  };
  writeFileSync(join(root, 'public/build-info.json'), JSON.stringify(info, null, 2) + '\n');
  console.log(JSON.stringify(info));
}
if (require.main === module) generate();
module.exports = { sourceDigest };
