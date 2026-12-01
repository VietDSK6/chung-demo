import { CATEGORIES, MAX_BACKUP_BYTES, createSampleLedger, validateLedger } from './model.mjs';

const $ = (id) => document.getElementById(id);
const STORAGE_KEY = 'chung:ledger:v1';
const money = (value) => `${new Intl.NumberFormat('vi-VN').format(value)} ₫`;
const escape = (value) => String(value).replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);
const dateLabel = (value) => new Intl.DateTimeFormat('vi-VN', { day: '2-digit', month: '2-digit' }).format(new Date(`${value}T12:00:00`));
const today = () => {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
};
const icons = {
  edit: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 4 5 5M4 20l5-1L20 8a2 2 0 0 0-5-5L4 14l-1 7Z"/></svg>',
  delete: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7"/></svg>',
};

let ledger = createSampleLedger();
let isSample = true;
let storageCorrupt = false;
let recovery = null;
try {
  recovery = localStorage.getItem(STORAGE_KEY);
  if (recovery) {
    const saved = JSON.parse(recovery);
    ledger = validateLedger(saved.ledger);
    isSample = saved.isSample === true;
  }
} catch {
  storageCorrupt = true;
  $('storage-warning').hidden = false;
  $('storage-warning-text').textContent = 'Không đọc được bản lưu. Sổ mẫu đang mở tạm; hãy tải bản lưu cũ hoặc tạo sổ mới. Dữ liệu cũ chưa bị ghi đè.';
  $('download-recovery').hidden = !recovery;
}
let lastSavedRaw = recovery;

let settlement = null;
let apiFailure = '';
let apiController;
let release = null;
let toastTimer;
let view = 'expenses';

function toast(message) {
  clearTimeout(toastTimer);
  $('toast').textContent = message;
  $('toast').hidden = false;
  toastTimer = setTimeout(() => { $('toast').hidden = true; }, 4_000);
}

function commit(next, { sample = isSample, replaceCorrupt = false } = {}) {
  const validated = validateLedger(next);
  if (storageCorrupt && !replaceCorrupt) throw new Error('Bản lưu cũ đang được bảo vệ. Hãy tải bản lưu cũ rồi tạo sổ mới hoặc nhập bản sao.');
  let previous;
  try { previous = localStorage.getItem(STORAGE_KEY); }
  catch { throw new Error('Trình duyệt chưa cho phép đọc dữ liệu đã lưu.'); }
  if (!replaceCorrupt && previous !== lastSavedRaw) throw new Error('Sổ đã thay đổi ở tab khác. Hãy tải lại trang trước khi lưu để tránh ghi đè.');
  const nextRaw = JSON.stringify({ ledger: validated, isSample: sample });
  try { localStorage.setItem(STORAGE_KEY, nextRaw); }
  catch { throw new Error('Trình duyệt chưa cho phép lưu hoặc đã hết dung lượng. Thay đổi chưa được lưu.'); }
  lastSavedRaw = nextRaw;
  ledger = validated;
  isSample = sample;
  settlement = null;
  apiFailure = '';
  storageCorrupt = false;
  $('storage-warning').hidden = true;
  render();
  refreshSettlement();
}

function member(id) { return ledger.members.find((person) => person.id === id); }
function avatar(id) {
  const person = member(id);
  const index = ledger.members.findIndex((item) => item.id === id);
  const initial = [...(person?.name || '?')][0].toLocaleUpperCase('vi');
  return `<span class="avatar tone-${index % 4}" aria-hidden="true">${escape(initial)}</span>`;
}
function showView(next) {
  view = ['expenses', 'settlement', 'group'].includes(next) ? next : 'expenses';
  for (const name of ['expenses', 'settlement', 'group']) $(`${name}-view`).hidden = name !== view;
  for (const button of document.querySelectorAll('.nav-item')) {
    if (button.dataset.view === view) button.setAttribute('aria-current', 'page');
    else button.removeAttribute('aria-current');
  }
  const headings = {
    expenses: ['ÍT TÍNH TOÁN, NHIỀU KỶ NIỆM', 'Mỗi khoản chi,<br>một chuyện vui.', 'Ghi lại những gì cả nhóm đã chi. Phần chia tiền, để Chung lo.'],
    settlement: ['RÕ TỪNG ĐỒNG, VUI CẢ NHÓM', 'Chốt sổ<br>thật nhẹ.', 'Một vài khoản chuyển lại, để chuyến đi chỉ còn những điều đáng nhớ.'],
    group: ['CÙNG NHAU, TỪ NHỮNG ĐIỀU NHỎ', 'Những người bạn.<br>Một cuốn sổ.', 'Thêm mọi người, đặt tên nhóm và giữ một bản sao khi cần.'],
  };
  const [eyebrow, title, description] = headings[view];
  $('page-eyebrow').textContent = eyebrow;
  $('page-title').innerHTML = title;
  $('page-description').textContent = description;
  document.title = `${{ expenses: 'Khoản chi', settlement: 'Chia tiền', group: 'Nhóm & bản sao' }[view]} · ${ledger.name} — Chung`;
}

