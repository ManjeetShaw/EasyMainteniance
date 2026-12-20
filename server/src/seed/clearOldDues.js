import 'dotenv/config';
import mongoose from 'mongoose';
import Flat from '../models/Flat.js';
import User from '../models/User.js';
import Settings from '../models/Settings.js';
import { Obligation, Allocation } from '../models/ledger.js';
import { reallocatePayment } from '../services/ledger.js';

const expected = process.argv[2];
await mongoose.connect(process.env.MONGO_URI);
const s = await Settings.findOne({ key: 'community' });
if (s.trackingStartMonth !== expected) {
  console.log('Start month is ' + s.trackingStartMonth + ', not ' + expected + '. Nothing changed.');
  process.exit(1);
}
const admin = await User.findOne({ role: 'ADMIN' });
await Flat.updateMany({}, { $set: { openingDue: 0 } });
const removed = await Obligation.deleteMany({ kind: 'OPENING' });
const stale = await Allocation.distinct('payment', { status: 'ACTIVE', month: { $lt: s.trackingStartMonth } });
for (const id of stale) {
  await reallocatePayment(admin, 'local-script', id, [], 'Old dues removed; tracking starts from ' + s.trackingStartMonth);
}
console.log('Old dues removed: ' + removed.deletedCount + '. Payments moved to ' + s.trackingStartMonth + ' onward: ' + stale.length);
await mongoose.disconnect();
process.exit(0);
