// Serves the built page and passes /api on to the backend, as Vercel does for the live app.
import { readFile } from 'node:fs/promises';
import { createServer, request as httpRequest } from 'node:http';
import { extname, join, normalize } from 'node:path';

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
};

export function createPageServer({ folder, backendPort, headers }) {
  return createServer(async (request, response) => {
    if (request.url.startsWith('/api/')) {
      const forwarded = httpRequest(
        { host: '127.0.0.1', port: backendPort, path: request.url, method: request.method, headers },
        (answer) => {
          response.writeHead(answer.statusCode, answer.headers);
          answer.pipe(response);
        },
      );
      forwarded.on('error', () => response.writeHead(502).end());
      return request.pipe(forwarded);
    }
    const { pathname } = new URL(request.url, 'http://page');
    // Normalizing an absolute path removes every "..", so nothing outside the folder is served.
    const file = pathname === '/' ? '/index.html' : normalize(pathname);
    try {
      const body = await readFile(join(folder, file));
      response.writeHead(200, { 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream' });
      response.end(body);
    } catch {
      response.writeHead(404).end();
    }
  });
}
