// Local built frontend only. No forwarding, credentials, backend or SSO.
const http = require('node:http');
const { readFileSync, existsSync, statSync } = require('node:fs');
const { resolve, extname, sep } = require('node:path');

const root = resolve(__dirname, '../dist/kompakt/browser');
const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.svg': 'image/svg+xml',
};

function createServer() {
  const server = http.createServer((req, res) => {
    const origin = `http://127.0.0.1:${server.address().port}`;
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    // Prevent persisted media or map URLs from contacting other installations.
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; script-src 'self'; script-src-attr 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; frame-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'"
    );
    let pathname;
    try {
      pathname = decodeURIComponent(new URL(req.url, origin).pathname);
    } catch {
      res.writeHead(400).end();
      return;
    }
    if (!['GET', 'HEAD'].includes(req.method)) {
      res.writeHead(405).end();
      return;
    }
    if (pathname === '/config/app-config.json') {
      res.setHeader('Content-Type', types['.json']);
      res.end(
        JSON.stringify({
          dataManagementUrl: `${origin}/local-unavailable/data`,
          keycloakUrl: `${origin}/local-unavailable/sso`,
          keycloakRealm: 'local-unavailable',
          keycloakClientId: 'local-unavailable',
          clientConfigUrl: `${origin}/local-unavailable/config`,
          dataSource: 'Lokaler Frontendstart ohne Fachdatenanschluss',
          intendedProductUrl: origin,
        })
      );
      return;
    }
    if (pathname.startsWith('/local-unavailable/')) {
      res.setHeader('Content-Type', types['.json']);
      res.writeHead(503).end(JSON.stringify({ error: 'Lokaler Start ohne Backend und SSO' }));
      return;
    }
    const file = resolve(root, '.' + pathname);
    if (
      (file !== root && !file.startsWith(root + sep)) ||
      pathname.includes('\\') ||
      pathname.includes('\0')
    ) {
      res.writeHead(403).end();
      return;
    }
    const target =
      existsSync(file) && statSync(file).isFile()
        ? file
        : extname(pathname)
          ? null
          : resolve(root, 'index.html');
    if (!target || !existsSync(target)) {
      res.writeHead(404).end();
      return;
    }
    res.setHeader('Content-Type', types[extname(target)] || 'application/octet-stream');
    res.end(req.method === 'HEAD' ? undefined : readFileSync(target));
  });
  return server;
}

if (require.main === module) {
  const port = Number(process.argv[2] || 8018);
  if (!Number.isInteger(port) || port < 1024 || port > 65535)
    throw new Error('Port must be 1024..65535');
  if (!existsSync(resolve(root, 'index.html'))) throw new Error('Run npm run build first');
  const server = createServer();
  server.on('error', (error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
  server.listen(port, '127.0.0.1', () => console.log(`Frontend only: http://127.0.0.1:${port}`));
}
module.exports = { createServer };
