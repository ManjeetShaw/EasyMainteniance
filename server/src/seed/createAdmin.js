import 'dotenv/config';
import dns from 'node:dns';
dns.setServers(['8.8.8.8', '1.1.1.1']);
import mongoose from 'mongoose';
import User from '../models/User.js';
import Settings from '../models/Settings.js';

const { MONGO_URI, ADMIN_NAME, ADMIN_EMAIL, ADMIN_PASSWORD } = process.env;
if (!MONGO_URI || !ADMIN_EMAIL || !ADMIN_PASSWORD) {
  console.error('Set MONGO_URI, ADMIN_EMAIL and ADMIN_PASSWORD in .env');
  process.exit(1);
}
await mongoose.connect(MONGO_URI);
const email = ADMIN_EMAIL.toLowerCase();
if (await User.findOne({ email })) {
  console.log('Admin already exists:', email);
} else {
  await User.create({ name: ADMIN_NAME || 'Admin', email, role: 'ADMIN', passwordHash: await User.hash(ADMIN_PASSWORD), mustChangePassword: true });
  console.log('Admin created:', email);
}
await Settings.updateOne({ key: 'community' }, { $setOnInsert: { key: 'community' } }, { upsert: true });
await mongoose.disconnect();
