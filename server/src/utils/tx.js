import mongoose from 'mongoose';

let supported = null;
export async function detectTransactions() {
  const h = await mongoose.connection.db.admin().command({ hello: 1 });
  supported = Boolean(h.setName) || h.msg === 'isdbgrid';
  if (!supported) console.warn('WARNING: MongoDB is standalone, so multi-document transactions are OFF. Use a replica set (or Atlas) in production.');
  return supported;
}
export async function runTx(fn) {
  if (supported === null) await detectTransactions();
  if (!supported) return fn(null);
  const session = await mongoose.startSession();
  try {
    let result;
    await session.withTransaction(async () => { result = await fn(session); });
    return result;
  } finally { session.endSession(); }
}
