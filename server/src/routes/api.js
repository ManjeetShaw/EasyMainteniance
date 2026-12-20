import { Router } from 'express';
import path from 'node:path';
import crypto from 'node:crypto';
import multer from 'multer';
import Flat from '../models/Flat.js';
import Resident from '../models/Resident.js';
import User from '../models/User.js';
import Settings from '../models/Settings.js';
import Notification from '../models/Notification.js';
import AuditLog from '../models/AuditLog.js';
import { Obligation, Payment, Allocation, Expense, ExpenseCategory, Notice } from '../models/ledger.js';
import { protect, adminOnly, ownFlatOrAdmin } from '../middleware/auth.js';
import { wrap, httpError } from '../utils/http.js';
import { runTx } from '../utils/tx.js';
import { isMonth, currentMonth, addMonths, monthsBetween, monthLabel, monthStart, monthEnd, parseDate, today } from '../utils/months.js';
import { dueRows, monthSummary, yearSummary, communityBalance, flatYear, rateFor, toPaise, fromPaise } from '../services/calc.js';
import { loadData, ensureObligations, createPayment, reversePayment, reallocatePayment, createExpense, updateExpense, reverseExpense, notify, writeAudit } from '../services/ledger.js';
import { buildReport, flatDirectory } from '../services/reports.js';
import { sendReport } from '../services/export.js';

const r = Router();
r.use(protect);
const natural = (a, b) => String(a).localeCompare(String(b), undefined, { numeric: true });
const str = (v) => (typeof v === 'string' ? v.trim() : '');

// ---------- Settings ----------
r.get('/settings', wrap(async (req, res) => res.json(await Settings.findOne({ key: 'community' }).lean())));
r.put('/settings', adminOnly, wrap(async (req, res) => {
  const s = await Settings.findOne({ key: 'community' });
  const before = s.toObject();
  const { communityName, trackingStartMonth, openingBalance, noticeShowsFlatWise } = req.body;
  if (communityName !== undefined) s.communityName = str(communityName) || s.communityName;
  if (noticeShowsFlatWise !== undefined) s.noticeShowsFlatWise = Boolean(noticeShowsFlatWise);
  if (openingBalance !== undefined) {
    if (!Number.isFinite(Number(openingBalance))) throw httpError(400, 'Opening balance must be a number');
    s.openingBalance = fromPaise(toPaise(openingBalance));
  }
  if (trackingStartMonth !== undefined && trackingStartMonth !== s.trackingStartMonth) {
    if (!isMonth(trackingStartMonth)) throw httpError(400, 'Start month must be YYYY-MM');
    if (await Obligation.countDocuments() || await Payment.countDocuments()) throw httpError(409, 'Start month cannot change after obligations or payments exist');
    s.trackingStartMonth = trackingStartMonth;
  }
  await s.save();
  await writeAudit(req.user._id, req.ip, { action: 'SETTINGS_CHANGED', entityType: 'Settings', entityId: s._id, before, after: s.toObject() });
  await ensureObligations();
  res.json(s);
}));

// ---------- Residents / flats ----------
async function addResident(input, session = null) {
  const flatNumber = str(input.flatNumber), name = str(input.name), phone = str(input.phone);
  if (!flatNumber || !name || !phone) throw httpError(400, 'Flat number, name and contact number are required');
  const amount = Number(input.monthlyAmount);
  if (!Number.isFinite(amount) || amount < 0) throw httpError(400, 'Monthly maintenance must be a valid amount');
  const settings = await Settings.findOne({ key: 'community' }).session(session).lean();
  const effectiveFrom = input.effectiveFrom || settings?.trackingStartMonth || currentMonth();
  if (!isMonth(effectiveFrom)) throw httpError(400, 'Effective-from must be YYYY-MM');
  const occupancy = input.occupancyStatus || 'OWNER_OCCUPIED';
  if (!['OWNER_OCCUPIED', 'TENANT', 'VACANT'].includes(occupancy)) throw httpError(400, 'Invalid occupancy status');
  const [flat] = await Flat.create([{ flatNumber, occupancyStatus: occupancy, maintenanceRates: [{ amount: fromPaise(toPaise(amount)), effectiveFrom }], openingDue: Number(input.openingDue) > 0 ? fromPaise(toPaise(input.openingDue)) : 0 }], { session });
  const [resident] = await Resident.create([{ flat: flat._id, name, phone, email: str(input.email) || undefined }], { session });
  return { flat, resident };
}

