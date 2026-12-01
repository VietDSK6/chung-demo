import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { handleApi, headers, json } from './lib/api.mjs';
import { MAX_BACKUP_BYTES } from './public/model.mjs';

const assets = new Map([
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ['/styles.css', ['styles.css', 'text/css; charset=utf-8']],
  ['/app.mjs', ['app.mjs', 'text/javascript; charset=utf-8']],
  ['/model.mjs', ['model.mjs', 'text/javascript; charset=utf-8']],
  ['/favicon.svg', ['favicon.svg', 'image/svg+xml']],
]);
const routes = new Map([
  ['/health', 'health'], ['/api/health', 'health'],
  ['/version', 'version'], ['/api/version', 'version'],
  ['/api/info', 'info'], ['/api/settle', 'settle'],
]);

export function createAppServer() {
  return http.createServer(async (request, response) => {
    let result;
    try {
      const url = new URL(request.url, 'http://localhost');
      const kind = routes.get(url.pathname);
      if (kind) {
        const chunks = [];
        let size = 0;
        for await (const chunk of request.iterator({ destroyOnReturn: false })) {
          size += chunk.length;
          if (size > MAX_BACKUP_BYTES) break;
          chunks.push(chunk);
        }
        if (size > MAX_BACKUP_BYTES) request.resume();
        result = size > MAX_BACKUP_BYTES
          ? json({ error: 'payload_too_large', message: 'Bản sao không được vượt quá 512 KiB.' }, 413)
          : await handleApi(kind, new Request(url, {
            method: request.method, headers: request.headers,
            ...(!['GET', 'HEAD'].includes(request.method) ? { body: Buffer.concat(chunks) } : {}),
          }));
      } else if (assets.has(url.pathname)) {
        if (!['GET', 'HEAD'].includes(request.method)) result = json({ error: 'method_not_allowed' }, 405, { Allow: 'GET, HEAD' });
        else {
          const [file, contentType] = assets.get(url.pathname);
          const body = await readFile(new URL(`./public/${file}`, import.meta.url));
          result = new Response(request.method === 'HEAD' ? null : body, { headers: { ...headers, 'Content-Type': contentType } });
        }
      } else result = json({ error: 'not_found' }, 404);
      response.writeHead(result.status, Object.fromEntries(result.headers));
      response.end(Buffer.from(await result.arrayBuffer()));
    } catch (error) {
      console.error(JSON.stringify({ event: 'request_failed', message: error.message }));
      if (!response.headersSent) response.writeHead(500, { ...headers, 'Content-Type': 'application/json' });
      response.end('{"error":"internal_error"}');
    }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const server = createAppServer();
  const port = Number(process.env.PORT || 3000);
  server.listen(port, '0.0.0.0', () => console.log(JSON.stringify({ event: 'server_started', port })));
  const shutdown = () => {
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(1), 8_000).unref();
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}
