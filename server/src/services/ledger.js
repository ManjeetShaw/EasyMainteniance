import mongoose from 'mongoose';
import Flat from '../models/Flat.js';
import Resident from '../models/Resident.js';
import Settings from '../models/Settings.js';
import User from '../models/User.js';
import Notification from '../models/Notification.js';
import AuditLog from '../models/AuditLog.js';
import { Obligation, Payment, Allocation, Expense, ExpenseCategory, Counter } from '../models/ledger.js';
import { addMonths, monthsBetween, currentMonth, today, parseDate, dateToMonth } from '../utils/months.js';
import { httpError } from '../utils/http.js';
import { runTx } from '../utils/tx.js';
import { rateFor, toPaise, fromPaise, capacityList, planAllocation } from './calc.js';

export const DEFAULT_CATEGORIES = ['Electricity', 'Sweeper salary', 'Cleaning', 'Water', 'Repairs', 'Maintenance', 'Security', 'Other expenses'];

export async function ensureDefaults() {
  await Settings.updateOne({ key: 'community' }, { $setOnInsert: { key: 'community' } }, { upsert: true });
  for (const name of DEFAULT_CATEGORIES) {
    await ExpenseCategory.updateOne({ name }, { $setOnInsert: { name, isDefault: true } }, { upsert: true });
  }
}

export async function loadData(session = null) {
  const q = (M, f = {}) => M.find(f).session(session).lean();
  const settings = await Settings.findOne({ key: 'community' }).session(session).lean();
  const flats = await q(Flat);
  const obligations = await q(Obligation);
  const allocations = await q(Allocation, { status: 'ACTIVE' });
  const payments = await q(Payment, { status: 'ACTIVE' });
  const expenses = await q(Expense, { status: 'ACTIVE' });
  return { settings: settings || {}, flats, obligations, allocations, payments, expenses };
}

// Materialise monthly obligations up to the current month. Safe to call repeatedly.
export async function ensureObligations() {
  const settings = await Settings.findOne({ key: 'community' }).lean();
  const start = settings?.trackingStartMonth;
  if (!start) return 0;
  const cur = currentMonth();
  const flats = await Flat.find({ isActive: true }).lean();
  const have = new Set((await Obligation.find({}, 'flat month kind').lean()).map((o) => `${o.flat}|${o.month}|${o.kind}`));
  const docs = [];
  for (const f of flats) {
    const first = (f.maintenanceRates || []).map((r) => r.effectiveFrom).sort()[0];
    if (!first) continue;
    for (const m of monthsBetween(first > start ? first : start, cur)) {
      const amount = rateFor(f, m);
      if (amount != null && !have.has(`${f._id}|${m}|MAINTENANCE`)) docs.push({ flat: f._id, month: m, amount, kind: 'MAINTENANCE' });
    }
    const om = addMonths(start, -1);
    if (f.openingDue > 0 && !have.has(`${f._id}|${om}|OPENING`)) docs.push({ flat: f._id, month: om, amount: f.openingDue, kind: 'OPENING' });
  }
  if (!docs.length) return 0;
  try { await Obligation.insertMany(docs, { ordered: false }); } catch (e) { if (e.code !== 11000 && !e.writeErrors) throw e; }
  return docs.length;
}

async function nextId(prefix, date, session) {
  const key = `${prefix}-${new Date(date).getUTCFullYear()}`;
  const c = await Counter.findOneAndUpdate({ _id: key }, { $inc: { seq: 1 } }, { upsert: true, new: true, session });
  return `${key}-${String(c.seq).padStart(5, '0')}`;
}

export async function notify({ flatId = null, audience = 'ADMIN', ...rest }) {
  const docs = [{ audience, ...rest }];
  if (flatId) {
    const u = await User.find({ flat: flatId, role: 'RESIDENT', isActive: true }, '_id').lean();
    u.forEach((x) => docs.push({ recipient: x._id, audience: 'RESIDENT', ...rest }));
  }
  await Notification.insertMany(docs);
}

export const writeAudit = (actor, ip, entry, session = null) =>
  AuditLog.create([{ actor, ip, ...entry }], session ? { session } : {});

const clean = (s) => (typeof s === 'string' ? s.trim().slice(0, 500) : undefined);
const METHODS = ['CASH', 'UPI', 'BANK_TRANSFER', 'CHEQUE', 'CARD', 'OTHER'];

