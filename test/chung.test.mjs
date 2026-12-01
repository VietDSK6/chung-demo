import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createAppServer } from '../server.mjs';
import { MAX_BACKUP_BYTES, createSampleLedger, settleLedger, validateLedger } from '../public/model.mjs';
import healthFunction from '../api/health.mjs';
import versionFunction from '../api/version.mjs';
import infoFunction from '../api/info.mjs';
import settleFunction from '../api/settle.mjs';

const sample = () => structuredClone(createSampleLedger());
let server;
let base;
before(async () => {
  server = createAppServer();
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  base = `http://127.0.0.1:${server.address().port}`;
});
after(async () => {
  if (server?.listening) await new Promise((resolve) => server.close(resolve));
});

test('Sổ mẫu 2.840.000 đồng: số dư và ba khoản hoàn tiền khớp tính tay', () => {
  const result = settleLedger(sample());
  assert.equal(result.total, 2_840_000);
  assert.deepEqual(result.balances.map(({ memberId, balance }) => [memberId, balance]), [['an', 890_000], ['binh', -230_000], ['chi', -190_000], ['dung', -470_000]]);
  assert.deepEqual(result.transfers, [
    { fromId: 'binh', toId: 'an', amount: 230_000 },
    { fromId: 'chi', toId: 'an', amount: 190_000 },
    { fromId: 'dung', toId: 'an', amount: 470_000 },
  ]);
});

test('Khoản chi 10 đồng chia ba giữ đủ tiền, không phụ thuộc thứ tự checkbox', () => {
  const ledger = sample();
  ledger.expenses = [{ ...ledger.expenses[0], amount: 10, participantIds: ['chi', 'an', 'binh'] }];
  const result = settleLedger(ledger);
  assert.deepEqual(result.balances.map((item) => item.share), [4, 3, 3, 0]);
  ledger.expenses[0].participantIds.reverse();
  assert.deepEqual(settleLedger(ledger), result);
});

test('Người trả có thể không tham gia chia; áp dụng transfers làm mọi số dư bằng 0', () => {
  const ledger = sample();
  ledger.expenses.push({ ...ledger.expenses[0], id: 'ticket', payerId: 'dung', amount: 101, participantIds: ['an', 'chi'] });
  const result = settleLedger(ledger);
  const balances = new Map(result.balances.map((item) => [item.memberId, item.balance]));
  for (const transfer of result.transfers) {
    assert.ok(transfer.amount > 0 && Number.isInteger(transfer.amount));
    balances.set(transfer.fromId, balances.get(transfer.fromId) + transfer.amount);
    balances.set(transfer.toId, balances.get(transfer.toId) - transfer.amount);
  }
  assert.deepEqual([...balances.values()], [0, 0, 0, 0]);
});

test('Sửa rồi xóa khoản chi tính lại toàn bộ số dư; sổ trống không tạo khoản chuyển', () => {
  const ledger = sample();
  ledger.expenses[0].amount = 2_000_000;
  assert.equal(settleLedger(ledger).total, 3_240_000);
  ledger.expenses = [];
  const result = settleLedger(ledger);
  assert.equal(result.total, 0);
  assert.deepEqual(result.transfers, []);
  assert.ok(result.balances.every((item) => item.balance === 0));
});

test('File sao lưu round-trip giữ sổ, bỏ các trường ngoài hợp đồng', () => {
  const ledger = sample();
  ledger.untrustedField = 'không lưu';
  const cleaned = validateLedger(JSON.parse(JSON.stringify(ledger)));
  assert.ok(!Object.hasOwn(cleaned, 'untrustedField'));
  assert.deepEqual(settleLedger(cleaned), settleLedger(sample()));
});

test('Chặn số tiền sai, người lạ, người chia trùng, ID trùng và ngày không tồn tại', () => {
  const mutations = [
    (item) => { item.expenses[0].amount = -1; },
    (item) => { item.expenses[0].amount = 1.5; },
    (item) => { item.expenses[0].amount = 1_000_000_001; },
    (item) => { item.expenses[0].payerId = 'outsider'; },
    (item) => { item.expenses[0].participantIds = []; },
    (item) => { item.expenses[0].participantIds = ['an', 'an']; },
    (item) => { item.expenses[0].participantIds = ['outsider']; },
    (item) => { item.expenses[0].date = '2026-02-30'; },
    (item) => { item.expenses[0].category = 'toString'; },
    (item) => { item.members[1].id = item.members[0].id; },
    (item) => { item.expenses[1].id = item.expenses[0].id; },
  ];
  for (const mutate of mutations) {
    const input = sample(); mutate(input);
    assert.throws(() => validateLedger(input));
  }
});

