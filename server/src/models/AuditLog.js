import mongoose from 'mongoose';

// Append-only. Never updated or deleted by application code.
const auditSchema = new mongoose.Schema(
  {
    actor: { type: mongoose.Schema.Types.ObjectId, ref: 'User', index: true },
    action: { type: String, required: true, index: true }, // e.g. LOGIN, PAYMENT_CREATED, PAYMENT_REVERSED
    entityType: { type: String, index: true },
    entityId: { type: mongoose.Schema.Types.ObjectId, index: true },
    before: mongoose.Schema.Types.Mixed,
    after: mongoose.Schema.Types.Mixed,
    reason: String,
    ip: String,
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

export default mongoose.model('AuditLog', auditSchema);