r.get('/residents', adminOnly, wrap(async (req, res) => {
  await ensureObligations();
  const data = await loadData();
  const cur = currentMonth();
  const residents = await Resident.find({ isCurrent: true }).lean();
  const rows = dueRows(data, { uptoMonth: cur });
  const q = str(req.query.search).toLowerCase();
  const wanted = str(req.query.status).toUpperCase();
  const fmap = new Map(data.flats.map((f) => [String(f._id), f]));
  let out = residents.map((x) => {
    const f = fmap.get(String(x.flat));
    const mine = rows.filter((d) => d.flat === String(x.flat));
    const thisMonth = mine.find((d) => d.month === cur && d.amountP > 0);
    return { residentId: x._id, flatId: f._id, flatNumber: f.flatNumber, name: x.name, phone: x.phone, email: x.email, occupancyStatus: f.occupancyStatus, accountStatus: x.accountStatus, hasLogin: Boolean(x.user),
      monthlyAmount: rateFor(f, cur) ?? f.maintenanceRates.at(-1)?.amount ?? 0, outstanding: fromPaise(mine.reduce((s, d) => s + d.duePaise, 0)), currentStatus: thisMonth?.status || 'NA' };
  });
  if (q) out = out.filter((x) => x.name.toLowerCase().includes(q) || x.flatNumber.toLowerCase().includes(q));
  if (['PAID', 'PARTIAL', 'UNPAID'].includes(wanted)) out = out.filter((x) => x.currentStatus === wanted);
  res.json(out.sort((a, b) => natural(a.flatNumber, b.flatNumber)));
}));

r.post('/residents', adminOnly, wrap(async (req, res) => {
  const out = await runTx((session) => addResident(req.body, session));
  await writeAudit(req.user._id, req.ip, { action: 'RESIDENT_CREATED', entityType: 'Flat', entityId: out.flat._id, after: { flat: out.flat.flatNumber, name: out.resident.name } });
  await ensureObligations();
  res.status(201).json(out);
}));

r.post('/residents/import', adminOnly, wrap(async (req, res) => {
  const rows = Array.isArray(req.body.rows) ? req.body.rows : [];
  if (!rows.length || rows.length > 200) throw httpError(400, 'Send between 1 and 200 rows');
  const created = [], errors = [];
  for (const [i, row] of rows.entries()) {
    try { const o = await runTx((s) => addResident(row, s)); created.push(o.flat.flatNumber); }
    catch (e) { errors.push({ row: i + 1, flat: row.flatNumber, message: e.code === 11000 ? 'Flat already exists' : e.message }); }
  }
  await writeAudit(req.user._id, req.ip, { action: 'RESIDENTS_IMPORTED', after: { created: created.length, failed: errors.length } });
  await ensureObligations();
  res.json({ created, errors });
}));

r.put('/residents/:id', adminOnly, wrap(async (req, res) => {
  const x = await Resident.findById(req.params.id);
  if (!x) throw httpError(404, 'Resident not found');
  const before = x.toObject();
  if (req.body.name !== undefined) x.name = str(req.body.name) || x.name;
  if (req.body.phone !== undefined) x.phone = str(req.body.phone) || x.phone;
  if (req.body.email !== undefined) x.email = str(req.body.email).toLowerCase() || undefined;
  if (req.body.accountStatus && ['ACTIVE', 'INACTIVE'].includes(req.body.accountStatus)) {
    x.accountStatus = req.body.accountStatus;
    if (x.user) await User.updateOne({ _id: x.user }, { isActive: x.accountStatus === 'ACTIVE' });
  }
  await x.save();
  if (req.body.occupancyStatus) {
    if (!['OWNER_OCCUPIED', 'TENANT', 'VACANT'].includes(req.body.occupancyStatus)) throw httpError(400, 'Invalid occupancy status');
    await Flat.updateOne({ _id: x.flat }, { occupancyStatus: req.body.occupancyStatus });
  }
  await writeAudit(req.user._id, req.ip, { action: 'RESIDENT_UPDATED', entityType: 'Resident', entityId: x._id, before: { name: before.name, phone: before.phone, email: before.email, accountStatus: before.accountStatus }, after: { name: x.name, phone: x.phone, email: x.email, accountStatus: x.accountStatus } });
  res.json(x);
}));

r.post('/residents/:id/account', adminOnly, wrap(async (req, res) => {
  const x = await Resident.findById(req.params.id);
  if (!x) throw httpError(404, 'Resident not found');
  const password = str(req.body.password);
  if (password.length < 8) throw httpError(400, 'Password must be at least 8 characters');
  const email = str(req.body.email).toLowerCase() || x.email;
  if (!email) throw httpError(400, 'An email address is needed for the login');
  let user = x.user ? await User.findById(x.user) : null;
  if (user) { user.passwordHash = await User.hash(password); user.mustChangePassword = true; user.isActive = true; await user.save(); }
  else {
    user = await User.create({ name: x.name, email, role: 'RESIDENT', flat: x.flat, passwordHash: await User.hash(password), mustChangePassword: true });
    x.user = user._id; x.email = email; await x.save();
  }
  await writeAudit(req.user._id, req.ip, { action: 'RESIDENT_ACCOUNT_SET', entityType: 'User', entityId: user._id });
  res.json({ email: user.email, message: 'Login ready. The resident must change the password on first sign-in.' });
}));

