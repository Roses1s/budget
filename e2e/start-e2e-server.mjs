import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { isInsideDirectory } from './static-path.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');
const webDistDir = path.join(repoRoot, 'apps', 'web', 'dist');
const apiDistDir = path.join(repoRoot, 'apps', 'api', 'dist');

const API_PORT = Number(process.env.E2E_API_PORT ?? 3100);
const WEB_PORT = Number(process.env.E2E_WEB_PORT ?? 4173);
const allowDatabaseReset = process.env.E2E_RESET === '1';

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tanyavanya-e2e-'));
const dbPath = path.join(tmpDir, 'budget.sqlite');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
  '.ico': 'image/x-icon',
};

let apiChild = null;
let databaseReset = null;

async function seedDatabase() {
  const { openDatabase } = await import(
    pathToFileURL(path.join(apiDistDir, 'db', 'index.js')).href
  );
  const { runMigrations } = await import(
    pathToFileURL(path.join(apiDistDir, 'db', 'migrate.js')).href
  );
  const { createUserAccount } = await import(
    pathToFileURL(path.join(apiDistDir, 'services', 'users.js')).href
  );

  const ctx = openDatabase(dbPath);
  try {
    runMigrations(ctx.db);
    await createUserAccount(ctx.db, {
      email: 'vanya@tanyavanya.ru',
      name: 'Ваня',
      password: 'Password123!',
      avatarColor: '#2563eb',
    });
    await createUserAccount(ctx.db, {
      email: 'tanya@tanyavanya.ru',
      name: 'Таня',
      password: 'Password456!',
      avatarColor: '#db2777',
    });
  } finally {
    ctx.close();
  }
}

function startApiChild() {
  const child = spawn(process.execPath, [path.join(apiDistDir, 'index.js')], {
    env: {
      ...process.env,
      NODE_ENV: 'development',
      HOST: '127.0.0.1',
      PORT: String(API_PORT),
      DATABASE_PATH: dbPath,
      SESSION_TTL_DAYS: '30',
    },
    stdio: 'inherit',
  });
  apiChild = child;
  child.on('error', (error) => console.error('[e2e-server] API child failed:', error));
  child.on('exit', () => {
    if (apiChild === child) apiChild = null;
  });
}

async function stopApiChild() {
  const child = apiChild;
  if (!child) return;

  await new Promise((resolve) => {
    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      clearTimeout(killTimer);
      child.off('exit', finish);
      resolve();
    };
    const killTimer = setTimeout(() => {
      child.kill('SIGKILL');
      setTimeout(finish, 1000).unref();
    }, 5000);

    child.once('exit', finish);
    if (child.exitCode !== null || child.signalCode !== null) finish();
    else child.kill('SIGTERM');
  });

  if (apiChild === child) apiChild = null;
}

async function waitForApiHealth() {
  for (let i = 0; i < 40; i++) {
    try {
      const res = await fetch(`http://127.0.0.1:${API_PORT}/api/health`);
      if (res.ok) return;
    } catch {
      // retry
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  throw new Error('E2E API server failed to become healthy');
}

async function resetE2eDatabase() {
  if (!allowDatabaseReset) {
    throw new Error('E2E database reset is disabled; set E2E_RESET=1 to enable it');
  }
  if (databaseReset) return databaseReset;

  databaseReset = (async () => {
    await stopApiChild();
    for (const suffix of ['', '-wal', '-shm']) {
      fs.rmSync(`${dbPath}${suffix}`, { force: true });
    }
    await seedDatabase();
    startApiChild();
    await waitForApiHealth();
  })();

  try {
    await databaseReset;
  } finally {
    databaseReset = null;
  }
}

function startProxyServer() {
  const server = http.createServer((req, res) => {
    const reqUrl = req.url ?? '/';

    if (reqUrl === '/__e2e/reset') {
      if (req.method !== 'POST') {
        res.writeHead(405, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Method Not Allowed' }));
        return;
      }
      void resetE2eDatabase()
        .then(() => {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ ok: true }));
        })
        .catch((error) => {
          res.writeHead(500, { 'Content-Type': 'application/json' });
          res.end(
            JSON.stringify({
              error: error instanceof Error ? error.message : 'E2E database reset failed',
            }),
          );
        });
      return;
    }

    // Proxy /api/* to Fastify
    if (reqUrl === '/api' || reqUrl.startsWith('/api/')) {
      const proxyReq = http.request(
        {
          hostname: '127.0.0.1',
          port: API_PORT,
          path: reqUrl,
          method: req.method,
          headers: req.headers,
        },
        (proxyRes) => {
          res.writeHead(proxyRes.statusCode ?? 502, proxyRes.headers);
          proxyRes.pipe(res);
        },
      );
      proxyReq.on('error', () => {
        if (!res.headersSent) {
          res.writeHead(502, { 'Content-Type': 'application/json' });
        }
        res.end(JSON.stringify({ error: 'Bad Gateway' }));
      });
      req.pipe(proxyReq);
      return;
    }

    // Serve static SPA files from apps/web/dist without allowing sibling-prefix escapes.
    let cleanPath;
    try {
      cleanPath = decodeURIComponent(reqUrl.split('?')[0] ?? '/');
    } catch {
      res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Bad Request');
      return;
    }
    const candidate = path.join(webDistDir, cleanPath === '/' ? 'index.html' : cleanPath);
    const resolved = path.resolve(candidate);
    const safeInsideDist = isInsideDirectory(webDistDir, resolved);

    let targetFile = path.join(webDistDir, 'index.html');
    if (safeInsideDist && fs.existsSync(resolved) && fs.statSync(resolved).isFile()) {
      targetFile = resolved;
    }

    const ext = path.extname(targetFile).toLowerCase();
    const contentType = MIME_TYPES[ext] ?? 'application/octet-stream';
    res.writeHead(200, { 'Content-Type': contentType });
    fs.createReadStream(targetFile).pipe(res);
  });

  // Tunnel WebSocket upgrades (/api/ws) cleanly to Fastify
  server.on('upgrade', (req, clientSocket, head) => {
    const upstream = net.connect(API_PORT, '127.0.0.1', () => {
      const headerLines = [`${req.method ?? 'GET'} ${req.url ?? '/'} HTTP/${req.httpVersion}`];
      for (let i = 0; i < req.rawHeaders.length; i += 2) {
        headerLines.push(`${req.rawHeaders[i]}: ${req.rawHeaders[i + 1]}`);
      }
      upstream.write(`${headerLines.join('\r\n')}\r\n\r\n`);
      if (head.length > 0) upstream.write(head);
      upstream.pipe(clientSocket);
      clientSocket.pipe(upstream);
    });

    upstream.on('error', () => clientSocket.destroy());
    clientSocket.on('error', () => upstream.destroy());
  });

  return server;
}

await seedDatabase();
startApiChild();

const cleanup = () => {
  try {
    apiChild?.kill('SIGTERM');
  } catch {
    // ignore
  }
  try {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  } catch {
    // ignore
  }
};

process.on('SIGINT', () => {
  cleanup();
  process.exit(0);
});
process.on('SIGTERM', () => {
  cleanup();
  process.exit(0);
});

await waitForApiHealth();

const proxyServer = startProxyServer();
proxyServer.listen(WEB_PORT, '127.0.0.1', () => {
  console.log(`[e2e-server] Ready at http://127.0.0.1:${WEB_PORT} (API :${API_PORT})`);
});