export async function createPayment(actor, ip, input) {
  const amountP = toPaise(input.amount);
  if (!Number.isFinite(amountP) || amountP <= 0) throw httpError(400, 'Amount must be greater than zero');
  const paidOn = parseDate(input.paidOn);
  if (!paidOn) throw httpError(400, 'Payment date must be YYYY-MM-DD');
  if (input.paidOn > today()) throw httpError(400, 'Payment date cannot be in the future');
  const method = input.method || 'CASH';
  if (!METHODS.includes(method)) throw httpError(400, 'Invalid payment method');
  const flat = await Flat.findById(input.flatId).lean();
  if (!flat) throw httpError(404, 'Flat not found');
  const settings = await Settings.findOne({ key: 'community' }).lean();
  if (!settings?.trackingStartMonth) throw httpError(409, 'Set the tracking start month in Settings before recording payments');

  const key = clean(input.idempotencyKey);
  if (key) {
    const existing = await Payment.findOne({ idempotencyKey: key });
    if (existing) return { payment: existing, duplicate: true };
  }
  await ensureObligations();
  const resident = await Resident.findOne({ flat: flat._id, isCurrent: true }).lean();

  const result = await runTx(async (session) => {
    await Flat.updateOne({ _id: flat._id }, { $set: { ledgerTouchedAt: new Date() } }, { session }); // serialise per flat
    const data = await loadData(session);
    const list = capacityList(data, flat, currentMonth());
    let plan;
    try { plan = planAllocation(amountP, list, input.allocations || []); } catch (e) { throw httpError(400, e.message); }
    const txnId = await nextId('PAY', paidOn, session);
    const [payment] = await Payment.create([{
      txnId, flat: flat._id, residentName: resident?.name, amount: fromPaise(amountP), paidOn, month: dateToMonth(paidOn), method,
      reference: clean(input.reference), remarks: clean(input.remarks), idempotencyKey: key, createdBy: actor._id,
    }], { session });
    if (plan.allocations.length) {
      await Allocation.create(plan.allocations.map((a) => ({ payment: payment._id, flat: flat._id, month: a.month, amount: fromPaise(a.amountP), paidOn })), { session, ordered: true });
    }
    await writeAudit(actor._id, ip, { action: 'PAYMENT_CREATED', entityType: 'Payment', entityId: payment._id, after: { txnId, amount: payment.amount, flat: flat.flatNumber, allocations: plan.allocations.map((a) => ({ month: a.month, amount: fromPaise(a.amountP) })) } }, session);
    return { payment, plan };
  });
  const { payment, plan } = result;
  await notify({ flatId: flat._id, type: 'PAYMENT_RECORDED', title: `Payment received: Flat ${flat.flatNumber}`, message: `${payment.txnId}: Rs ${payment.amount} received.`, link: `/registers/${payment.month}` }).catch(() => {});
  return { payment, allocations: plan.allocations.map((a) => ({ month: a.month, amount: fromPaise(a.amountP) })), unallocated: fromPaise(plan.unallocatedP), duplicate: false };
}

export async function reversePayment(actor, ip, id, reason) {
  if (!clean(reason)) throw httpError(400, 'A reason is required to reverse a payment');
  const result = await runTx(async (session) => {
    const payment = await Payment.findById(id).session(session);
    if (!payment) throw httpError(404, 'Payment not found');
    if (payment.status === 'REVERSED') throw httpError(409, 'Payment is already reversed');
    await Flat.updateOne({ _id: payment.flat }, { $set: { ledgerTouchedAt: new Date() } }, { session });
    const before = { status: payment.status };
    payment.status = 'REVERSED'; payment.reversedBy = actor._id; payment.reversedAt = new Date(); payment.reversalReason = clean(reason);
    await payment.save({ session });
    await Allocation.updateMany({ payment: payment._id, status: 'ACTIVE' }, { $set: { status: 'REVERSED' } }, { session });
    await writeAudit(actor._id, ip, { action: 'PAYMENT_REVERSED', entityType: 'Payment', entityId: payment._id, before, after: { status: 'REVERSED' }, reason: clean(reason) }, session);
    return payment;
  });
  await notify({ flatId: result.flat, type: 'CORRECTION', title: `Payment reversed: ${result.txnId}`, message: `Rs ${result.amount} reversed. Reason: ${clean(reason)}`, link: `/registers/${result.month}` }).catch(() => {});
  return result;
}

export async function reallocatePayment(actor, ip, id, allocations, reason) {
  if (!clean(reason)) throw httpError(400, 'A reason is required to change allocation');
  return runTx(async (session) => {
    const payment = await Payment.findById(id).session(session);
    if (!payment || payment.status !== 'ACTIVE') throw httpError(404, 'Active payment not found');
    const flat = await Flat.findById(payment.flat).session(session).lean();
    await Flat.updateOne({ _id: flat._id }, { $set: { ledgerTouchedAt: new Date() } }, { session });
    const data = await loadData(session);
    data.allocations = data.allocations.filter((a) => String(a.payment) !== String(payment._id));
    const oldAllocs = await Allocation.find({ payment: payment._id, status: 'ACTIVE' }).session(session).lean();
    let plan;
    try { plan = planAllocation(toPaise(payment.amount), capacityList(data, flat, currentMonth()), allocations || []); } catch (e) { throw httpError(400, e.message); }
    await Allocation.updateMany({ payment: payment._id, status: 'ACTIVE' }, { $set: { status: 'SUPERSEDED' } }, { session });
    if (plan.allocations.length) {
      await Allocation.create(plan.allocations.map((a) => ({ payment: payment._id, flat: flat._id, month: a.month, amount: fromPaise(a.amountP), paidOn: payment.paidOn })), { session, ordered: true });
    }
    await writeAudit(actor._id, ip, { action: 'PAYMENT_REALLOCATED', entityType: 'Payment', entityId: payment._id, before: oldAllocs.map((a) => ({ month: a.month, amount: a.amount })), after: plan.allocations.map((a) => ({ month: a.month, amount: fromPaise(a.amountP) })), reason: clean(reason) }, session);
    return { allocations: plan.allocations.map((a) => ({ month: a.month, amount: fromPaise(a.amountP) })), unallocated: fromPaise(plan.unallocatedP) };
  });
}

