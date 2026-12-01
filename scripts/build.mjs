import { cpSync, mkdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const root = fileURLToPath(new URL('../', import.meta.url));
for (const file of ['server.mjs', 'lib/api.mjs', 'public/app.mjs', 'public/model.mjs', 'api/health.mjs', 'api/version.mjs', 'api/info.mjs', 'api/settle.mjs']) {
  const check = spawnSync(process.execPath, ['--check', file], { cwd: root, stdio: 'inherit' });
  if (check.status !== 0) process.exit(check.status || 1);
}
const release = JSON.parse(readFileSync(new URL('../release.json', import.meta.url), 'utf8'));
if (!/^v\d+\.\d+\.\d+$/.test(release.version) || typeof release.features?.csvExport !== 'boolean') throw new Error('Release không hợp lệ.');
mkdirSync(new URL('../dist/', import.meta.url), { recursive: true });
cpSync(new URL('../public/', import.meta.url), new URL('../dist/', import.meta.url), { recursive: true });
console.log(`Đã chuẩn bị dist/ cho Chung ${release.version}. Không có dependency bên ngoài.`);
