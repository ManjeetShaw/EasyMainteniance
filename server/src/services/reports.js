import Resident from '../models/Resident.js';
import Flat from '../models/Flat.js';
import { Payment, Expense } from '../models/ledger.js';
import { loadData, ensureObligations } from './ledger.js';
import { dueRows, monthSummary, yearSummary, toPaise, fromPaise } from './calc.js';
import { monthLabel, monthStart, monthEnd, currentMonth, parseDate, dateToMonth, isMonth, addMonths } from '../utils/months.js';
import { httpError } from '../utils/http.js';

const money = { type: 'money' };
const fmtDate = (d) => new Date(d).toISOString().slice(0, 10);

export async function flatDirectory() {
  const flats = await Flat.find().lean();
  const residents = await Resident.find({ isCurrent: true }).lean();
  const byFlat = new Map(residents.map((r) => [String(r.flat), r]));
  return new Map(flats.map((f) => [String(f._id), { ...f, resident: byFlat.get(String(f._id)) || null }]));
}
const natural = (a, b) => String(a).localeCompare(String(b), undefined, { numeric: true });

function range(q) {
  const from = parseDate(q.from), to = parseDate(q.to);
  if (!from || !to || from > to) throw httpError(400, 'Provide a valid from and to date (YYYY-MM-DD)');
  return { from, to, label: `${q.from} to ${q.to}` };
}