function render() {
  $('sidebar-group').textContent = ledger.name;
  $('top-group').textContent = ledger.name;
  $('sidebar-count').textContent = `${ledger.members.length} thành viên · VND`;
  $('sample-badge').hidden = !isSample;
  $('nav-count').textContent = ledger.expenses.length;
  $('expense-count').textContent = `(${ledger.expenses.length})`;
  const total = ledger.expenses.reduce((sum, item) => sum + item.amount, 0);
  $('total-amount').innerHTML = `${escape(new Intl.NumberFormat('vi-VN').format(total))}<span class="currency">₫</span>`;
  $('total-description').textContent = `${ledger.expenses.length} khoản chi · ${ledger.members.length} người cùng chia`;
  const previousFilter = $('payer-filter').value;
  $('payer-filter').innerHTML = '<option value="">Tất cả người trả</option>' + ledger.members.map((person) => `<option value="${escape(person.id)}">${escape(person.name)}</option>`).join('');
  $('payer-filter').value = ledger.members.some((person) => person.id === previousFilter) ? previousFilter : '';
  $('group-name').value = ledger.name;
  $('member-count').textContent = `(${ledger.members.length}/20)`;
  $('member-list').innerHTML = ledger.members.map((person) => `<div class="member-setting">${avatar(person.id)}<label class="sr-only" for="name-${escape(person.id)}">Tên của ${escape(person.name)}</label><input id="name-${escape(person.id)}" data-rename="${escape(person.id)}" value="${escape(person.name)}" maxlength="40" required><button class="text-button" data-remove-member="${escape(person.id)}" aria-label="Xóa thành viên ${escape(person.name)}">Xóa</button></div>`).join('');
  renderExpenses();
  renderSettlement();
  showView(view);
}

function renderExpenses() {
  const query = $('search').value.trim().toLocaleLowerCase('vi');
  const payerId = $('payer-filter').value;
  const expenses = ledger.expenses.filter((item) => (!payerId || item.payerId === payerId)
    && `${item.title} ${item.note}`.toLocaleLowerCase('vi').includes(query));
  expenses.sort($('sort').value === 'amount'
    ? (a, b) => b.amount - a.amount || b.date.localeCompare(a.date)
    : (a, b) => b.date.localeCompare(a.date));
  $('expense-rows').innerHTML = expenses.map((item) => `<tr><td><div class="expense-detail"><span class="category-symbol category-${item.category}" aria-hidden="true">${CATEGORIES[item.category].symbol}</span><div><strong>${escape(item.title)}</strong><small>${escape(CATEGORIES[item.category].name)} · ${escape(dateLabel(item.date))} · ${item.participantIds.length} người${item.note ? `<br>${escape(item.note)}` : ''}</small></div></div></td><td><span class="payer">${avatar(item.payerId)}${escape(member(item.payerId).name)}</span></td><td class="amount-cell"><strong>${escape(money(item.amount))}</strong></td><td><div class="expense-actions"><button class="icon-button" data-edit="${escape(item.id)}" aria-label="Sửa ${escape(item.title)}" title="Sửa khoản chi">${icons.edit}</button><button class="icon-button" data-delete="${escape(item.id)}" aria-label="Xóa ${escape(item.title)}" title="Xóa khoản chi">${icons.delete}</button></div></td></tr>`).join('');
  $('expense-empty').hidden = expenses.length > 0;
  const filtered = Boolean(query || payerId);
  $('empty-title').textContent = filtered ? 'Chưa tìm thấy khoản chi phù hợp' : 'Một cuốn sổ mới tinh';
  $('empty-description').textContent = filtered ? 'Thử đổi từ khóa hoặc chọn tất cả người trả.' : 'Thêm khoản chi đầu tiên. Những con số sẽ tự tìm đúng chỗ.';
  $('filtered-count').textContent = `${expenses.length}/${ledger.expenses.length} khoản chi · ${money(expenses.reduce((sum, item) => sum + item.amount, 0))}`;
}