export async function createExpense(actor, ip, input) {
  const amountP = toPaise(input.amount);
  if (!Number.isFinite(amountP) || amountP <= 0) throw httpError(400, 'Amount must be greater than zero');
  const date = parseDate(input.date);
  if (!date) throw httpError(400, 'Expense date must be YYYY-MM-DD');
  if (input.date > today()) throw httpError(400, 'Expense date cannot be in the future');
  if (!clean(input.description)) throw httpError(400, 'Description is required');
  const method = input.method || 'CASH';
  if (!METHODS.includes(method)) throw httpError(400, 'Invalid payment method');
  const category = await ExpenseCategory.findOne({ _id: input.categoryId, isActive: true });
  if (!category) throw httpError(400, 'Choose a valid category');
  const expense = await runTx(async (session) => {
    const expenseId = await nextId('EXP', date, session);
    const [e] = await Expense.create([{ expenseId, category: category._id, categoryName: category.name, description: clean(input.description), amount: fromPaise(amountP), date, month: dateToMonth(date), vendor: clean(input.vendor), method, receiptFile: clean(input.receiptFile), remarks: clean(input.remarks), createdBy: actor._id }], { session });
    await writeAudit(actor._id, ip, { action: 'EXPENSE_CREATED', entityType: 'Expense', entityId: e._id, after: { expenseId, amount: e.amount, category: category.name } }, session);
    return e;
  });
  await notify({ audience: 'ALL', type: 'EXPENSE_ADDED', title: `New expense: ${category.name}`, message: `Rs ${expense.amount}: ${expense.description}`, link: `/registers/${expense.month}` }).catch(() => {});
  return expense;
}

export async function updateExpense(actor, ip, id, input) {
  const e = await Expense.findById(id);
  if (!e || e.status !== 'ACTIVE') throw httpError(404, 'Active expense not found');
  if (!clean(input.reason)) throw httpError(400, 'A reason is required to edit an expense');
  const before = e.toObject();
  const patch = {};
  if (input.amount != null) { const p = toPaise(input.amount); if (!(p > 0)) throw httpError(400, 'Invalid amount'); patch.amount = fromPaise(p); }
  if (input.date) { const d = parseDate(input.date); if (!d || input.date > today()) throw httpError(400, 'Invalid date'); patch.date = d; patch.month = dateToMonth(d); }
  if (input.categoryId) { const c = await ExpenseCategory.findById(input.categoryId); if (!c) throw httpError(400, 'Invalid category'); patch.category = c._id; patch.categoryName = c.name; }
  for (const k of ['description', 'vendor', 'remarks', 'receiptFile']) if (input[k] !== undefined) patch[k] = clean(input[k]);
  if (input.method) { if (!METHODS.includes(input.method)) throw httpError(400, 'Invalid method'); patch.method = input.method; }
  e.set(patch); await e.save();
  await writeAudit(actor._id, ip, { action: 'EXPENSE_EDITED', entityType: 'Expense', entityId: e._id, before: { amount: before.amount, date: before.date, description: before.description, categoryName: before.categoryName }, after: patch, reason: clean(input.reason) });
  await notify({ audience: 'ALL', type: 'CORRECTION', title: `Expense corrected: ${e.expenseId}`, message: `Reason: ${clean(input.reason)}`, link: `/registers/${e.month}` }).catch(() => {});
  return e;
}

export async function reverseExpense(actor, ip, id, reason) {
  if (!clean(reason)) throw httpError(400, 'A reason is required to reverse an expense');
  const e = await Expense.findById(id);
  if (!e) throw httpError(404, 'Expense not found');
  if (e.status === 'REVERSED') throw httpError(409, 'Expense is already reversed');
  e.status = 'REVERSED'; e.reversedBy = actor._id; e.reversedAt = new Date(); e.reversalReason = clean(reason);
  await e.save();
  await writeAudit(actor._id, ip, { action: 'EXPENSE_REVERSED', entityType: 'Expense', entityId: e._id, before: { status: 'ACTIVE' }, after: { status: 'REVERSED' }, reason: clean(reason) });
  await notify({ audience: 'ALL', type: 'CORRECTION', title: `Expense reversed: ${e.expenseId}`, message: `Reason: ${clean(reason)}`, link: `/registers/${e.month}` }).catch(() => {});
  return e;
}