export async function buildReport(type, q) {
  await ensureObligations();
  const data = await loadData();
  const dir = await flatDirectory();
  const flatNo = (id) => dir.get(String(id))?.flatNumber ?? '-';
  const resName = (id) => dir.get(String(id))?.resident?.name ?? '-';

  if (type === 'monthly') {
    if (!isMonth(q.month)) throw httpError(400, 'month must be YYYY-MM');
    const s = monthSummary(data, q.month);
    const pays = (await Payment.find({ month: q.month, status: 'ACTIVE' }).sort({ paidOn: 1 }).lean());
    const exps = (await Expense.find({ month: q.month, status: 'ACTIVE' }).sort({ date: 1 }).lean());
    return {
      title: `Monthly Financial Statement`, subtitle: monthLabel(q.month),
      sections: [
        { heading: 'Summary', columns: [{ key: 'item', label: 'Item' }, { key: 'amount', label: 'Amount', ...money }], rows: [
          { item: 'Opening balance', amount: s.opening }, { item: 'Expected maintenance', amount: s.expected }, { item: 'Total collected', amount: s.collected },
          { item: 'Total expenses', amount: s.expenses }, { item: 'Closing balance', amount: s.closing }, { item: 'Outstanding dues at month end', amount: s.outstanding }] },
        { heading: 'Collections', columns: [{ key: 'txn', label: 'Txn ID' }, { key: 'date', label: 'Date' }, { key: 'flat', label: 'Flat' }, { key: 'resident', label: 'Resident' }, { key: 'method', label: 'Method' }, { key: 'amount', label: 'Amount', ...money }],
          rows: pays.map((p) => ({ txn: p.txnId, date: fmtDate(p.paidOn), flat: flatNo(p.flat), resident: p.residentName || '-', method: p.method, amount: p.amount })), total: { resident: 'Total', amount: s.collected } },
        { heading: 'Expenses', columns: [{ key: 'id', label: 'Expense ID' }, { key: 'date', label: 'Date' }, { key: 'category', label: 'Category' }, { key: 'description', label: 'Description' }, { key: 'amount', label: 'Amount', ...money }],
          rows: exps.map((e) => ({ id: e.expenseId, date: fmtDate(e.date), category: e.categoryName, description: e.description, amount: e.amount })), total: { description: 'Total', amount: s.expenses } },
      ],
    };
  }

  if (type === 'yearly') {
    const y = Number(q.year);
    if (!(y > 1999 && y < 2200)) throw httpError(400, 'year is required');
    const rows = yearSummary(data, y);
    const exps = await Expense.find({ status: 'ACTIVE', date: { $gte: monthStart(`${y}-01`), $lte: monthEnd(`${y}-12`) } }).lean();
    const cats = new Map();
    exps.forEach((e) => cats.set(e.categoryName, (cats.get(e.categoryName) || 0) + toPaise(e.amount)));
    return {
      title: 'Yearly Financial Statement', subtitle: String(y),
      sections: [
        { heading: 'Month by month', columns: [{ key: 'month', label: 'Month' }, { key: 'opening', label: 'Opening', ...money }, { key: 'expected', label: 'Expected', ...money }, { key: 'collected', label: 'Collected', ...money }, { key: 'expenses', label: 'Expenses', ...money }, { key: 'closing', label: 'Closing', ...money }, { key: 'outstanding', label: 'Outstanding', ...money }],
          rows: rows.map((r) => ({ ...r, month: monthLabel(r.month) })),
          total: { month: 'Year total', expected: sum(rows, 'expected'), collected: sum(rows, 'collected'), expenses: sum(rows, 'expenses') } },
        { heading: 'Expenses by category', columns: [{ key: 'category', label: 'Category' }, { key: 'amount', label: 'Amount', ...money }],
          rows: [...cats.entries()].map(([category, p]) => ({ category, amount: fromPaise(p) })) },
      ],
    };
  }

  if (type === 'collection') {
    const r = range(q);
    const pays = await Payment.find({ status: 'ACTIVE', paidOn: { $gte: r.from, $lte: r.to } }).sort({ paidOn: 1 }).lean();
    return { title: 'Total Collection Report', subtitle: r.label, sections: [{ columns: [{ key: 'txn', label: 'Txn ID' }, { key: 'date', label: 'Date' }, { key: 'flat', label: 'Flat' }, { key: 'resident', label: 'Resident' }, { key: 'method', label: 'Method' }, { key: 'reference', label: 'Reference' }, { key: 'amount', label: 'Amount', ...money }],
      rows: pays.map((p) => ({ txn: p.txnId, date: fmtDate(p.paidOn), flat: flatNo(p.flat), resident: p.residentName || '-', method: p.method, reference: p.reference || '', amount: p.amount })), total: { resident: 'Total', amount: fromPaise(pays.reduce((s, p) => s + toPaise(p.amount), 0)) } }] };
  }

  if (type === 'expense') {
    const r = range(q);
    const exps = await Expense.find({ status: 'ACTIVE', date: { $gte: r.from, $lte: r.to } }).sort({ date: 1 }).lean();
    return { title: 'Total Expense Report', subtitle: r.label, sections: [{ columns: [{ key: 'id', label: 'Expense ID' }, { key: 'date', label: 'Date' }, { key: 'category', label: 'Category' }, { key: 'description', label: 'Description' }, { key: 'vendor', label: 'Vendor' }, { key: 'amount', label: 'Amount', ...money }],
      rows: exps.map((e) => ({ id: e.expenseId, date: fmtDate(e.date), category: e.categoryName, description: e.description, vendor: e.vendor || '', amount: e.amount })), total: { description: 'Total', amount: fromPaise(exps.reduce((s, e) => s + toPaise(e.amount), 0)) } }] };
  }

  if (type === 'category') {
    const r = range(q);
    const exps = await Expense.find({ status: 'ACTIVE', date: { $gte: r.from, $lte: r.to } }).lean();
    const cats = new Map();
    exps.forEach((e) => cats.set(e.categoryName, (cats.get(e.categoryName) || 0) + toPaise(e.amount)));
    const total = [...cats.values()].reduce((a, b) => a + b, 0);
    return { title: 'Expense Category Report', subtitle: r.label, sections: [{ columns: [{ key: 'category', label: 'Category' }, { key: 'amount', label: 'Amount', ...money }, { key: 'share', label: 'Share %' }],
      rows: [...cats.entries()].sort((a, b) => b[1] - a[1]).map(([category, p]) => ({ category, amount: fromPaise(p), share: total ? `${((p / total) * 100).toFixed(1)}%` : '0%' })), total: { category: 'Total', amount: fromPaise(total) } }] };
  }

  if (type === 'resident-wise') {
    const r = range(q);
    const fromM = dateToMonth(r.from), toM = dateToMonth(r.to);
    const pays = await Payment.find({ status: 'ACTIVE', paidOn: { $gte: r.from, $lte: r.to } }).lean();
    const received = new Map();
    pays.forEach((p) => received.set(String(p.flat), (received.get(String(p.flat)) || 0) + toPaise(p.amount)));
    const rows = dueRows(data, { uptoMonth: toM }).filter((x) => x.month >= fromM);
    const now = dueRows(data, { uptoMonth: currentMonth() });
    const out = [...dir.values()].sort((a, b) => natural(a.flatNumber, b.flatNumber)).map((f) => {
      const id = String(f._id);
      const mine = rows.filter((x) => x.flat === id);
      return { flat: f.flatNumber, resident: f.resident?.name || '-', charged: fromPaise(mine.reduce((s, x) => s + x.amountP, 0)), paidForPeriod: fromPaise(mine.reduce((s, x) => s + x.paidP, 0)), received: fromPaise(received.get(id) || 0), outstandingNow: fromPaise(now.filter((x) => x.flat === id).reduce((s, x) => s + x.duePaise, 0)) };
    });
    return { title: 'Resident-wise Payment Report', subtitle: r.label, sections: [{ columns: [{ key: 'flat', label: 'Flat' }, { key: 'resident', label: 'Resident' }, { key: 'charged', label: 'Charged', ...money }, { key: 'paidForPeriod', label: 'Paid for period', ...money }, { key: 'received', label: 'Received in period', ...money }, { key: 'outstandingNow', label: 'Outstanding now', ...money }], rows: out,
      total: { resident: 'Total', charged: sum(out, 'charged'), paidForPeriod: sum(out, 'paidForPeriod'), received: sum(out, 'received'), outstandingNow: sum(out, 'outstandingNow') } }] };
  }

  if (type === 'outstanding') {
    const pending = dueRows(data, { uptoMonth: currentMonth() }).filter((x) => x.duePaise > 0);
    const byFlat = new Map();
    pending.forEach((x) => { (byFlat.get(x.flat) || byFlat.set(x.flat, []).get(x.flat)).push(x); });
    const rows = [...byFlat.entries()].map(([id, list]) => ({ flat: flatNo(id), resident: resName(id), months: list.map((x) => `${monthLabel(x.month)} (${x.due})`).join(', '), count: list.length, total: fromPaise(list.reduce((s, x) => s + x.duePaise, 0)) })).sort((a, b) => natural(a.flat, b.flat));
    return { title: 'Outstanding Dues Report', subtitle: `As of ${new Date().toISOString().slice(0, 10)}`, sections: [{ columns: [{ key: 'flat', label: 'Flat' }, { key: 'resident', label: 'Resident' }, { key: 'months', label: 'Pending months (due)' }, { key: 'count', label: 'Months' }, { key: 'total', label: 'Total due', ...money }], rows, total: { resident: 'Total', total: sum(rows, 'total') } }] };
  }
  throw httpError(404, 'Unknown report');
}

const sum = (rows, k) => fromPaise(rows.reduce((s, r) => s + toPaise(r[k] || 0), 0));
export { sum as sumColumn };