function renderSettlement() {
  $('api-error').hidden = !apiFailure;
  $('api-error-text').textContent = apiFailure;
  if (!settlement) {
    const text = apiFailure ? 'Chưa tính được. Mở mục Chia tiền để thử lại.' : 'Đang tính chia tiền…';
    $('balance-preview').innerHTML = `<p class="subtle">${escape(text)}</p>`;
    $('transfers').innerHTML = `<p class="subtle">${escape(text)}</p>`;
    $('balance-rows').innerHTML = '';
    $('transfer-count').textContent = '—';
    return;
  }
  $('balance-preview').innerHTML = settlement.balances.map((balance) => `<div class="member-balance">${avatar(balance.memberId)}<strong>${escape(member(balance.memberId).name)}</strong><div class="balance-value ${balance.balance < 0 ? 'negative' : 'positive'}">${balance.balance > 0 ? '+' : balance.balance < 0 ? '−' : ''}${escape(money(Math.abs(balance.balance)))}<small>${balance.balance > 0 ? 'Được nhận' : balance.balance < 0 ? 'Cần trả' : 'Đã cân bằng'}</small></div></div>`).join('');
  $('transfer-count').textContent = `${settlement.transfers.length} khoản chuyển`;
  $('transfers').innerHTML = settlement.transfers.length ? settlement.transfers.map((transfer) => `<div class="transfer"><div class="transfer-person">${avatar(transfer.fromId)}<div><strong>${escape(member(transfer.fromId).name)}</strong><small>Người trả</small></div></div><span class="transfer-line" aria-label="trả cho">→</span><div class="transfer-person">${avatar(transfer.toId)}<div><strong>${escape(member(transfer.toId).name)}</strong><small>Người nhận</small></div></div><strong class="transfer-amount">${escape(money(transfer.amount))}</strong></div>`).join('')
    : '<div class="empty-state"><span aria-hidden="true">✳</span><h3>Sổ đã cân bằng</h3><p>Không cần chuyển thêm khoản nào theo các khoản chi đang có.</p></div>';
  $('balance-rows').innerHTML = settlement.balances.map((balance) => `<tr><td><span class="payer">${avatar(balance.memberId)}${escape(member(balance.memberId).name)}</span></td><td>${escape(money(balance.paid))}</td><td>${escape(money(balance.share))}</td><td class="${balance.balance < 0 ? 'negative' : 'positive'}">${balance.balance > 0 ? '+' : balance.balance < 0 ? '−' : ''}${escape(money(Math.abs(balance.balance)))}</td></tr>`).join('');
}

async function refreshSettlement() {
  apiController?.abort();
  const controller = new AbortController();
  apiController = controller;
  settlement = null;
  apiFailure = '';
  renderSettlement();
  try {
    const response = await fetch('/api/settle', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(ledger), signal: AbortSignal.any([controller.signal, AbortSignal.timeout(12_000)]),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.message || 'API tính tiền chưa sẵn sàng.');
    if (controller.signal.aborted) return;
    settlement = result;
  } catch (error) {
    if (controller.signal.aborted) return;
    apiFailure = error.name === 'TimeoutError' ? 'API phản hồi quá lâu. Khoản chi vẫn được lưu trên trình duyệt; hãy thử tính lại.' : 'Chưa kết nối được API tính tiền. Khoản chi vẫn được lưu trên trình duyệt; hãy thử tính lại.';
  }
  renderSettlement();
}

function openExpense(expenseId) {
  const existing = expenseId ? ledger.expenses.find((item) => item.id === expenseId) : null;
  $('expense-form').reset();
  $('expense-form-error').hidden = true;
  $('expense-dialog-title').textContent = existing ? 'Sửa khoản chi' : 'Thêm khoản chi';
  $('expense-id').value = existing?.id || '';
  $('expense-title').value = existing?.title || '';
  $('expense-amount').value = existing?.amount || '';
  $('expense-date').value = existing?.date || today();
  $('expense-category').value = existing?.category || 'food';
  $('expense-note').value = existing?.note || '';
  $('expense-payer').innerHTML = ledger.members.map((person) => `<option value="${escape(person.id)}">${escape(person.name)}</option>`).join('');
  $('expense-payer').value = existing?.payerId || ledger.members[0].id;
  $('expense-participants').innerHTML = ledger.members.map((person) => `<label><input type="checkbox" name="participants" value="${escape(person.id)}"${!existing || existing.participantIds.includes(person.id) ? ' checked' : ''}>${escape(person.name)}</label>`).join('');
  $('expense-dialog').showModal();
}