r.post('/flats/:flatId/change-holder', adminOnly, wrap(async (req, res) => {
  const flat = await Flat.findById(req.params.flatId);
  if (!flat) throw httpError(404, 'Flat not found');
  const name = str(req.body.name), phone = str(req.body.phone);
  if (!name || !phone) throw httpError(400, 'Name and contact number are required');
  const out = await runTx(async (session) => {
    const old = await Resident.findOne({ flat: flat._id, isCurrent: true }).session(session);
    if (old) { old.isCurrent = false; old.accountStatus = 'INACTIVE'; await old.save({ session }); if (old.user) await User.updateOne({ _id: old.user }, { isActive: false }, { session }); }
    const [nr] = await Resident.create([{ flat: flat._id, name, phone, email: str(req.body.email) || undefined }], { session });
    if (req.body.occupancyStatus) { flat.occupancyStatus = req.body.occupancyStatus; await flat.save({ session }); }
    return nr;
  });
  await writeAudit(req.user._id, req.ip, { action: 'HOLDER_CHANGED', entityType: 'Flat', entityId: flat._id, after: { name } });
  res.status(201).json(out);
}));

r.post('/flats/:flatId/rate', adminOnly, wrap(async (req, res) => {
  const flat = await Flat.findById(req.params.flatId);
  if (!flat) throw httpError(404, 'Flat not found');
  const amount = Number(req.body.amount), eff = req.body.effectiveFrom;
  if (!Number.isFinite(amount) || amount < 0) throw httpError(400, 'Invalid amount');
  if (!isMonth(eff)) throw httpError(400, 'Effective-from must be YYYY-MM');
  const touched = await Obligation.find({ flat: flat._id, kind: 'MAINTENANCE', month: { $gte: eff } }).lean();
  if (touched.length) {
    const paid = await Allocation.countDocuments({ flat: flat._id, status: 'ACTIVE', month: { $gte: eff } });
    if (paid) throw httpError(409, `Payments already exist for ${monthLabel(eff)} or later. Choose a later effective month so recorded payments stay valid.`);
  }
  const before = flat.maintenanceRates.toObject();
  await runTx(async (session) => {
    if (touched.length) await Obligation.deleteMany({ flat: flat._id, kind: 'MAINTENANCE', month: { $gte: eff } }, { session });
    flat.maintenanceRates = [...flat.maintenanceRates.filter((x) => x.effectiveFrom !== eff), { amount: fromPaise(toPaise(amount)), effectiveFrom: eff }].sort((a, b) => a.effectiveFrom.localeCompare(b.effectiveFrom));
    await flat.save({ session });
  });
  await writeAudit(req.user._id, req.ip, { action: 'RATE_CHANGED', entityType: 'Flat', entityId: flat._id, before, after: flat.maintenanceRates.toObject() });
  await ensureObligations();
  res.json(flat);
}));

async function buildProfile(flatId, yearQ) {
  await ensureObligations();
  const flat = await Flat.findById(flatId).lean();
  if (!flat) throw httpError(404, 'Flat not found');
  const cur = currentMonth();
  const year = Number(yearQ) || Number(cur.slice(0, 4));
  const data = await loadData();
  const y = flatYear(data, flat, year, cur); delete y._yEnd;
  const resident = await Resident.findOne({ flat: flat._id, isCurrent: true }).lean();
  const payments = await Payment.find({ flat: flat._id, paidOn: { $gte: monthStart(`${year}-01`), $lte: monthEnd(`${year}-12`) } }).sort({ paidOn: -1, createdAt: -1 }).lean();
  const allocs = await Allocation.find({ payment: { $in: payments.map((p) => p._id) }, status: 'ACTIVE' }).lean();
  const start = data.settings.trackingStartMonth;
  const years = [];
  for (let yy = Number((start || cur).slice(0, 4)); yy <= Math.max(Number(cur.slice(0, 4)), ...data.allocations.map((a) => Number(a.month.slice(0, 4)))); yy++) years.push(yy);
  return {
    flat: { id: flat._id, flatNumber: flat.flatNumber, occupancyStatus: flat.occupancyStatus, rates: flat.maintenanceRates, currentAmount: rateFor(flat, cur) },
    resident: resident ? { id: resident._id, name: resident.name, phone: resident.phone, email: resident.email, accountStatus: resident.accountStatus, hasLogin: Boolean(resident.user) } : null,
    years: years.length ? years : [year], ...y,
    payments: payments.map((p) => ({ id: p._id, txnId: p.txnId, amount: p.amount, paidOn: p.paidOn, method: p.method, reference: p.reference, remarks: p.remarks, status: p.status, allocations: allocs.filter((a) => String(a.payment) === String(p._id)).map((a) => ({ month: a.month, amount: a.amount })) })),
  };
}
r.get('/flats/:flatId/profile', ownFlatOrAdmin('flatId'), wrap(async (req, res) => res.json(await buildProfile(req.params.flatId, req.query.year))));

