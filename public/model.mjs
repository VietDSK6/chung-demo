export const MAX_BACKUP_BYTES = 512 * 1024;
export const CATEGORIES = Object.freeze({
  food: { name: 'Ăn uống', symbol: '◒' },
  stay: { name: 'Chỗ ở', symbol: '⌂' },
  transport: { name: 'Di chuyển', symbol: '↗' },
  fun: { name: 'Vui chơi', symbol: '✳' },
  other: { name: 'Khác', symbol: '◇' },
});

function fail(message) { throw new Error(message); }
function text(value, label, max, allowEmpty = false) {
  if (typeof value !== 'string' || value.length > max || (!allowEmpty && !value.trim())) {
    fail(`${label} không hợp lệ (tối đa ${max} ký tự).`);
  }
  return value.trim();
}
function id(value) {
  if (typeof value !== 'string' || !/^[a-zA-Z0-9-]{1,64}$/.test(value)) fail('Mã bản ghi không hợp lệ.');
  return value;
}
function record(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) fail('Dữ liệu phải là một đối tượng JSON.');
  return value;
}
function date(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) fail('Ngày chi không hợp lệ.');
  const parsed = new Date(`${value}T00:00:00Z`);
  if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) fail('Ngày chi không tồn tại.');
  return value;
}

// Chỉ giữ các trường thuộc hợp đồng dữ liệu; không tin dữ liệu từ file nhập hay localStorage.
export function validateLedger(input) {
  const value = record(input);
  if (value.schemaVersion !== 1 || value.currency !== 'VND') fail('Chỉ hỗ trợ bản sao Chung phiên bản 1, đơn vị VND.');
  if (!Array.isArray(value.members) || value.members.length < 1 || value.members.length > 20) fail('Nhóm cần từ 1 đến 20 thành viên.');
  const memberIds = new Set();
  const members = value.members.map((item) => {
    record(item);
    const memberId = id(item.id);
    if (memberIds.has(memberId)) fail('Mã thành viên bị trùng.');
    memberIds.add(memberId);
    return { id: memberId, name: text(item.name, 'Tên thành viên', 40) };
  });
  if (!Array.isArray(value.expenses) || value.expenses.length > 500) fail('Mỗi sổ hỗ trợ tối đa 500 khoản chi.');
  const expenseIds = new Set();
  const expenses = value.expenses.map((item) => {
    record(item);
    const expenseId = id(item.id);
    if (expenseIds.has(expenseId)) fail('Mã khoản chi bị trùng.');
    expenseIds.add(expenseId);
    if (!Number.isSafeInteger(item.amount) || item.amount < 1 || item.amount > 1_000_000_000) fail('Số tiền phải là số nguyên từ 1 đến 1.000.000.000 đồng.');
    if (!memberIds.has(item.payerId)) fail('Người trả tiền không thuộc nhóm.');
    if (!Array.isArray(item.participantIds) || !item.participantIds.length || item.participantIds.length > members.length
      || new Set(item.participantIds).size !== item.participantIds.length
      || item.participantIds.some((participant) => !memberIds.has(participant))) fail('Danh sách người chia tiền không hợp lệ.');
    if (!Object.hasOwn(CATEGORIES, item.category)) fail('Nhóm khoản chi không hợp lệ.');
    return {
      id: expenseId, title: text(item.title, 'Tên khoản chi', 80), amount: item.amount,
      payerId: item.payerId, participantIds: [...item.participantIds], category: item.category,
      date: date(item.date), note: text(item.note ?? '', 'Ghi chú', 300, true),
    };
  });
  return {
    schemaVersion: 1, currency: 'VND', id: id(value.id),
    name: text(value.name, 'Tên nhóm', 60), members, expenses,
  };
}

export function settleLedger(input) {
  const ledger = validateLedger(input);
  const accounts = new Map(ledger.members.map((member) => [member.id, { memberId: member.id, paid: 0, share: 0, balance: 0 }]));
  let total = 0;
  for (const expense of ledger.expenses) {
    total += expense.amount;
    accounts.get(expense.payerId).paid += expense.amount;
    // Chia số nguyên VND; phần dư 1 đồng theo thứ tự ID cố định, không làm thất thoát tiền.
    const participants = [...expense.participantIds].sort();
    const base = Math.floor(expense.amount / participants.length);
    const remainder = expense.amount % participants.length;
    participants.forEach((memberId, index) => {
      accounts.get(memberId).share += base + (index < remainder ? 1 : 0);
    });
  }
  const balances = [...accounts.values()].map((account) => ({ ...account, balance: account.paid - account.share }));
  const creditors = balances.filter((item) => item.balance > 0).map((item) => ({ id: item.memberId, amount: item.balance }));
  const debtors = balances.filter((item) => item.balance < 0).map((item) => ({ id: item.memberId, amount: -item.balance }));
  const transfers = [];
  let creditorIndex = 0;
  for (const debtor of debtors) {
    while (debtor.amount > 0) {
      const creditor = creditors[creditorIndex];
      const amount = Math.min(debtor.amount, creditor.amount);
      transfers.push({ fromId: debtor.id, toId: creditor.id, amount });
      debtor.amount -= amount;
      creditor.amount -= amount;
      if (creditor.amount === 0) creditorIndex += 1;
    }
  }
  return { currency: 'VND', total, expenseCount: ledger.expenses.length, balances, transfers };
}

export function createSampleLedger() {
  const today = new Date();
  const day = (offset) => {
    const value = new Date(today);
    value.setDate(value.getDate() - offset);
    return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(value.getDate()).padStart(2, '0')}`;
  };
  const everyone = ['an', 'binh', 'chi', 'dung'];
  return {
    schemaVersion: 1, currency: 'VND', id: 'dalat', name: 'Đà Lạt, đi thôi!',
    members: [{ id: 'an', name: 'An' }, { id: 'binh', name: 'Bình' }, { id: 'chi', name: 'Chi' }, { id: 'dung', name: 'Dũng' }],
    expenses: [
      { id: 'homestay', title: 'Homestay hai đêm', amount: 1_600_000, payerId: 'an', participantIds: everyone, category: 'stay', date: day(2), note: 'Căn gác nhỏ gần trung tâm' },
      { id: 'car', title: 'Thuê xe máy', amount: 480_000, payerId: 'binh', participantIds: everyone, category: 'transport', date: day(1), note: 'Hai xe, hai ngày' },
      { id: 'dinner', title: 'Lẩu gà lá é', amount: 520_000, payerId: 'chi', participantIds: everyone, category: 'food', date: day(1), note: '' },
      { id: 'coffee', title: 'Cà phê sáng', amount: 240_000, payerId: 'dung', participantIds: everyone, category: 'food', date: day(0), note: 'Một chút bình yên trước khi về' },
    ],
  };
}