function download(filename, body, type = 'application/json') {
  const url = URL.createObjectURL(new Blob([body], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5_000);
}
function exportCsv() {
  if (!release?.features.csvExport) return;
  // Ép ô văn bản thành văn bản, tránh Excel hiểu tên/ghi chú là công thức.
  const cell = (value) => `"${String(value).replace(/^[\s]*[=+\-@\t\r]/, (prefix) => `'${prefix}`).replaceAll('"', '""')}"`;
  const rows = [['Ngày', 'Khoản chi', 'Nhóm', 'Người trả', 'Số tiền (VND)', 'Người chia', 'Ghi chú'],
    ...ledger.expenses.map((item) => [item.date, item.title, CATEGORIES[item.category].name, member(item.payerId).name,
      item.amount, item.participantIds.map((id) => member(id).name).join(', '), item.note])];
  download(`chung-khoan-chi-${today()}.csv`, '\ufeff' + rows.map((row) => row.map(cell).join(',')).join('\r\n'), 'text/csv;charset=utf-8');
  toast('Đã xuất toàn bộ khoản chi ra CSV.');
}

document.addEventListener('click', (event) => {
  const target = event.target.closest('button[data-view]');
  if (target) showView(target.dataset.view);
});
$('add-expense').addEventListener('click', () => openExpense());
for (const id of ['close-dialog', 'cancel-expense']) $(id).addEventListener('click', () => $('expense-dialog').close());
$('expense-form').addEventListener('submit', (event) => {
  event.preventDefault();
  try {
    const expense = {
      id: $('expense-id').value || crypto.randomUUID(), title: $('expense-title').value.trim(),
      amount: Number($('expense-amount').value), date: $('expense-date').value,
      category: $('expense-category').value, payerId: $('expense-payer').value,
      participantIds: [...$('expense-participants').querySelectorAll('input:checked')].map((input) => input.value),
      note: $('expense-note').value.trim(),
    };
    const exists = ledger.expenses.some((item) => item.id === expense.id);
    commit({ ...ledger, expenses: exists ? ledger.expenses.map((item) => item.id === expense.id ? expense : item) : [...ledger.expenses, expense] });
    $('expense-dialog').close();
    toast(exists ? 'Đã lưu thay đổi khoản chi.' : 'Đã thêm khoản chi. Sổ đã được lưu trên trình duyệt.');
  } catch (error) {
    $('expense-form-error').textContent = error.message;
    $('expense-form-error').hidden = false;
  }
});
$('expense-rows').addEventListener('click', (event) => {
  const edit = event.target.closest('[data-edit]');
  const remove = event.target.closest('[data-delete]');
  if (edit) openExpense(edit.dataset.edit);
  if (remove) {
    const expense = ledger.expenses.find((item) => item.id === remove.dataset.delete);
    if (!confirm(`Xóa khoản “${expense.title}” (${money(expense.amount)})?`)) return;
    try { commit({ ...ledger, expenses: ledger.expenses.filter((item) => item.id !== expense.id) }); toast('Đã xóa khoản chi.'); }
    catch (error) { toast(error.message); }
  }
});
for (const id of ['search', 'payer-filter', 'sort']) $(id).addEventListener(id === 'search' ? 'input' : 'change', renderExpenses);
$('retry-api').addEventListener('click', refreshSettlement);
$('group-name-form').addEventListener('submit', (event) => {
  event.preventDefault();
  try { commit({ ...ledger, name: $('group-name').value.trim() }); toast('Đã đổi tên nhóm.'); }
  catch (error) { toast(error.message); }
});
$('member-form').addEventListener('submit', (event) => {
  event.preventDefault();
  try {
    commit({ ...ledger, members: [...ledger.members, { id: crypto.randomUUID(), name: $('member-name').value.trim() }] });
    $('member-name').value = '';
    toast('Đã thêm thành viên. Khoản chi cũ giữ nguyên người chia.');
  } catch (error) { toast(error.message); }
});
$('member-list').addEventListener('change', (event) => {
  const input = event.target.closest('[data-rename]');
  if (!input) return;
  try { commit({ ...ledger, members: ledger.members.map((person) => person.id === input.dataset.rename ? { ...person, name: input.value.trim() } : person) }); toast('Đã đổi tên thành viên.'); }
  catch (error) { toast(error.message); render(); }
});
$('member-list').addEventListener('click', (event) => {
  const button = event.target.closest('[data-remove-member]');
  if (!button) return;
  const id = button.dataset.removeMember;
  if (ledger.members.length === 1) return toast('Cần giữ ít nhất một thành viên.');
  if (ledger.expenses.some((item) => item.payerId === id || item.participantIds.includes(id))) return toast('Thành viên đang có trong khoản chi. Hãy sửa các khoản chi đó trước khi xóa.');
  if (!confirm(`Xóa thành viên ${member(id).name} khỏi nhóm?`)) return;
  try { commit({ ...ledger, members: ledger.members.filter((person) => person.id !== id) }); toast('Đã xóa thành viên.'); }
  catch (error) { toast(error.message); }
});
$('export-json').addEventListener('click', () => {
  download(`chung-ban-sao-${today()}.json`, JSON.stringify(ledger, null, 2));
  toast('Đã tải bản sao. Bạn có thể nhập file này trên địa chỉ Chung khác.');
});
$('export-csv').addEventListener('click', exportCsv);
$('download-recovery').addEventListener('click', () => download('chung-ban-luu-can-khoi-phuc.json', recovery));
$('import-json').addEventListener('click', () => $('import-file').click());
$('import-file').addEventListener('change', async () => {
  const file = $('import-file').files[0];
  if (!file) return;
  try {
    if (file.size > MAX_BACKUP_BYTES) throw new Error('Bản sao không được vượt quá 512 KiB.');
    const imported = validateLedger(JSON.parse(await file.text()));
    if (!confirm(`Nhập sổ “${imported.name}” với ${imported.expenses.length} khoản chi? Sổ hiện tại sẽ được thay thế. Hãy tải bản sao trước nếu cần giữ lại.`)) return;
    commit(imported, { sample: false, replaceCorrupt: true });
    toast('Đã nhập và lưu bản sao trên trình duyệt này.');
  } catch (error) { toast(error instanceof SyntaxError ? 'File không phải JSON hợp lệ.' : error.message); }
  finally { $('import-file').value = ''; }
});
$('new-ledger').addEventListener('click', () => {
  const name = prompt('Tên cuốn sổ mới:', 'Nhóm của chúng mình');
  if (!name?.trim()) return;
  if (!confirm('Tạo sổ mới sẽ thay sổ hiện tại trên trình duyệt này. Bạn đã tải bản sao nếu cần giữ sổ cũ?')) return;
  try {
    commit({ schemaVersion: 1, currency: 'VND', id: crypto.randomUUID(), name: name.trim(), members: [{ id: crypto.randomUUID(), name: 'Bạn' }], expenses: [] }, { sample: false, replaceCorrupt: true });
    toast('Sổ mới đã sẵn sàng. Thêm thành viên rồi ghi khoản chi đầu tiên.');
  } catch (error) { toast(error.message); }
});

// Đồng bộ các tab cùng origin; không đồng bộ giữa hai domain hay hai thiết bị.
window.addEventListener('storage', (event) => {
  if (event.key !== STORAGE_KEY || !event.newValue) return;
  if ($('expense-dialog').open) return toast('Sổ đã đổi ở tab khác. Hãy đóng bản sửa và tải lại trang trước khi lưu.');
  try {
    const saved = JSON.parse(event.newValue);
    ledger = validateLedger(saved.ledger);
    isSample = saved.isSample === true;
    lastSavedRaw = event.newValue;
    settlement = null;
    render(); refreshSettlement(); toast('Đã cập nhật từ tab khác trên cùng trình duyệt.');
  } catch { toast('Không đọc được thay đổi từ tab khác. Hãy tải lại trang.'); }
});

render();
refreshSettlement();
fetch('/api/info', { signal: AbortSignal.timeout(12_000) }).then(async (response) => {
  if (!response.ok) throw new Error('Không đọc được phiên bản.');
  release = await response.json();
  $('release-version').textContent = `Chung ${release.version}`;
  $('release-platform').textContent = release.platform;
  $('release-version').title = `${release.note} · ${release.deploymentVersion}`;
  $('export-csv').hidden = !release.features.csvExport;
}).catch(() => { $('release-platform').textContent = 'API chưa kết nối'; });
