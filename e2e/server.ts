/**
 * Test server for the Playwright suite.
 *
 * Vercel functions cannot run locally without a login, so this harness plays
 * the platform: it builds the throwaway `talabatna_test` schema from
 * TEST_DATABASE_URL (reusing api/_test-helpers.ts), seeds the Catalog, serves
 * the built `dist/` app and maps `/api/<name>` to the Web-standard handlers in
 * api/*.ts through a small Node IncomingMessage <-> Request/Response adapter.
 *
 * It also owns the two seams the specs need and nothing else:
 * - `POST /__e2e/reset` truncates the schema, re-seeds the Catalog and serves
 *   build A again.
 * - `POST /__e2e/build-b` serves a second build of the service worker (the
 *   shell precache revision changes) and of the app shell (a build marker), so
 *   the real service-worker update flow can run.
 */

import { readFile, stat } from 'node:fs/promises';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { basename, extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setupTestDatabase } from '../api/_test-helpers';
import {
  buildBPath,
  e2ePort,
  flushSecret,
  readyPath,
  resetPath,
  setupKey,
  vapidPublicKey,
} from './support/config';

type HttpMethod = 'GET' | 'POST' | 'PATCH' | 'DELETE';
type ApiHandler = (request: Request) => Response | Promise<Response>;
type ApiModule = Partial<Record<HttpMethod, ApiHandler>>;

const methods: readonly HttpMethod[] = ['GET', 'POST', 'PATCH', 'DELETE'];
const distDirectory = resolve(fileURLToPath(new URL('../dist/', import.meta.url)));
const buildMarker = '<meta name="e2e-build" content="b" />';

const contentTypes: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};

const hopByHopHeaders = new Set([
  'host',
  'connection',
  'content-length',
  'transfer-encoding',
  'keep-alive',
  'accept-encoding',
]);

function fail(message: string): never {
  throw new Error(message);
}

function requireTestDatabaseUrl(): void {
  if ((process.env.TEST_DATABASE_URL ?? '') === '') {
    fail('TEST_DATABASE_URL is not set, so e2e/server.ts has no throwaway database to use');
  }
}

/**
 * Rewrites the precache entry of index.html so build B's worker installs a
 * different shell revision, which is what makes it refetch and cache build B's
 * index.html instead of reusing build A's cache entry.
 *
 * Pinned assumption: workbox's injected manifest serialises this entry as
 * {"revision":"<hash>","url":"index.html"} — revision first, then url, no
 * spaces. Only that entry is rewritten; when the shape changes this throws
 * instead of touching a neighbouring entry.
 */
function withUpdatedShellRevision(source: string): string {
  const urlMarker = '"url":"index.html"';
  const urlAt = source.indexOf(urlMarker);
  if (urlAt === -1) {
    fail('the built service worker has no index.html precache entry');
  }
  const entryStart = source.lastIndexOf('{', urlAt);
  if (entryStart === -1) {
    fail('the index.html precache entry has no opening brace');
  }
  const entryHead = source.slice(entryStart + 1, urlAt);
  if (/^"revision":"[^"\\]+",$/.test(entryHead) === false) {
    fail(
      'the index.html precache entry does not carry "revision":"..." directly before "url"; the build format changed',
    );
  }
  return `${source.slice(0, entryStart + 1)}"revision":"e2e-build-b",${source.slice(urlAt)}`;
}

async function loadRoutes(): Promise<ReadonlyMap<string, ApiModule>> {
  const [create, flush, join, link, health, me, members, subscribe, sync, version] =
    await Promise.all([
      import('../api/create'),
      import('../api/flush'),
      import('../api/join'),
      import('../api/link'),
      import('../api/health'),
      import('../api/me'),
      import('../api/members'),
      import('../api/subscribe'),
      import('../api/sync'),
      import('../api/version'),
    ]);

  return new Map<string, ApiModule>([
    ['create', create],
    ['flush', flush],
    ['join', join],
    ['link', link],
    ['health', health],
    ['me', me],
    ['members', members],
    ['subscribe', subscribe],
    ['sync', sync],
    ['version', version],
  ]);
}

async function readBody(request: IncomingMessage): Promise<Uint8Array<ArrayBuffer>> {
  return new Promise((done, reject) => {
    const chunks: Buffer[] = [];
    request.on('data', (chunk: Buffer) => chunks.push(chunk));
    request.on('end', () => done(new Uint8Array(Buffer.concat(chunks))));
    request.on('error', reject);
  });
}

function requestHeaders(request: IncomingMessage): Headers {
  const headers = new Headers();
  for (const [name, value] of Object.entries(request.headers)) {
    if (value === undefined || hopByHopHeaders.has(name)) {
      continue;
    }
    headers.set(name, Array.isArray(value) ? value.join(', ') : value);
  }
  return headers;
}

