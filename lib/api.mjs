import { readFileSync } from 'node:fs';
import { MAX_BACKUP_BYTES, settleLedger } from '../public/model.mjs';

const release = JSON.parse(readFileSync(new URL('../release.json', import.meta.url), 'utf8'));
export const headers = {
  'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY', 'Referrer-Policy': 'no-referrer',
  'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
};
export function json(body, status = 200, extra = {}) {
  return Response.json(body, { status, headers: { ...headers, ...extra } });
}

export async function handleApi(kind, request) {
  const method = request.method;
  const allowed = kind === 'settle' ? ['POST'] : ['GET', 'HEAD'];
  let response;
  if (!allowed.includes(method)) {
    response = json({ error: 'method_not_allowed', message: 'Phương thức không được hỗ trợ.' }, 405, { Allow: allowed.join(', ') });
  } else if (kind === 'settle') {
    if (!request.headers.get('content-type')?.toLowerCase().startsWith('application/json')) {
      response = json({ error: 'unsupported_media_type', message: 'Hãy gửi dữ liệu JSON.' }, 415);
    } else {
      const body = await request.text();
      if (Buffer.byteLength(body) > MAX_BACKUP_BYTES) {
        response = json({ error: 'payload_too_large', message: 'Bản sao không được vượt quá 512 KiB.' }, 413);
      } else {
        try { response = json(settleLedger(JSON.parse(body))); }
        catch (error) { response = json({ error: 'invalid_ledger', message: error instanceof SyntaxError ? 'JSON không hợp lệ.' : error.message }, 400); }
      }
    }
  } else {
    const version = process.env.APP_VERSION || release.version;
    const app = { appId: 'chung', name: 'Chung', version };
    if (kind === 'health') response = json({ status: 'ok', ...app });
    else if (kind === 'version') response = json({ ...app, release: release.version });
    else if (kind === 'info') response = json({
      name: 'Chung', ...release, deploymentVersion: version,
      platform: process.env.DEPLOY_TARGET || (process.env.VERCEL ? 'Vercel' : 'Local'),
      runtime: process.env.VERCEL ? 'Vercel Functions · Node.js' : 'Node.js HTTP server',
    });
    else response = json({ error: 'not_found' }, 404);
  }
  console.log(JSON.stringify({ timestamp: new Date().toISOString(), event: 'api_request', route: kind, method, statusCode: response.status }));
  return method === 'HEAD' ? new Response(null, { status: response.status, headers: response.headers }) : response;
}
