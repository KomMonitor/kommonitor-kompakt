// Lock-based CycloneDX plus the historical installed-notice inventory.
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const compare = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const canonical = (value) =>
  Array.isArray(value)
    ? value.map(canonical)
    : value && typeof value === 'object'
      ? Object.fromEntries(
          Object.keys(value)
            .sort(compare)
            .map((key) => [key, canonical(value[key])])
        )
      : value;
const fingerprint = (value) =>
  createHash('sha256')
    .update(JSON.stringify(canonical(value)))
    .digest('hex');
function validateOrigin(resolved) {
  if (!resolved) return;
  const url = new URL(resolved);
  if (
    url.protocol !== 'https:' ||
    url.username ||
    url.password ||
    url.hostname !== 'registry.npmjs.org'
  )
    throw new Error('Unexpected package origin; manual review required');
}

function createSbom(manifest, lock) {
  if (lock.lockfileVersion !== 3 || !lock.packages)
    throw new Error('Expected npm lockfileVersion 3 packages');
  const entries = Object.entries(lock.packages)
    .filter(([location]) => location)
    .sort(([a], [b]) => compare(a, b));
  const resolveDependency = (location, name) => {
    let parent = location;
    while (parent) {
      const candidate = `${parent}/node_modules/${name}`;
      if (lock.packages[candidate]) return candidate;
      const boundary = parent.lastIndexOf('/node_modules/');
      parent = boundary < 0 ? '' : parent.slice(0, boundary);
    }
    return lock.packages[`node_modules/${name}`] ? `node_modules/${name}` : null;
  };
  const edges = (location, entry) => {
    const names = [
      ...new Set(
        Object.keys({
          ...entry.dependencies,
          ...(location ? {} : entry.devDependencies),
          ...entry.optionalDependencies,
          ...entry.peerDependencies,
        })
      ),
    ].sort(compare);
    return {
      resolved: [
        ...new Set(names.map((name) => resolveDependency(location, name)).filter(Boolean)),
      ].sort(compare),
      unresolved: names.filter((name) => !resolveDependency(location, name)),
    };
  };
  const components = entries.map(([location, entry]) => {
    validateOrigin(entry.resolved);
    const name = entry.name || location.split('node_modules/').at(-1);
    const scoped = name.startsWith('@');
    const group = scoped ? name.split('/')[0] : undefined;
    const componentName = scoped ? name.split('/')[1] : name;
    return {
      type: 'library',
      'bom-ref': location,
      ...(group ? { group } : {}),
      name: componentName,
      version: entry.version,
      purl: `pkg:npm/${scoped ? `${encodeURIComponent(group)}/` : ''}${encodeURIComponent(componentName)}@${encodeURIComponent(entry.version)}`,
      ...(entry.license ? { licenses: [{ expression: entry.license }] } : {}),
      ...(entry.resolved
        ? { externalReferences: [{ type: 'distribution', url: entry.resolved }] }
        : {}),
      properties: [
        { name: 'kommonitor:lock-location', value: location },
        {
          name: 'kommonitor:dependency-scope',
          value: entry.dev ? 'development' : 'runtime-or-shared',
        },
        { name: 'kommonitor:optional', value: String(!!entry.optional) },
        { name: 'kommonitor:license-review', value: 'unreviewed-metadata' },
        ...(entry.integrity ? [{ name: 'kommonitor:npm-integrity', value: entry.integrity }] : []),
        ...(edges(location, entry).unresolved.length
          ? [
              {
                name: 'kommonitor:unresolved-dependencies',
                value: edges(location, entry).unresolved.join(','),
              },
            ]
          : []),
      ],
    };
  });
  return {
    bomFormat: 'CycloneDX',
    specVersion: '1.5',
    version: 1,
    metadata: {
      component: {
        type: 'application',
        'bom-ref': 'application',
        name: manifest.name,
        version: manifest.version,
      },
      tools: [{ name: 'kommonitor-dependency-inventory', version: '2' }],
      properties: [
        { name: 'kommonitor:manifest-sha256-canonical-json', value: fingerprint(manifest) },
        { name: 'kommonitor:lock-sha256-canonical-json', value: fingerprint(lock) },
        {
          name: 'kommonitor:scope',
          value:
            'Frontend npm lock inventory including build/test and optional dependencies; not a browser bundle or container/backend inventory.',
        },
        {
          name: 'kommonitor:graph',
          value:
            'Nearest npm lock-location resolution of dependencies, optional and peer dependencies; missing edges are explicit properties. No installed-package or binary analysis.',
        },
        {
          name: 'kommonitor:license-review',
          value: 'Lock declarations only; missing license means unknown. No legal clearance.',
        },
      ],
    },
    components,
    dependencies: [
      { ref: 'application', dependsOn: edges('', manifest).resolved },
      ...entries.map(([location, entry]) => ({
        ref: location,
        dependsOn: edges(location, entry).resolved,
      })),
    ],
  };
}
const serializeSbom = (manifest, lock) =>
  JSON.stringify(createSbom(manifest, lock), null, 2) + '\n';