async function existingFile(path: string): Promise<string | null> {
  try {
    const info = await stat(path);
    return info.isFile() ? path : null;
  } catch {
    return null;
  }
}

function isHttpMethod(candidate: string): candidate is HttpMethod {
  return (methods as readonly string[]).includes(candidate);
}

function writeText(response: ServerResponse, status: number, body: string): void {
  response.writeHead(status, { 'content-type': 'text/plain; charset=utf-8' });
  response.end(body);
}

async function main(): Promise<void> {
  requireTestDatabaseUrl();
  process.env.SETUP_KEY = setupKey;
  process.env.FLUSH_SECRET = flushSecret;
  process.env.VAPID_PUBLIC_KEY = vapidPublicKey;

  const database = await setupTestDatabase();
  const [{ getDb }, { seedCatalog }] = await Promise.all([
    import('../api/_db'),
    import('../api/_seed'),
  ]);
  const routes = await loadRoutes();
  await seedCatalog(getDb());

  const buildBFiles = {
    serviceWorker: withUpdatedShellRevision(await readFile(join(distDirectory, 'sw.js'), 'utf8')),
    shell: (await readFile(join(distDirectory, 'index.html'), 'utf8')).replace(
      '<head>',
      `<head>${buildMarker}`,
    ),
  };

  let build: 'a' | 'b' = 'a';

  async function reset(): Promise<void> {
    await database.truncate();
    await seedCatalog(getDb());
    build = 'a';
  }

  function buildBContent(path: string, content: Uint8Array<ArrayBuffer>): Uint8Array<ArrayBuffer> {
    const encoder = new TextEncoder();
    if (basename(path) === 'sw.js') {
      return encoder.encode(buildBFiles.serviceWorker);
    }
    if (basename(path) === 'index.html') {
      return encoder.encode(buildBFiles.shell);
    }
    return content;
  }

  async function serveStatic(response: ServerResponse, pathname: string): Promise<void> {
    const relative = pathname === '/' ? 'index.html' : decodeURIComponent(pathname).slice(1);
    const candidate = resolve(distDirectory, relative);
    const insideDist = candidate.startsWith(distDirectory + sep);
    const served = insideDist ? await existingFile(candidate) : null;
    if (served === null && extname(relative) !== '') {
      writeText(response, 404, 'not found');
      return;
    }
    const path = served ?? join(distDirectory, 'index.html');

    let content = new Uint8Array(await readFile(path));
    if (build === 'b') {
      content = buildBContent(path, content);
    }

    response.writeHead(200, {
      'content-type': contentTypes[extname(path)] ?? 'application/octet-stream',
      'cache-control': 'no-store',
    });
    response.end(content);
  }

  async function handleApi(
    request: IncomingMessage,
    response: ServerResponse,
    url: URL,
  ): Promise<void> {
    const name = url.pathname.slice('/api/'.length);
    const api = routes.get(name);
    if (api === undefined) {
      writeText(response, 404, 'unknown api route');
      return;
    }

    const method = request.method ?? 'GET';
    const handler = isHttpMethod(method) ? api[method] : undefined;
    if (!isHttpMethod(method) || handler === undefined) {
      writeText(response, 405, 'method not allowed');
      return;
    }

    const body = await readBody(request);
    const webRequest = new Request(url, {
      method,
      headers: requestHeaders(request),
      body: body.byteLength === 0 ? undefined : body,
    });
    const webResponse = await handler(webRequest);

    response.statusCode = webResponse.status;
    webResponse.headers.forEach((value, key) => response.setHeader(key, value));
    response.end(new Uint8Array(await webResponse.arrayBuffer()));
  }

  async function handle(request: IncomingMessage, response: ServerResponse): Promise<void> {
    try {
      const url = new URL(request.url ?? '/', `http://${request.headers.host ?? 'localhost'}`);
      const { pathname } = url;

      if (request.method === 'GET' && pathname === readyPath) {
        writeText(response, 200, 'ready');
        return;
      }
      if (request.method === 'POST' && pathname === resetPath) {
        await reset();
        response.writeHead(204);
        response.end();
        return;
      }
      if (request.method === 'POST' && pathname === buildBPath) {
        build = 'b';
        response.writeHead(204);
        response.end();
        return;
      }
      if (pathname.startsWith('/api/')) {
        await handleApi(request, response, url);
        return;
      }
      if (request.method !== 'GET') {
        writeText(response, 405, 'method not allowed');
        return;
      }
      await serveStatic(response, pathname);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'unknown error';
      console.error('e2e server error:', message);
      if (!response.headersSent) {
        writeText(response, 500, 'e2e server error');
        return;
      }
      response.end();
    }
  }

  createServer((request, response) => {
    void handle(request, response);
  }).listen(e2ePort, () => {
    console.log(`e2e server listening on http://localhost:${e2ePort}`);
  });
}

await main();
