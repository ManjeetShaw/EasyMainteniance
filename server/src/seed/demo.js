// DEVELOPMENT ONLY. Fills a SEPARATE demo database with fake flats, payments and expenses.
// It never touches the database in MONGO_URI. Run:  npm run seed:demo
import 'dotenv/config';
import mongoose from 'mongoose';
import User from '../models/User.js';
import Flat from '../models/Flat.js';
import { ExpenseCategory } from '../models/ledger.js';
import Settings from '../models/Settings.js';
import { ensureDefaults, ensureObligations, createPayment, createExpense } from '../services/ledger.js';
import { addMonths, currentMonth, monthsBetween, today } from '../utils/months.js';

const uri = process.env.DEMO_MONGO_URI || 'mongodb://127.0.0.1:27017/uttarayan_demo';
if (uri === process.env.MONGO_URI) { console.error('DEMO_MONGO_URI must differ from MONGO_URI. Demo data must never go into the real database.'); process.exit(1); }
await mongoose.connect(uri);
if (await Flat.countDocuments()) { console.error('Demo database already has data. Drop it first to re-seed.'); process.exit(1); }

await ensureDefaults();
const cur = currentMonth();
const start = addMonths(cur, -5);
await Settings.updateOne({ key: 'community' }, { trackingStartMonth: start, openingBalance: 10000 });
const admin = await User.create({ name: 'Demo Admin', email: 'demo.admin@example.com', role: 'ADMIN', passwordHash: await User.hash('Demo@12345') });

const { default: Resident } = await import('../models/Resident.js');
const names = ['Anil Das', 'Bina Roy', 'Chitra Sen', 'Dipak Ghosh', 'Esha Paul', 'Farhan Ali', 'Gita Bose', 'Hari Mondal', 'Indira Sarkar', 'Joy Dutta', 'Kabir Khan', 'Lata Mitra', 'Manoj Saha', 'Nila Basu', 'Om Prakash', 'Piyali Nath'];
const flats = [];
for (let i = 0; i < 16; i++) {
  const f = await Flat.create({ flatNumber: `${Math.floor(i / 4) + 1}0${(i % 4) + 1}`, occupancyStatus: i % 5 === 0 ? 'TENANT' : 'OWNER_OCCUPIED', maintenanceRates: [{ amount: 800 + (i % 5) * 200, effectiveFrom: start }], openingDue: i === 3 ? 600 : 0 });
  await Resident.create({ flat: f._id, name: names[i], phone: `90000000${String(i + 10)}` });
  flats.push(f);
}
await ensureObligations();

const months = monthsBetween(start, cur);
for (const [mi, m] of months.entries()) {
  const date = `${m}-05` > today() ? today() : `${m}-05`;
  for (const [i, f] of flats.entries()) {
    const rate = f.maintenanceRates[0].amount;
    const mode = (i * 3 + mi * 5) % 9; // mostly pays on time; a few flats fall behind
    if (mode <= 6) await createPayment(admin, '127.0.0.1', { flatId: f._id, amount: rate, paidOn: date, method: i % 2 ? 'UPI' : 'CASH', reference: i % 2 ? `UPI${m.replace('-', '')}${i}` : '' });
    else if (mode === 7) await createPayment(admin, '127.0.0.1', { flatId: f._id, amount: rate / 2, paidOn: date, method: 'CASH', remarks: 'Part payment' });
  }
  const cats = Object.fromEntries((await ExpenseCategory.find().lean()).map((c) => [c.name, c._id]));
  const edate = `${m}-15` > today() ? today() : `${m}-15`;
  for (const [cat, desc, amt] of [['Electricity', 'Common area electricity bill', 2200 + mi * 50], ['Sweeper salary', 'Monthly sweeper salary', 3000], ['Water', 'Water tanker / pump', 800], ['Security', 'Security guard salary', 4000]]) {
    await createExpense(admin, '127.0.0.1', { categoryId: cats[cat], description: desc, amount: amt, date: edate, method: 'CASH' });
  }
}
console.log(`Demo data created in ${uri}\nLogin: demo.admin@example.com / Demo@12345\nStart the API with MONGO_URI=${uri} to explore it.`);
await mongoose.disconnect();
