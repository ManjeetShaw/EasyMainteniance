import mongoose from 'mongoose';
const { Schema } = mongoose;
const ref = (name, extra = {}) => ({ type: Schema.Types.ObjectId, ref: name, ...extra });
const month = { type: String, match: /^\d{4}-(0[1-9]|1[0-2])$/ };

export const Counter = mongoose.model('Counter', new Schema({ _id: String, seq: { type: Number, default: 0 } }));

// What a flat owes for a month. MAINTENANCE rows are generated from the flat's rate; OPENING rows carry old dues.
export const Obligation = mongoose.model('Obligation', (() => {
  const s = new Schema({
    flat: ref('Flat', { required: true }), month: { ...month, required: true },
    amount: { type: Number, required: true, min: 0 }, kind: { type: String, enum: ['MAINTENANCE', 'OPENING'], default: 'MAINTENANCE' },
  }, { timestamps: true });
  s.index({ flat: 1, month: 1, kind: 1 }, { unique: true });
  s.index({ month: 1 });
  return s;
})());

export const Payment = mongoose.model('Payment', (() => {
  const s = new Schema({
    txnId: { type: String, required: true, unique: true },
    flat: ref('Flat', { required: true, index: true }), residentName: String,
    amount: { type: Number, required: true, min: 0.01 },
    paidOn: { type: Date, required: true }, month: { ...month, required: true, index: true },
    method: { type: String, enum: ['CASH', 'UPI', 'BANK_TRANSFER', 'CHEQUE', 'CARD', 'OTHER'], default: 'CASH' },
    reference: String, remarks: String,
    status: { type: String, enum: ['ACTIVE', 'REVERSED'], default: 'ACTIVE', index: true },
    idempotencyKey: String,
    createdBy: ref('User'), reversedBy: ref('User'), reversedAt: Date, reversalReason: String,
  }, { timestamps: true });
  s.index({ idempotencyKey: 1 }, { unique: true, partialFilterExpression: { idempotencyKey: { $type: 'string' } } });
  return s;
})());

// Which month(s) a payment settles. Rows are never edited: reallocation supersedes, reversal reverses.
export const Allocation = mongoose.model('Allocation', (() => {
  const s = new Schema({
    payment: ref('Payment', { required: true, index: true }), flat: ref('Flat', { required: true }),
    month: { ...month, required: true }, amount: { type: Number, required: true, min: 0.01 },
    paidOn: { type: Date, required: true }, // copy of payment date, immutable, enables "as of" reports
    status: { type: String, enum: ['ACTIVE', 'SUPERSEDED', 'REVERSED'], default: 'ACTIVE' },
  }, { timestamps: true });
  s.index({ flat: 1, month: 1, status: 1 });
  return s;
})());

export const ExpenseCategory = mongoose.model('ExpenseCategory', new Schema({
  name: { type: String, required: true, unique: true, trim: true }, isDefault: { type: Boolean, default: false }, isActive: { type: Boolean, default: true },
}, { timestamps: true }));

export const Expense = mongoose.model('Expense', (() => {
  const s = new Schema({
    expenseId: { type: String, required: true, unique: true },
    category: ref('ExpenseCategory', { required: true }), categoryName: String,
    description: { type: String, required: true, trim: true }, amount: { type: Number, required: true, min: 0.01 },
    date: { type: Date, required: true }, month: { ...month, required: true, index: true },
    vendor: String, method: { type: String, enum: ['CASH', 'UPI', 'BANK_TRANSFER', 'CHEQUE', 'CARD', 'OTHER'], default: 'CASH' },
    receiptFile: String, remarks: String,
    status: { type: String, enum: ['ACTIVE', 'REVERSED'], default: 'ACTIVE', index: true },
    createdBy: ref('User'), reversedBy: ref('User'), reversedAt: Date, reversalReason: String,
  }, { timestamps: true });
  return s;
})());

export const Notice = mongoose.model('Notice', (() => {
  const s = new Schema({
    type: { type: String, enum: ['MONTHLY', 'GENERAL'], required: true },
    month, title: String, message: String, attachment: String,
    status: { type: String, enum: ['DRAFT', 'PUBLISHED', 'ARCHIVED'], default: 'DRAFT' },
    showFlatWise: { type: Boolean, default: true },
    publishedAt: Date, revision: { type: Number, default: 0 }, revisionNote: String,
    createdBy: ref('User'),
  }, { timestamps: true });
  s.index({ type: 1, month: 1 }, { unique: true, partialFilterExpression: { type: 'MONTHLY' } });
  return s;
})());
