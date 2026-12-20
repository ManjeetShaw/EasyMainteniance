import assert from 'node:assert/strict';
import mongoose from 'mongoose';
process.env.JWT_SECRET = 'x'.repeat(40);
const URI = process.env.TEST_MONGO_URI;
await mongoose.connect(URI);
await mongoose.connection.dropDatabase();
const { default: app } = await import('../src/app.js');
const { default: User } = await import('../src/models/User.js');
const { ensureDefaults } = await import('../src/services/ledger.js');
const { detectTransactions } = await import('../src/utils/tx.js');
console.log('transactions on:', await detectTransactions());
await ensureDefaults();
await User.create({ name: 'Admin', email: 'admin@t.in', role: 'ADMIN', passwordHash: await User.hash('Admin@12345') });
const srv = app.listen(0); const base = `http://localhost:${srv.address().port}/api`;
const call = async (method, path, body, token) => {
  const r = await fetch(base + path, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const ct = r.headers.get('content-type') || '';
  return { status: r.status, body: ct.includes('json') ? await r.json() : Buffer.from(await r.arrayBuffer()) };
};
const ok = (cond, msg) => { assert.ok(cond, msg); console.log('  ok -', msg); };
let t = (await call('POST', '/auth/login', { email: 'admin@t.in', password: 'Admin@12345' })).body.token;
ok(t, 'admin login');

ok((await call('POST', '/payments', { flatId: 'x', amount: 5, paidOn: '2026-12-01' }, t)).status !== 201, 'payment blocked before start month set');
ok((await call('PUT', '/settings', { trackingStartMonth: '2026-10', openingBalance: 5000 }, t)).status === 200, 'settings saved');
const imp = await call('POST', '/residents/import', { rows: [
  { flatNumber: '101', name: 'Anil Das', phone: '9000000001', email: 'anil@t.in', monthlyAmount: 1000, occupancyStatus: 'OWNER_OCCUPIED' },
  { flatNumber: '102', name: 'Bina Roy', phone: '9000000002', monthlyAmount: 1500, openingDue: 500 },
  { flatNumber: '103', name: 'Chitra Sen', phone: '9000000003', monthlyAmount: 800, occupancyStatus: 'TENANT' },
  { flatNumber: '101', name: 'Dup', phone: '1', monthlyAmount: 1 } ] }, t);
ok(imp.body.created.length === 3 && imp.body.errors.length === 1, 'import 3 flats, duplicate flat rejected');
const list = (await call('GET', '/residents', null, t)).body;
const F = Object.fromEntries(list.map((x) => [x.flatNumber, x]));
ok(F['101'].outstanding === 3000 && F['102'].outstanding === 4500 + 500 && F['103'].outstanding === 2400, `outstanding from obligations: 3000 / 5000 (incl. old 500) / 2400 -> ${list.map((x) => x.outstanding)}`);

const pay = (flat, amount, extra = {}) => call('POST', '/payments', { flatId: F[flat].flatId, amount, paidOn: '2026-12-10', method: 'UPI', ...extra }, t);
let p1 = await pay('101', 1500, { idempotencyKey: 'k1' });
ok(p1.status === 201 && JSON.stringify(p1.body.allocations) === JSON.stringify([{ month: '2026-10', amount: 1000 }, { month: '2026-11', amount: 500 }]), 'Rs1500 -> Oct paid, Nov partial (spec example)');
const dup = await pay('101', 1500, { idempotencyKey: 'k1' });
ok(dup.body.duplicate === true && dup.body.payment._id === p1.body.payment._id, 'duplicate idempotency key not processed twice');
let after = (await call('GET', '/flats/' + F['101'].flatId + '/profile?year=2026', null, t)).body;
ok(after.summary.totalOutstanding === 1500, 'remaining due 1500');
const p2 = await pay('101', 2000);
ok(JSON.stringify(p2.body.allocations) === JSON.stringify([{ month: '2026-11', amount: 500 }, { month: '2026-12', amount: 1000 }, { month: '2027-01', amount: 500 }]), 'overpayment -> oldest dues first, rest as advance for Jan');
after = (await call('GET', '/flats/' + F['101'].flatId + '/profile?year=2026', null, t)).body;
ok(after.summary.totalOutstanding === 0 && after.summary.advancePaid === 500, 'outstanding 0, advance 500');
const rev = await call('POST', `/payments/${p1.body.payment._id}/reverse`, { reason: 'Cheque bounced' }, t);
ok(rev.status === 200, 'payment reversed');
ok((await call('POST', `/payments/${p1.body.payment._id}/reverse`, { reason: 'again' }, t)).status === 409, 'cannot reverse twice');
after = (await call('GET', '/flats/' + F['101'].flatId + '/profile?year=2026', null, t)).body;
ok(after.summary.totalOutstanding === 1500 && after.payments.find((x) => x.id === p1.body.payment._id).status === 'REVERSED', 'dues recomputed after reversal (Oct 1000 + Nov 500 due again) and record kept as REVERSED');
const re = await call('POST', `/payments/${p2.body.payment._id}/reallocate`, { reason: 'Admin choice', allocations: [{ month: '2026-10', amount: 1000 }] }, t);
ok(re.status === 200 && re.body.allocations.some((a) => a.month === '2026-10' && a.amount === 1000), 'manual reallocation to oldest month');
ok((await call('POST', `/payments/${p2.body.payment._id}/reallocate`, { reason: 'bad', allocations: [{ month: '2026-12', amount: 99999 }] }, t)).status === 400, 'over-allocation rejected');

const cats = (await call('GET', '/categories', null, t)).body;
ok(cats.length >= 8, 'default categories present');
const ex = await call('POST', '/expenses', { categoryId: cats[0]._id, description: 'Dec electricity', amount: 1800, date: '2026-12-05' }, t);
ok(ex.status === 201 && ex.body.expenseId.startsWith('EXP-2026'), 'expense recorded with ID');
const reg = (await call('GET', '/registers/2026-12', null, t)).body;
const s = reg.summary;
ok(s.closing === s.opening + s.collected - s.expenses, `closing = opening + collected - expenses (${s.opening}+${s.collected}-${s.expenses}=${s.closing})`);
const nov = (await call('GET', '/registers/2026-11', null, t)).body.summary;
ok(nov.closing === s.opening, 'December opening = November closing');

// concurrency: 6 parallel payments to the same flat must never over-allocate
const par = await Promise.all(Array.from({ length: 6 }, (_, i) => pay('103', 1000, { idempotencyKey: 'par' + i })));
ok(par.every((x) => x.status === 201), 'parallel payments all accepted (' + par.map((x) => x.status) + ')');
const prof = (await call('GET', '/flats/' + F['103'].flatId + '/profile?year=2026', null, t)).body;
ok(prof.months.every((m) => m.paid <= m.maintenance + 0.001 || m.status === 'ADVANCE'), 'no month over-allocated after concurrent payments');
const profNext = (await call('GET', '/flats/' + F['103'].flatId + '/profile?year=2027', null, t)).body;
ok(prof.summary.totalOutstanding === 0 && profNext.summary.advancePaid === 3600 && profNext.months.slice(0,4).every(m=>m.paid<=800), `6000 paid vs 2400 due -> 3600 advance spread at Rs800/month`);

// resident security
ok((await call('POST', `/residents/${F['101'].residentId}/account`, { password: 'Resident@123' }, t)).status === 200, 'resident login created');
const rt = (await call('POST', '/auth/login', { email: 'anil@t.in', password: 'Resident@123' })).body.token;
ok((await call('GET', '/flats/' + F['101'].flatId + '/profile', null, rt)).status === 200, 'resident sees own profile');
ok((await call('GET', '/flats/' + F['102'].flatId + '/profile', null, rt)).status === 403, 'resident blocked from another flat');
ok((await call('POST', '/payments', { flatId: F['101'].flatId, amount: 10, paidOn: '2026-12-10' }, rt)).status === 403, 'resident cannot record payments');
ok((await call('GET', '/dues', null, rt)).status === 403 && (await call('GET', '/reports/outstanding', null, rt)).status === 403, 'resident blocked from dues and private reports');
ok((await call('GET', '/me/summary', null, rt)).body.flatNumber === '101', 'resident summary works');

// pages
ok((await call('GET', '/dashboard', null, t)).body.totalFlats === 3, 'dashboard');
const yr = (await call('GET', '/ledger/year/2026', null, t)).body;
ok(yr.months.length === 12 && yr.years.includes(2026), 'year ledger has 12 months');
ok((await call('GET', '/notices/monthly/2026-12', null, rt)).status === 404, 'unpublished notice hidden from resident');
ok((await call('POST', '/notices/monthly/2026-12/publish', { showFlatWise: false }, t)).status === 200, 'notice published');
const rn = (await call('GET', '/notices/monthly/2026-12', null, rt)).body;
ok(rn.data.collections === null && rn.data.dues === null, 'totals-only notice hides flat-wise data');
await pay('102', 700);
ok((await call('GET', '/notices/monthly/2026-12', null, t)).body.updatedSincePublish === true, 'notice flagged "updated" after a later payment');
ok((await call('POST', '/notices', { title: 'Water tank cleaning', message: 'Sunday 8am', publish: true }, t)).status === 201, 'general notice posted');
ok((await call('GET', '/notifications', null, rt)).body.unread > 0, 'resident has in-app notifications');
for (const [path, type] of [['/reports/monthly?month=2026-12&format=pdf', 'pdf'], ['/reports/monthly?month=2026-12&format=xlsx', 'xlsx'], ['/reports/outstanding?format=pdf', 'pdf'], ['/reports/resident-wise?from=2026-10-01&to=2026-12-31&format=xlsx', 'xlsx'], ['/reports/yearly?year=2026&format=pdf', 'pdf'], ['/reports/collection?from=2026-10-01&to=2026-12-31', 'json'], ['/reports/expense?from=2026-10-01&to=2026-12-31', 'json'], ['/reports/category?from=2026-10-01&to=2026-12-31', 'json']]) {
  const r = await call('GET', path, null, t);
  ok(r.status === 200 && (type === 'json' ? r.body.sections : r.body.length > 500), `report ${path.split('?')[0]} (${type})`);
}
const st = await call('GET', `/flats/${F['101'].flatId}/statement?year=2026`, null, rt);
ok(st.status === 200 && st.body.slice(0, 4).toString() === '%PDF', 'resident downloads own PDF statement');
const audit = (await call('GET', '/audit', null, t)).body;
ok(audit.some((a) => a.action === 'PAYMENT_REVERSED' && a.reason === 'Cheque bounced'), 'audit trail has reversal with reason');
ok((await call('PUT', '/settings', { trackingStartMonth: '2026-09' }, t)).status === 409, 'start month locked once data exists');
console.log('\nALL INTEGRATION CHECKS PASSED');
srv.close(); await mongoose.disconnect();
