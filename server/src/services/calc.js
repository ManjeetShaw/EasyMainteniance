// Pure accounting functions: no database access. Money is handled in integer paise internally.
import { addMonths, monthStart, monthEnd, monthsBetween } from '../utils/months.js';

export const toPaise = (n) => Math.round(Number(n) * 100);
export const fromPaise = (p) => p / 100;

export function rateFor(flat, month) {
  let best = null;
  for (const r of flat.maintenanceRates || []) {
    if (r.effectiveFrom <= month && (!best || r.effectiveFrom > best.effectiveFrom)) best = r;
  }
  return best ? best.amount : null;
}

export const statusOf = (amountP, paidP) => {
  if (amountP === 0) return paidP > 0 ? 'ADVANCE' : 'PAID';
  if (paidP >= amountP) return 'PAID';
  return paidP > 0 ? 'PARTIAL' : 'UNPAID';
};

// One row per (flat, month): obligation vs. active allocations. asOf limits to payments made on/before that date.
export function dueRows(data, { uptoMonth = null, asOf = null, flatId = null } = {}) {
  const rows = new Map();
  const get = (f, m) => {
    const k = `${f}|${m}`;
    let r = rows.get(k);
    if (!r) { r = { flat: f, month: m, amountP: 0, paidP: 0 }; rows.set(k, r); }
    return r;
  };
  for (const o of data.obligations) {
    const f = String(o.flat);
    if (flatId && f !== String(flatId)) continue;
    if (uptoMonth && o.month > uptoMonth) continue;
    get(f, o.month).amountP += toPaise(o.amount);
  }
  for (const a of data.allocations) {
    const f = String(a.flat);
    if (flatId && f !== String(flatId)) continue;
    if (uptoMonth && a.month > uptoMonth) continue;
    if (asOf && new Date(a.paidOn) > asOf) continue;
    get(f, a.month).paidP += toPaise(a.amount);
  }
  return [...rows.values()]
    .map((r) => {
      const dueP = Math.max(r.amountP - r.paidP, 0);
      return { ...r, duePaise: dueP, amount: fromPaise(r.amountP), paid: fromPaise(r.paidP), due: fromPaise(dueP), status: statusOf(r.amountP, r.paidP) };
    })
    .sort((a, b) => (a.month === b.month ? a.flat.localeCompare(b.flat) : a.month.localeCompare(b.month)));
}

// Ordered list of places a payment can go: outstanding months (oldest first), then future months.
export function capacityList(data, flat, cur, maxAdvance = 24) {
  const list = dueRows(data, { uptoMonth: cur, flatId: flat._id })
    .filter((r) => r.duePaise > 0)
    .map((r) => ({ month: r.month, cap: r.duePaise, type: 'DUE' }));
  const start = data.settings?.trackingStartMonth;
  const used = new Map();
  for (const a of data.allocations) {
    if (String(a.flat) === String(flat._id) && a.month > cur) used.set(a.month, (used.get(a.month) || 0) + toPaise(a.amount));
  }
  let m = addMonths(cur, 1);
  if (start && start > m) m = start;
  for (let i = 0; i < maxAdvance; i++, m = addMonths(m, 1)) {
    const rate = rateFor(flat, m);
    if (rate == null) continue;
    const cap = toPaise(rate) - (used.get(m) || 0);
    if (cap > 0) list.push({ month: m, cap, type: 'ADVANCE' });
  }
  return list;
}

// manual: [{month, amount}] chosen by admin. Remainder is auto-allocated oldest-first, then to future months.
export function planAllocation(amountP, list, manual = []) {
  const caps = new Map(list.map((x) => [x.month, x.cap]));
  const out = new Map();
  let left = amountP;
  let manualTotal = 0;
  for (const m of manual) {
    const p = toPaise(m.amount);
    if (!(p > 0)) throw new Error(`Invalid allocation amount for ${m.month}`);
    if (!caps.has(m.month)) throw new Error(`${m.month} cannot receive a payment (no amount due or not in the allocatable range)`);
    if (p > caps.get(m.month)) throw new Error(`Allocation for ${m.month} exceeds what is due (${fromPaise(caps.get(m.month))})`);
    caps.set(m.month, caps.get(m.month) - p);
    out.set(m.month, (out.get(m.month) || 0) + p);
    manualTotal += p;
  }
  if (manualTotal > amountP) throw new Error('Allocations exceed the payment amount');
  left -= manualTotal;
  for (const x of list) {
    if (left <= 0) break;
    const take = Math.min(left, caps.get(x.month));
    if (take > 0) { out.set(x.month, (out.get(x.month) || 0) + take); left -= take; }
  }
  const allocations = [...out.entries()].map(([month, p]) => ({ month, amountP: p })).sort((a, b) => a.month.localeCompare(b.month));
  return { allocations, unallocatedP: left };
}

