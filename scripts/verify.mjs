import { createSampleLedger } from '../public/model.mjs';
const origin = new URL(process.argv[2] || 'http://127.0.0.1:3000');
if (!['http:', 'https:'].includes(origin.protocol) || origin.username || origin.password) throw new Error('URL phải là HTTP/HTTPS và không chứa thông tin đăng nhập.');
const results = [];
for (const path of ['/health', '/version', '/api/info', '/api/settle']) {
  const response = await fetch(new URL(path, origin), {
    signal: AbortSignal.timeout(15_000),
    ...(path === '/api/settle' ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(createSampleLedger()) } : {}),
  });
  const body = await response.json();
  results.push({ path, status: response.status, body });
}
const info = results.find((item) => item.path === '/api/info').body;
const settled = results.find((item) => item.path === '/api/settle').body;
const passed = results.every((item) => item.status === 200)
  && results[0].body.status === 'ok'
  && results[1].body.version === info.deploymentVersion
  && settled.total === 2_840_000
  && settled.balances?.reduce((sum, item) => sum + item.balance, 0) === 0
  && (!process.argv[3] || info.version === process.argv[3]);
console.log(JSON.stringify({ checkedAt: new Date().toISOString(), origin: origin.origin, expectedRelease: process.argv[3] || null, passed, results }, null, 2));
if (!passed) process.exitCode = 1;
