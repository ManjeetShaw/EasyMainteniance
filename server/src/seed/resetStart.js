import 'dotenv/config';
import mongoose from 'mongoose';
import Flat from '../models/Flat.js';
import Settings from '../models/Settings.js';
import { Obligation, Payment } from '../models/ledger.js';
import { ensureObligations } from '../services/ledger.js';

const start = process.argv[2];
if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(start || '')) { console.log('Usage: node src/seed/resetStart.js 2026-01'); process.exit(1); }
await mongoose.connect(process.env.MONGO_URI);
if (await Payment.countDocuments()) { console.log('Payments already exist. Nothing was changed.'); process.exit(1); }
await Obligation.deleteMany({});
await Settings.updateOne({ key: 'community' }, { trackingStartMonth: start });
for (const f of await Flat.find()) {
  const rates = [...f.maintenanceRates].map((r) => ({ amount: r.amount, effectiveFrom: r.effectiveFrom })).sort((a, b) => a.effectiveFrom.localeCompare(b.effectiveFrom));
  if (rates.length && rates[0].effectiveFrom > start) {
    rates[0].effectiveFrom = start;
    await Flat.updateOne({ _id: f._id }, { $set: { maintenanceRates: rates } });
  }
}
const n = await ensureObligations();
console.log('Done. Start month', start, '- created', n, 'monthly charges');
await mongoose.disconnect();
process.exit(0);