r.get('/flats/:flatId/statement', ownFlatOrAdmin('flatId'), wrap(async (req, res) => {
  const year = Number(req.query.year) || Number(currentMonth().slice(0, 4));
  const profile = await buildProfile(req.params.flatId, year);
  const name = (m) => monthLabel(m);
  const report = {
    title: `Payment Statement: Flat ${profile.flat.flatNumber}`, subtitle: `${profile.resident?.name || ''} | ${year}`,
    sections: [
      { heading: 'Summary', columns: [{ key: 'item', label: 'Item' }, { key: 'amount', label: 'Amount', type: 'money' }], rows: [
        { item: 'Dues carried forward from earlier years', amount: profile.summary.carriedForward }, { item: 'Charged this year (to date)', amount: profile.summary.charged }, { item: 'Paid towards this year', amount: profile.summary.paid }, { item: 'Advance paid', amount: profile.summary.advancePaid }, { item: 'Total outstanding now', amount: profile.summary.totalOutstanding }] },
      { heading: 'Monthly status', columns: [{ key: 'month', label: 'Month' }, { key: 'maintenance', label: 'Maintenance', type: 'money' }, { key: 'paid', label: 'Paid', type: 'money' }, { key: 'due', label: 'Remaining due', type: 'money' }, { key: 'status', label: 'Status' }], rows: profile.months.map((m) => ({ ...m, month: name(m.month) })) },
      { heading: 'Payments', columns: [{ key: 'txn', label: 'Txn ID' }, { key: 'date', label: 'Date' }, { key: 'method', label: 'Method' }, { key: 'applied', label: 'Applied to' }, { key: 'amount', label: 'Amount', type: 'money' }, { key: 'status', label: 'Status' }],
        rows: profile.payments.map((p) => ({ txn: p.txnId, date: new Date(p.paidOn).toISOString().slice(0, 10), method: p.method, applied: p.allocations.map((a) => `${monthLabel(a.month)}`).join(', '), amount: p.amount, status: p.status })) },
    ],
  };
  await sendReport(res, report, req.query.format === 'xlsx' ? 'xlsx' : 'pdf', `statement-flat-${profile.flat.flatNumber}-${year}`);
}));

// ---------- Payments (admin) ----------
const payOut = (p, allocs, dir) => ({ id: p._id, txnId: p.txnId, flatId: p.flat, flatNumber: dir.get(String(p.flat))?.flatNumber, residentName: p.residentName, amount: p.amount, paidOn: p.paidOn, month: p.month, method: p.method, reference: p.reference, remarks: p.remarks, status: p.status, reversalReason: p.reversalReason, allocations: allocs.filter((a) => String(a.payment) === String(p._id)).map((a) => ({ month: a.month, amount: a.amount })) });

r.get('/payments', adminOnly, wrap(async (req, res) => {
  const f = {};
  if (req.query.month) { if (!isMonth(req.query.month)) throw httpError(400, 'Bad month'); f.month = req.query.month; }
  if (req.query.flatId) f.flat = req.query.flatId;
  if (req.query.status) f.status = req.query.status;
  const pays = await Payment.find(f).sort({ paidOn: -1, createdAt: -1 }).limit(500).lean();
  const allocs = await Allocation.find({ payment: { $in: pays.map((p) => p._id) }, status: 'ACTIVE' }).lean();
  const dir = await flatDirectory();
  const q = str(req.query.q).toLowerCase();
  let out = pays.map((p) => payOut(p, allocs, dir));
  if (q) out = out.filter((p) => `${p.flatNumber} ${p.residentName} ${p.txnId} ${p.reference || ''}`.toLowerCase().includes(q));
  res.json(out);
}));
r.post('/payments', adminOnly, wrap(async (req, res) => {
  const out = await createPayment(req.user, req.ip, req.body);
  res.status(out.duplicate ? 200 : 201).json(out);
}));
r.post('/payments/:id/reverse', adminOnly, wrap(async (req, res) => res.json(await reversePayment(req.user, req.ip, req.params.id, req.body.reason))));
r.post('/payments/:id/reallocate', adminOnly, wrap(async (req, res) => res.json(await reallocatePayment(req.user, req.ip, req.params.id, req.body.allocations, req.body.reason))));
r.patch('/payments/:id', adminOnly, wrap(async (req, res) => {
  const p = await Payment.findById(req.params.id);
  if (!p) throw httpError(404, 'Payment not found');
  const before = { method: p.method, reference: p.reference, remarks: p.remarks };
  if (req.body.method) p.method = req.body.method;
  if (req.body.reference !== undefined) p.reference = str(req.body.reference);
  if (req.body.remarks !== undefined) p.remarks = str(req.body.remarks);
  await p.save();
  await writeAudit(req.user._id, req.ip, { action: 'PAYMENT_DETAILS_EDITED', entityType: 'Payment', entityId: p._id, before, after: { method: p.method, reference: p.reference, remarks: p.remarks } });
  res.json(p);
}));
// Allocation preview so the admin can see where a payment would go before saving.
r.post('/payments/preview', adminOnly, wrap(async (req, res) => {
  await ensureObligations();
  const { capacityList, planAllocation } = await import('../services/calc.js');
  const flat = await Flat.findById(req.body.flatId).lean();
  if (!flat) throw httpError(404, 'Flat not found');
  const data = await loadData();
  const list = capacityList(data, flat, currentMonth());
  let plan;
  try { plan = planAllocation(toPaise(req.body.amount), list, req.body.allocations || []); } catch (e) { throw httpError(400, e.message); }
  res.json({ allocations: plan.allocations.map((a) => ({ month: a.month, amount: fromPaise(a.amountP) })), unallocated: fromPaise(plan.unallocatedP), options: list.map((x) => ({ month: x.month, max: fromPaise(x.cap), type: x.type })) });
}));