test('500 khoản, 20 người vẫn cân bằng tiền chính xác', () => {
  const ledger = sample();
  ledger.members = Array.from({ length: 20 }, (_, index) => ({ id: `person-${index}`, name: `Người ${index}` }));
  ledger.expenses = Array.from({ length: 500 }, (_, index) => ({
    ...ledger.expenses[0], id: `expense-${index}`, amount: 1_000_000_000 - index,
    payerId: ledger.members[index % 20].id, participantIds: ledger.members.map((item) => item.id),
  }));
  const result = settleLedger(ledger);
  assert.equal(result.balances.reduce((sum, item) => sum + item.balance, 0), 0);
  assert.equal(result.balances.reduce((sum, item) => sum + item.share, 0), result.total);
});

test('HTTP phục vụ sản phẩm và assets; không lộ source server, env hay đường dẫn tùy ý', async () => {
  for (const path of ['/', '/styles.css', '/app.mjs', '/model.mjs', '/favicon.svg']) {
    const response = await fetch(base + path);
    assert.equal(response.status, 200, path);
    assert.equal(response.headers.get('cache-control'), 'no-store');
  }
  const html = await (await fetch(base)).text();
  assert.match(html, /Chung — Chi tiêu cùng nhau/);
  for (const path of ['/server.mjs', '/.env', '/release.json', '/lib/api.mjs', '/not-found', '/%2e%2e/server.mjs']) {
    assert.equal((await fetch(base + path)).status, 404, path);
  }
});

test('Health/version hợp đồng Mini PaaS và adapter Vercel trả kết quả tương đương', async () => {
  for (const [path, adapter] of [['/health', healthFunction], ['/version', versionFunction], ['/api/info', infoFunction]]) {
    const actual = await (await fetch(base + path)).json();
    const vercel = await (await adapter.fetch(new Request(`https://chung.example${path}`))).json();
    assert.deepEqual(actual, vercel);
  }
  assert.equal((await (await fetch(base + '/health')).json()).status, 'ok');
  const version = await (await fetch(base + '/version')).json();
  const info = await (await fetch(base + '/api/info')).json();
  assert.equal(version.version, info.deploymentVersion);
  assert.match(info.version, /^v[12]\.0\.0$/);
  assert.equal(info.features.csvExport, info.version === 'v2.0.0');
});

test('API tính tiền qua HTTP và Vercel adapter cùng cho kết quả nghiệp vụ thật', async () => {
  const options = { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(sample()) };
  const response = await fetch(base + '/api/settle', options);
  assert.equal(response.status, 200);
  const vercel = await settleFunction.fetch(new Request('https://chung.example/api/settle', options));
  assert.equal(vercel.status, 200);
  assert.deepEqual(await response.json(), await vercel.json());
});

test('API từ chối payload lỗi, content type sai, phương thức sai, và HEAD không có body', async () => {
  const invalid = sample(); invalid.expenses[0].amount = 0;
  for (const body of [JSON.stringify(invalid), '{broken']) {
    const response = await fetch(base + '/api/settle', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body });
    assert.equal(response.status, 400);
  }
  assert.equal((await fetch(base + '/api/settle', { method: 'POST', body: 'hello' })).status, 415);
  assert.equal((await fetch(base + '/api/settle')).status, 405);
  assert.equal((await fetch(base + '/health', { method: 'POST', body: '{}' })).status, 405);
  const head = await fetch(base + '/health', { method: 'HEAD' });
  assert.equal(head.status, 200); assert.equal(await head.text(), '');
});

test('Adapter Functions từ chối file lớn hơn 512 KiB', async () => {
  const response = await settleFunction.fetch(new Request('https://chung.example/api/settle', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: 'x'.repeat(MAX_BACKUP_BYTES + 1),
  }));
  assert.equal(response.status, 413);
});

test('HTTP từ chối file lớn hơn 512 KiB và vẫn phục vụ request tiếp theo', async () => {
  const response = await fetch(base + '/api/settle', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: 'x'.repeat(MAX_BACKUP_BYTES + 1),
  });
  assert.equal(response.status, 413);
  assert.equal((await fetch(base + '/health')).status, 200);
});