const sumP = (arr) => arr.reduce((s, x) => s + toPaise(x.amount), 0);

export function monthSummary(data, month) {
  const ms = monthStart(month);
  const me = monthEnd(month);
  const pays = data.payments;
  const exps = data.expenses;
  const openingP = toPaise(data.settings?.openingBalance || 0)
    + sumP(pays.filter((p) => new Date(p.paidOn) < ms)) - sumP(exps.filter((e) => new Date(e.date) < ms));
  const collectedP = sumP(pays.filter((p) => p.month === month));
  const expensesP = sumP(exps.filter((e) => e.month === month));
  const expectedP = sumP(data.obligations.filter((o) => o.month === month && o.kind === 'MAINTENANCE'));
  const rows = dueRows(data, { uptoMonth: month, asOf: me });
  const outstandingP = rows.reduce((s, r) => s + r.duePaise, 0);
  const prev = addMonths(month, -1);
  const prevOutstandingP = dueRows(data, { uptoMonth: prev, asOf: monthEnd(prev) }).reduce((s, r) => s + r.duePaise, 0);
  const mine = rows.filter((r) => r.month === month && r.amountP > 0);
  return {
    month,
    opening: fromPaise(openingP),
    collected: fromPaise(collectedP),
    expenses: fromPaise(expensesP),
    closing: fromPaise(openingP + collectedP - expensesP),
    expected: fromPaise(expectedP),
    outstanding: fromPaise(outstandingP),
    previousOutstanding: fromPaise(prevOutstandingP),
    paidCount: mine.filter((r) => r.status === 'PAID').length,
    partialCount: mine.filter((r) => r.status === 'PARTIAL').length,
    unpaidCount: mine.filter((r) => r.status === 'UNPAID').length,
  };
}

export const yearSummary = (data, year) =>
  monthsBetween(`${year}-01`, `${year}-12`).map((m) => monthSummary(data, m));

export function communityBalance(data) {
  return fromPaise(toPaise(data.settings?.openingBalance || 0) + sumP(data.payments) - sumP(data.expenses));
}

// Year view for one flat, built purely from obligations + allocations.
export function flatYear(data, flat, year, cur) {
  const rows = dueRows(data, { flatId: flat._id });
  const byMonth = new Map(rows.map((r) => [r.month, r]));
  const months = monthsBetween(`${year}-01`, `${year}-12`).map((m) => {
    const r = byMonth.get(m);
    if (r) return { month: m, maintenance: r.amount, paid: r.paid, due: m <= cur ? r.due : 0, status: m > cur && r.amountP === 0 ? 'ADVANCE' : r.status };
    const rate = rateFor(flat, m);
    return { month: m, maintenance: m > cur ? (rate ?? 0) : 0, paid: 0, due: 0, status: m > cur ? 'UPCOMING' : 'NOT_APPLICABLE' };
  });
  const yEnd = monthEnd(`${year}-12`);
  const carried = dueRows(data, { flatId: flat._id, uptoMonth: `${Number(year) - 1}-12`, asOf: monthEnd(`${Number(year) - 1}-12`) })
    .reduce((s, r) => s + r.duePaise, 0);
  const advance = rows.filter((r) => r.month > cur).reduce((s, r) => s + r.paidP, 0);
  const outstandingNow = rows.filter((r) => r.month <= cur).reduce((s, r) => s + r.duePaise, 0);
  const inYear = months.filter((x) => x.month <= cur);
  return {
    year: Number(year), months,
    summary: {
      charged: inYear.reduce((s, x) => s + x.maintenance, 0),
      paid: months.reduce((s, x) => s + x.paid, 0),
      dueInYear: inYear.reduce((s, x) => s + x.due, 0),
      carriedForward: fromPaise(carried),
      advancePaid: fromPaise(advance),
      totalOutstanding: fromPaise(outstandingNow),
    },
    _yEnd: yEnd,
  };
}
