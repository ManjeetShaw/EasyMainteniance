import test from 'node:test';
import assert from 'node:assert/strict';
import { dueRows, capacityList, planAllocation, monthSummary, rateFor } from '../src/services/calc.js';

const flat = { _id: 'F1', maintenanceRates: [{ amount: 1000, effectiveFrom: '2026-01' }, { amount: 1200, effectiveFrom: '2026-04' }] };
const ob = (month, amount) => ({ flat: 'F1', month, amount, kind: 'MAINTENANCE' });
const base = () => ({ settings: { trackingStartMonth: '2026-01', openingBalance: 500 }, flats: [flat], obligations: [ob('2026-01', 1000), ob('2026-02', 1000), ob('2026-03', 1000)], allocations: [], payments: [], expenses: [] });

test('rate is versioned by effective month', () => {
  assert.equal(rateFor(flat, '2026-03'), 1000);
  assert.equal(rateFor(flat, '2026-04'), 1200);
  assert.equal(rateFor(flat, '2025-12'), null);
});

test('spec example: Jan+Feb unpaid, Rs 1500 pays oldest first', () => {
  const d = base(); d.obligations = d.obligations.slice(0, 2);
  const cap = capacityList(d, flat, '2026-02');
  const plan = planAllocation(150000, cap);
  assert.deepEqual(plan.allocations, [{ month: '2026-01', amountP: 100000 }, { month: '2026-02', amountP: 50000 }]);
  assert.equal(plan.unallocatedP, 0);
});

test('overpayment rolls into advance months at the right rate', () => {
  const d = base();
  const cap = capacityList(d, flat, '2026-03');
  const plan = planAllocation(450000, cap); // 3000 dues + 1200 (Apr) + 250 of May
  assert.deepEqual(plan.allocations.map((a) => [a.month, a.amountP]), [['2026-01', 100000], ['2026-02', 100000], ['2026-03', 100000], ['2026-04', 120000], ['2026-05', 30000]]);
});

test('manual allocation overrides order; remainder goes oldest first', () => {
  const d = base();
  const plan = planAllocation(150000, capacityList(d, flat, '2026-03'), [{ month: '2026-03', amount: 1000 }]);
  assert.deepEqual(plan.allocations.map((a) => [a.month, a.amountP]), [['2026-01', 50000], ['2026-03', 100000]]);
  assert.throws(() => planAllocation(100000, capacityList(d, flat, '2026-03'), [{ month: '2026-03', amount: 1500 }]));
  assert.throws(() => planAllocation(100000, capacityList(d, flat, '2026-03'), [{ month: '2026-09', amount: 100 }].concat([{ month: '2025-01', amount: 1 }])));
});

test('dues come from allocations, partial then paid', () => {
  const d = base();
  d.allocations = [{ flat: 'F1', month: '2026-01', amount: 1000, paidOn: new Date('2026-02-10') }, { flat: 'F1', month: '2026-02', amount: 500, paidOn: new Date('2026-02-10') }];
  const rows = dueRows(d, { uptoMonth: '2026-03' });
  assert.deepEqual(rows.map((r) => [r.month, r.status, r.due]), [['2026-01', 'PAID', 0], ['2026-02', 'PARTIAL', 500], ['2026-03', 'UNPAID', 1000]]);
  const asOfJan = dueRows(d, { uptoMonth: '2026-01', asOf: new Date('2026-01-31') });
  assert.equal(asOfJan[0].due, 1000); // payment came later
});

test('opening/closing balance chain', () => {
  const d = base();
  d.payments = [{ amount: 1000, paidOn: new Date('2026-01-05'), month: '2026-01' }, { amount: 2000, paidOn: new Date('2026-02-05'), month: '2026-02' }];
  d.expenses = [{ amount: 300, date: new Date('2026-01-20'), month: '2026-01' }, { amount: 700, date: new Date('2026-02-20'), month: '2026-02' }];
  const jan = monthSummary(d, '2026-01'), feb = monthSummary(d, '2026-02');
  assert.equal(jan.opening, 500); assert.equal(jan.closing, 1200);
  assert.equal(feb.opening, jan.closing); assert.equal(feb.closing, 2500);
});

test('paise arithmetic has no float drift', () => {
  const plan = planAllocation(30000, [{ month: '2026-01', cap: 10010 }, { month: '2026-02', cap: 10010 }, { month: '2026-03', cap: 10010 }]);
  assert.equal(plan.allocations.reduce((s, a) => s + a.amountP, 0), 30000);
});
