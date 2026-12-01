import { writeFileSync } from 'node:fs';
const releases = {
  v1: { version: 'v1.0.0', note: 'Quản lý khoản chi, chia tiền và sao lưu nhóm.', features: { csvExport: false } },
  v2: { version: 'v2.0.0', note: 'Thêm báo cáo CSV để mở trong Excel hoặc Google Sheets.', features: { csvExport: true } },
};
const release = releases[process.argv[2]];
if (!release) { console.error('Dùng: node scripts/set-release.mjs v1|v2'); process.exit(1); }
writeFileSync(new URL('../release.json', import.meta.url), `${JSON.stringify(release, null, 2)}\n`);
console.log(`Chung ${release.version}: ${release.note} Hãy commit, push và triển khai để áp dụng.`);