// ---------- Expenses (admin) ----------
r.get('/categories', wrap(async (req, res) => res.json(await ExpenseCategory.find({ isActive: true }).sort({ isDefault: -1, name: 1 }).lean())));
r.post('/categories', adminOnly, wrap(async (req, res) => {
  const name = str(req.body.name);
  if (!name) throw httpError(400, 'Category name is required');
  const c = await ExpenseCategory.findOneAndUpdate({ name: new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') }, { $set: { isActive: true }, $setOnInsert: { name } }, { upsert: true, new: true });
  await writeAudit(req.user._id, req.ip, { action: 'CATEGORY_ADDED', entityType: 'ExpenseCategory', entityId: c._id, after: { name: c.name } });
  res.status(201).json(c);
}));
r.get('/expenses', adminOnly, wrap(async (req, res) => {
  const f = {};
  if (req.query.month) { if (!isMonth(req.query.month)) throw httpError(400, 'Bad month'); f.month = req.query.month; }
  if (req.query.categoryId) f.category = req.query.categoryId;
  res.json(await Expense.find(f).sort({ date: -1, createdAt: -1 }).limit(500).lean());
}));
r.post('/expenses', adminOnly, wrap(async (req, res) => res.status(201).json(await createExpense(req.user, req.ip, req.body))));
r.put('/expenses/:id', adminOnly, wrap(async (req, res) => res.json(await updateExpense(req.user, req.ip, req.params.id, req.body))));
r.post('/expenses/:id/reverse', adminOnly, wrap(async (req, res) => res.json(await reverseExpense(req.user, req.ip, req.params.id, req.body.reason))));

// ---------- Uploads ----------
const upload = multer({
  storage: multer.diskStorage({ destination: path.resolve('uploads'), filename: (q, f, cb) => cb(null, `${crypto.randomUUID()}${path.extname(f.originalname).toLowerCase()}`) }),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (q, f, cb) => (['application/pdf', 'image/jpeg', 'image/png'].includes(f.mimetype) ? cb(null, true) : cb(httpError(400, 'Only PDF, JPG or PNG files are allowed'))),
});
r.post('/uploads', adminOnly, upload.single('file'), wrap(async (req, res) => { if (!req.file) throw httpError(400, 'No file'); res.status(201).json({ filename: req.file.filename }); }));
r.get('/uploads/:name', wrap(async (req, res) => res.sendFile(path.resolve('uploads', path.basename(req.params.name)))));

// ---------- Registers / ledger ----------
r.get('/ledger/year/:year', wrap(async (req, res) => {
  const y = Number(req.params.year);
  if (!(y > 1999 && y < 2200)) throw httpError(400, 'Bad year');
  await ensureObligations();
  const data = await loadData();
  const months = yearSummary(data, y);
  const notices = await Notice.find({ type: 'MONTHLY', month: { $regex: `^${y}-` } }, 'month status revision').lean();
  const nmap = new Map(notices.map((n) => [n.month, n]));
  const start = data.settings.trackingStartMonth;
  const cur = currentMonth();
  const rows = months.map((m) => ({ ...m, noticeStatus: nmap.get(m.month)?.status || 'NONE', tracked: Boolean(start) && m.month >= start && m.month <= addMonths(cur, 0) }));
  const years = []; for (let yy = Number((start || cur).slice(0, 4)); yy <= Number(cur.slice(0, 4)); yy++) years.push(yy);
  const tracked = rows.filter((m) => m.tracked);
  res.json({ year: y, years: years.length ? years : [y], months: rows, totals: { expected: sumOf(tracked, 'expected'), collected: sumOf(rows, 'collected'), expenses: sumOf(rows, 'expenses') } });
}));
const sumOf = (rows, k) => fromPaise(rows.reduce((s, x) => s + toPaise(x[k]), 0));

r.get('/registers/:month', adminOnly, wrap(async (req, res) => {
  const month = req.params.month;
  if (!isMonth(month)) throw httpError(400, 'Bad month');
  await ensureObligations();
  const data = await loadData();
  const dir = await flatDirectory();
  const pays = await Payment.find({ month }).sort({ paidOn: 1, createdAt: 1 }).lean();
  const allocs = await Allocation.find({ payment: { $in: pays.map((p) => p._id) }, status: 'ACTIVE' }).lean();
  const exps = await Expense.find({ month }).sort({ date: 1, createdAt: 1 }).lean();
  const rows = dueRows(data, { uptoMonth: month, asOf: monthEnd(month) });
  const flatStatus = [...dir.values()].sort((a, b) => natural(a.flatNumber, b.flatNumber)).map((f) => {
    const row = rows.find((x) => x.flat === String(f._id) && x.month === month && x.amountP > 0);
    const outstanding = fromPaise(rows.filter((x) => x.flat === String(f._id)).reduce((s, x) => s + x.duePaise, 0));
    return { flatId: f._id, flatNumber: f.flatNumber, resident: f.resident?.name || '-', maintenance: row?.amount || 0, paid: row?.paid || 0, status: row?.status || 'NA', outstanding };
  });
  res.json({ month, summary: monthSummary(data, month), collections: pays.map((p) => payOut(p, allocs, dir)), expenses: exps, flatStatus });
}));

// ---------- Dues ----------
async function duesList(filter) {
  await ensureObligations();
  const data = await loadData();
  const dir = await flatDirectory();
  const rows = dueRows(data, { uptoMonth: currentMonth() });
  const out = [...dir.values()].filter((f) => f.isActive !== false).map((f) => {
    const mine = rows.filter((x) => x.flat === String(f._id) && x.duePaise > 0);
    return { flatId: f._id, flatNumber: f.flatNumber, resident: f.resident?.name || '-', phone: f.resident?.phone, pending: mine.map((x) => ({ month: x.month, amount: x.amount, paid: x.paid, due: x.due, status: x.status })), pendingMonths: mine.length, total: fromPaise(mine.reduce((s, x) => s + x.duePaise, 0)), hasPartial: mine.some((x) => x.status === 'PARTIAL') };
  }).sort((a, b) => natural(a.flatNumber, b.flatNumber));
  const f = { all: (x) => x.total > 0, one: (x) => x.pendingMonths === 1, multiple: (x) => x.pendingMonths > 1, partial: (x) => x.hasPartial, paid: (x) => x.total === 0 }[filter || 'all'] || (() => true);
  return out.filter(f);
}
r.get('/dues', adminOnly, wrap(async (req, res) => {
  const list = await duesList(req.query.filter);
  res.json({ rows: list, totalOutstanding: fromPaise(list.reduce((s, x) => s + toPaise(x.total), 0)) });
}));
r.post('/dues/notify', adminOnly, wrap(async (req, res) => {
  const list = await duesList('all');
  for (const x of list) await notify({ flatId: x.flatId, audience: 'ADMIN', type: 'DUES', title: `Outstanding dues: Flat ${x.flatNumber}`, message: `Rs ${x.total} pending for ${x.pendingMonths} month(s).`, link: `/flats/${x.flatId}` });
  res.json({ notified: list.length });
}));

// ---------- Dashboards ----------
r.get('/dashboard', adminOnly, wrap(async (req, res) => {
  await ensureObligations();
  const month = isMonth(req.query.month) ? req.query.month : currentMonth();
  const data = await loadData();
  const dir = await flatDirectory();
  const s = monthSummary(data, month);
  const chart = monthsBetween(addMonths(month, -5), month).map((m) => { const x = monthSummary(data, m); return { month: m, label: monthLabel(m).slice(0, 3), collected: x.collected, expenses: x.expenses }; });
  const cats = new Map();
  (await Expense.find({ month, status: 'ACTIVE' }).lean()).forEach((e) => cats.set(e.categoryName, (cats.get(e.categoryName) || 0) + toPaise(e.amount)));
  const recentPays = await Payment.find({ status: 'ACTIVE' }).sort({ createdAt: -1 }).limit(6).lean();
  const recentExps = await Expense.find({ status: 'ACTIVE' }).sort({ createdAt: -1 }).limit(6).lean();
  const pending = (await duesList('all')).sort((a, b) => b.total - a.total).slice(0, 10);
  res.json({ month, totalFlats: [...dir.values()].filter((f) => f.isActive).length, summary: s, balance: communityBalance(data), chart, categories: [...cats.entries()].map(([name, p]) => ({ name, value: fromPaise(p) })),
    recentPayments: recentPays.map((p) => ({ id: p._id, txnId: p.txnId, flatNumber: dir.get(String(p.flat))?.flatNumber, residentName: p.residentName, amount: p.amount, paidOn: p.paidOn })),
    recentExpenses: recentExps.map((e) => ({ id: e._id, expenseId: e.expenseId, category: e.categoryName, description: e.description, amount: e.amount, date: e.date })), pending });
}));
r.get('/me/summary', wrap(async (req, res) => {
  if (!req.user.flat) throw httpError(404, 'No flat linked to this account');
  await ensureObligations();
  const data = await loadData();
  const cur = currentMonth();
  const rows = dueRows(data, { uptoMonth: cur, flatId: req.user.flat });
  const flat = data.flats.find((f) => String(f._id) === String(req.user.flat));
  const pending = rows.filter((x) => x.duePaise > 0);
  const recent = await Payment.find({ flat: req.user.flat, status: 'ACTIVE' }).sort({ paidOn: -1 }).limit(5).lean();
  res.json({ flatId: flat._id, flatNumber: flat.flatNumber, currentAmount: rateFor(flat, cur), outstanding: fromPaise(pending.reduce((s, x) => s + x.duePaise, 0)), pending: pending.map((x) => ({ month: x.month, due: x.due, status: x.status })), currentMonth: rows.find((x) => x.month === cur)?.status || 'NA', recent: recent.map((p) => ({ txnId: p.txnId, amount: p.amount, paidOn: p.paidOn })) });
}));

// ---------- Reports ----------
const COMMUNITY_REPORTS = ['monthly', 'yearly', 'category'];
r.get('/reports/:type', wrap(async (req, res) => {
  if (req.user.role !== 'ADMIN' && !COMMUNITY_REPORTS.includes(req.params.type)) throw httpError(403, 'Forbidden');
  const report = await buildReport(req.params.type, req.query);
  await sendReport(res, report, ['pdf', 'xlsx'].includes(req.query.format) ? req.query.format : 'json', `uttarayan-${req.params.type}-${req.query.month || req.query.year || req.query.from || 'report'}`);
}));

// ---------- Notices ----------
async function monthNotice(month, flatWise) {
  await ensureObligations();
  const data = await loadData();
  const dir = await flatDirectory();
  const s = monthSummary(data, month);
  const pays = await Payment.find({ month, status: 'ACTIVE' }).sort({ paidOn: 1 }).lean();
  const exps = await Expense.find({ month, status: 'ACTIVE' }).sort({ date: 1 }).lean();
  const rows = dueRows(data, { uptoMonth: month, asOf: monthEnd(month) }).filter((x) => x.duePaise > 0);
  return {
    month, label: monthLabel(month), summary: s,
    collections: flatWise ? pays.map((p) => ({ txnId: p.txnId, flatNumber: dir.get(String(p.flat))?.flatNumber, amount: p.amount, paidOn: p.paidOn })) : null,
    expenses: exps.map((e) => ({ expenseId: e.expenseId, category: e.categoryName, description: e.description, amount: e.amount, date: e.date })),
    dues: flatWise ? [...new Set(rows.map((x) => x.flat))].map((id) => ({ flatNumber: dir.get(id)?.flatNumber, total: fromPaise(rows.filter((x) => x.flat === id).reduce((a, x) => a + x.duePaise, 0)) })).sort((a, b) => natural(a.flatNumber, b.flatNumber)) : null,
    flatWise,
  };
}
async function changedSince(month, when) {
  if (!when) return false;
  const p = await Payment.countDocuments({ month, updatedAt: { $gt: when } });
  const e = await Expense.countDocuments({ month, updatedAt: { $gt: when } });
  return p + e > 0;
}
const noticeCard = (n) => ({ id: n._id, type: n.type, month: n.month, title: n.type === 'MONTHLY' ? `Monthly Statement: ${monthLabel(n.month)}` : n.title, message: n.message, attachment: n.attachment, status: n.status, publishedAt: n.publishedAt, revision: n.revision, revisionNote: n.revisionNote, createdAt: n.createdAt });

r.get('/notices', wrap(async (req, res) => {
  const f = req.user.role === 'ADMIN' ? { status: { $ne: 'ARCHIVED' } } : { status: 'PUBLISHED' };
  const list = await Notice.find(f).sort({ publishedAt: -1, createdAt: -1 }).limit(200).lean();
  res.json(list.map(noticeCard));
}));
r.post('/notices', adminOnly, wrap(async (req, res) => {
  const title = str(req.body.title), message = str(req.body.message);
  if (!title || !message) throw httpError(400, 'Title and message are required');
  const publish = Boolean(req.body.publish);
  const n = await Notice.create({ type: 'GENERAL', title, message, attachment: str(req.body.attachment) || undefined, status: publish ? 'PUBLISHED' : 'DRAFT', publishedAt: publish ? new Date() : undefined, createdBy: req.user._id });
  await writeAudit(req.user._id, req.ip, { action: 'NOTICE_CREATED', entityType: 'Notice', entityId: n._id, after: { title, status: n.status } });
  if (publish) await notify({ audience: 'ALL', type: 'NOTICE', title: `New notice: ${title}`, message: message.slice(0, 140), link: '/notices' });
  res.status(201).json(noticeCard(n));
}));
r.patch('/notices/:id', adminOnly, wrap(async (req, res) => {
  const n = await Notice.findById(req.params.id);
  if (!n || n.type !== 'GENERAL') throw httpError(404, 'Notice not found');
  const wasPublished = n.status === 'PUBLISHED';
  if (req.body.title !== undefined) n.title = str(req.body.title) || n.title;
  if (req.body.message !== undefined) n.message = str(req.body.message) || n.message;
  if (req.body.attachment !== undefined) n.attachment = str(req.body.attachment) || undefined;
  if (req.body.status && ['DRAFT', 'PUBLISHED', 'ARCHIVED'].includes(req.body.status)) { n.status = req.body.status; if (n.status === 'PUBLISHED' && !wasPublished) n.publishedAt = new Date(); }
  await n.save();
  if (n.status === 'PUBLISHED' && !wasPublished) await notify({ audience: 'ALL', type: 'NOTICE', title: `New notice: ${n.title}`, message: n.message.slice(0, 140), link: '/notices' });
  res.json(noticeCard(n));
}));
r.get('/notices/monthly/:month', wrap(async (req, res) => {
  const month = req.params.month;
  if (!isMonth(month)) throw httpError(400, 'Bad month');
  const n = await Notice.findOne({ type: 'MONTHLY', month }).lean();
  const admin = req.user.role === 'ADMIN';
  if (!admin && n?.status !== 'PUBLISHED') throw httpError(404, 'This monthly notice has not been published yet');
  const settings = await Settings.findOne({ key: 'community' }).lean();
  const flatWise = n ? n.showFlatWise : settings.noticeShowsFlatWise;
  res.json({ notice: n ? noticeCard(n) : null, showFlatWise: flatWise, updatedSincePublish: n?.status === 'PUBLISHED' ? await changedSince(month, n.publishedAt) : false, data: await monthNotice(month, flatWise) });
}));
r.post('/notices/monthly/:month/publish', adminOnly, wrap(async (req, res) => {
  const month = req.params.month;
  if (!isMonth(month)) throw httpError(400, 'Bad month');
  const settings = await Settings.findOne({ key: 'community' }).lean();
  let n = await Notice.findOne({ type: 'MONTHLY', month });
  const showFlatWise = req.body.showFlatWise ?? n?.showFlatWise ?? settings.noticeShowsFlatWise;
  const isRepublish = n?.status === 'PUBLISHED';
  if (!n) n = new Notice({ type: 'MONTHLY', month, createdBy: req.user._id });
  if (isRepublish) { n.revision += 1; n.revisionNote = str(req.body.note) || 'Figures updated after corrections'; }
  n.status = 'PUBLISHED'; n.showFlatWise = Boolean(showFlatWise); n.publishedAt = new Date();
  await n.save();
  await writeAudit(req.user._id, req.ip, { action: isRepublish ? 'NOTICE_REPUBLISHED' : 'NOTICE_PUBLISHED', entityType: 'Notice', entityId: n._id, after: { month, revision: n.revision, showFlatWise: n.showFlatWise } });
  await notify({ audience: 'ALL', type: 'STATEMENT', title: isRepublish ? `Updated statement: ${monthLabel(month)}` : `Monthly statement available: ${monthLabel(month)}`, message: isRepublish ? n.revisionNote : 'The monthly collection and expense statement is now available.', link: `/notices/${month}` });
  res.json(noticeCard(n));
}));
r.post('/notices/monthly/:month/unpublish', adminOnly, wrap(async (req, res) => {
  const n = await Notice.findOneAndUpdate({ type: 'MONTHLY', month: req.params.month }, { status: 'DRAFT' }, { new: true });
  if (!n) throw httpError(404, 'Notice not found');
  await writeAudit(req.user._id, req.ip, { action: 'NOTICE_UNPUBLISHED', entityType: 'Notice', entityId: n._id });
  res.json(noticeCard(n));
}));

// ---------- Notifications ----------
const mine = (u) => ({ $or: [{ recipient: u._id }, { recipient: null, audience: { $in: ['ALL', u.role] } }] });
r.get('/notifications', wrap(async (req, res) => {
  const list = await Notification.find(mine(req.user)).sort({ createdAt: -1 }).limit(50).lean();
  const items = list.map((n) => ({ id: n._id, type: n.type, title: n.title, message: n.message, link: n.link, createdAt: n.createdAt, read: n.readBy.some((x) => String(x) === String(req.user._id)) }));
  res.json({ items, unread: items.filter((x) => !x.read).length });
}));
r.post('/notifications/read', wrap(async (req, res) => {
  const f = { ...mine(req.user) };
  if (!req.body.all) f._id = { $in: req.body.ids || [] };
  await Notification.updateMany(f, { $addToSet: { readBy: req.user._id } });
  res.json({ ok: true });
}));

// ---------- Audit (admin) ----------
r.get('/audit', adminOnly, wrap(async (req, res) => {
  const f = {};
  if (req.query.entityId) f.entityId = req.query.entityId;
  if (req.query.action) f.action = req.query.action;
  const list = await AuditLog.find(f).sort({ createdAt: -1 }).limit(200).populate('actor', 'name email').lean();
  res.json(list);
}));

export default r;