module.exports = { createSbom, serializeSbom };

if (require.main === module) main();
function main() {
  const root = path.resolve(__dirname, '..');
  const outputIndex = process.argv.indexOf('--output');
  if (outputIndex >= 0 && !process.argv[outputIndex + 1])
    throw new Error('--output requires a file');
  const output = path.resolve(
    root,
    outputIndex >= 0 ? process.argv[outputIndex + 1] : 'lieferung/dependency-inventory.json'
  );
  const hash = (bytes) => createHash('sha256').update(bytes).digest('hex');
  const bytes = (file) => {
    const content = fs.readFileSync(path.resolve(root, file));
    return file === 'Dockerfile' || /\.(?:json|txt|md|ts|scss|css|html|conf|sh|js|cjs)$/i.test(file)
      ? Buffer.from(content.toString('utf8').replaceAll('\r\n', '\n'))
      : content;
  };
  const json = (file) => JSON.parse(bytes(file));
  const manifest = json('package.json');
  const lock = json('package-lock.json');
  if (process.argv.includes('--sbom-only')) {
    const serialized = serializeSbom(manifest, lock);
    if (outputIndex < 0) throw new Error('SBOM requires an explicit --output file');
    if (process.argv.includes('--check')) {
      if (fs.readFileSync(output, 'utf8').replaceAll('\r\n', '\n') !== serialized)
        throw new Error('SBOM differs; regenerate from the current manifest and lock');
      console.log('CycloneDX matches manifest and lock');
    } else {
      fs.writeFileSync(output, serialized);
      console.log(`CycloneDX written with ${Object.keys(lock.packages).length - 1} components`);
    }
    return;
  }
  const components = [];
  for (const [location, entry] of Object.entries(lock.packages).sort(([a], [b]) =>
    a.localeCompare(b, 'en')
  )) {
    if (!location) continue;
    const name = entry.name || location.split('node_modules/').at(-1);
    const installedFile = path.resolve(root, location, 'package.json');
    const installed = fs.existsSync(installedFile)
      ? JSON.parse(fs.readFileSync(installedFile))
      : null;
    if (installed && installed.version !== entry.version)
      throw new Error(`Installed version differs: ${location}`);
    if (!installed && !entry.optional && !entry.devOptional)
      throw new Error(`Missing required package: ${location}`);
    validateOrigin(entry.resolved);
    const notices = installed
      ? fs
          .readdirSync(path.dirname(installedFile), { withFileTypes: true })
          .filter(
            (item) => item.isFile() && /^(licen[cs]e|copying|notice)([.-]|$)/i.test(item.name)
          )
          .map((item) => ({
            path: `${location}/${item.name}`,
            sha256: hash(bytes(`${location}/${item.name}`)),
          }))
          .sort((a, b) => a.path.localeCompare(b.path, 'en'))
      : [];
    components.push({
      id: location,
      name,
      version: entry.version,
      relationship:
        Object.hasOwn(manifest.dependencies || {}, name) && location === `node_modules/${name}`
          ? 'direct-runtime'
          : Object.hasOwn(manifest.devDependencies || {}, name) &&
              location === `node_modules/${name}`
            ? 'direct-development'
            : 'transitive',
      scope: entry.dev ? 'development' : 'runtime-or-shared',
      optional: !!entry.optional,
      installed: !!installed,
      resolved: entry.resolved || null,
      integrity: entry.integrity || null,
      declaredLicense: entry.license || null,
      installedDeclaredLicense: installed?.license || null,
      requestedDependencies: entry.dependencies || {},
      requestedOptionalDependencies: entry.optionalDependencies || {},
      requestedPeerDependencies: entry.peerDependencies || {},
      notices,
      licenseReview: 'unreviewed',
    });
  }
  const assets = [
    'public/fonts/LICENSE-fira-sans-OFL.txt',
    'public/fonts/PDF-FONT-SOURCES.txt',
    'public/fonts/fira-sans-latin-400.ttf',
    'public/fonts/fira-sans-latin-700.ttf',
    'public/fonts/fira-sans-latin-400.woff2',
    'public/fonts/fira-sans-latin-600.woff2',
    'public/fonts/fira-sans-latin-700.woff2',
    'public/third-party/pdfmake-MIT.txt',
    'public/third-party/roboto-OFL.txt',
    'public/kommonitor-logo.png',
    'public/favicon.ico',
    'src/styles.scss',
    'src/app/util/indicator-values.ts',
    'src/models/data-management-api.generated.ts',
  ].map((file) => ({ path: file, sha256: hash(bytes(file)) }));
  // Explicit source roots and delivery files only, never environment/credential files.
  const sourceFiles = [];
  const collectSources = (directory) => {
    for (const item of fs.readdirSync(path.resolve(root, directory), { withFileTypes: true })) {
      if (item.name.startsWith('.')) continue;
      const file = `${directory}/${item.name}`;
      // Generated revision metadata is bound by the deployment artifact gate, not source inventory.
      if (file === 'public/build-info.json') continue;
      if (item.isDirectory()) collectSources(file);
      else if (
        item.isFile() &&
        /\.(?:ts|scss|css|html|json|png|ico|woff2|ttf|txt|svg|cjs)$/i.test(item.name)
      )
        sourceFiles.push(file);
    }
  };
  for (const directory of ['src', 'public', 'scripts']) collectSources(directory);
  sourceFiles.push(
    'Dockerfile',
    'docker/nginx-default.conf',
    'docker/40-app-config.sh',
    'docker/robots.txt',
    'angular.json',
    'tsconfig.json',
    'tsconfig.app.json',
    'tsconfig.spec.json',
    'package.json',
    'package-lock.json'
  );
  const deliverySources = sourceFiles.sort(compare).map((file) => ({
    path: file,
    sha256: hash(bytes(file)),
    role: file.startsWith('public/')
      ? 'shipped-public-asset'
      : file.startsWith('docker/')
        ? 'container-runtime-configuration'
        : file.startsWith('src/') && !file.endsWith('.spec.ts')
          ? 'application-source'
          : 'build-test-or-package-input',
    rightsReview: 'unreviewed-see-delivery-readme',
  }));
  const inventory = {
    format: 'kommonitor-preliminary-dependency-inventory',
    formatVersion: 1,
    status: 'preliminary-unreviewed',
    provenance: {
      sourceBinding:
        'Current manifest, lock and listed assets are bound by their hashes; no fixed historical source revision is asserted.',
      generator: 'kommonitor-kompakt/scripts/dependency-inventory.cjs',
      packageJsonSha256: hash(bytes('package.json')),
      lockfileSha256: hash(bytes('package-lock.json')),
      lockfileVersion: lock.lockfileVersion,
      node: process.version,
      platform: process.platform,
      architecture: process.arch,
      textHashNormalization: 'UTF-8 text files normalize CRLF to LF; binary files remain unchanged',
    },
    limitations: [
      'License declarations are package metadata, not legal clearance. Review missing origins and obligations manually.',
      'Includes every lock package, also optional packages omitted on this platform. Runtime/shared does not prove browser bundling.',
      'Dependency ranges and peer/optional ranges reference the accompanying hashed package-lock.json; this is not a standalone resolved dependency graph.',
      'Only top-level package license/notice files are hashed. Embedded code, nested assets and notice obligations are not exhaustively inspected.',
      'See lieferung/README.md for application code, logo rights, upstream provenance and font origins. The product declares Apache-2.0. The final rights review is pending.',
    ],
    summary: {
      locked: components.length,
      installed: components.filter((c) => c.installed).length,
      directRuntime: components.filter((c) => c.relationship === 'direct-runtime').length,
      directDevelopment: components.filter((c) => c.relationship === 'direct-development').length,
      transitive: components.filter((c) => c.relationship === 'transitive').length,
      missingLicenseDeclaration: components.filter(
        (c) => !c.declaredLicense && !c.installedDeclaredLicense
      ).length,
    },
    assets,
    deliverySources,
    embeddedFontContainer: {
      path: 'node_modules/pdfmake/build/vfs_fonts.js',
      sha256: hash(bytes('node_modules/pdfmake/build/vfs_fonts.js')),
      notice: 'public/third-party/roboto-OFL.txt',
      provenance: 'public/fonts/PDF-FONT-SOURCES.txt',
    },
    components,
  };
  const serialized = JSON.stringify(inventory, null, 2) + '\n';
  if (process.argv.includes('--check')) {
    if (fs.readFileSync(output, 'utf8').replaceAll('\r\n', '\n') !== serialized)
      throw new Error('Inventory differs; regenerate on the documented installation platform');
    console.log(
      'Inventory matches package manifest, lock, installed package versions and notice/asset hashes'
    );
  } else {
    fs.writeFileSync(output, serialized);
    console.log(JSON.stringify(inventory.summary));
  }
}
