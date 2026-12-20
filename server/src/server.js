import 'dotenv/config';
import dns from 'node:dns';
dns.setServers(['8.8.8.8', '1.1.1.1']);
import app from './app.js';
import { connectDB } from './config/db.js';
import { ensureDefaults } from './services/ledger.js';
import { detectTransactions } from './utils/tx.js';

if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 24) {
  console.error('JWT_SECRET must be set to a long random string');
  process.exit(1);
}
await connectDB();
await detectTransactions();
await ensureDefaults();
app.listen(process.env.PORT || 5000, () => console.log(`API running on port ${process.env.PORT || 5000}`));
