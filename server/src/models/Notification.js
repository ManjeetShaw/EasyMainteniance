import mongoose from 'mongoose';

const notificationSchema = new mongoose.Schema(
  {
    // null recipient = broadcast to all users (filtered by audience)
    recipient: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null, index: true },
    audience: { type: String, enum: ['ADMIN', 'RESIDENT', 'ALL'], default: 'ALL' },
    type: { type: String, required: true }, // PAYMENT_RECORDED, EXPENSE_ADDED, DUES, CORRECTION, STATEMENT, NOTICE
    title: { type: String, required: true },
    message: String,
    link: String,
    readBy: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
    // Future-ready: channels (EMAIL, WHATSAPP) can be added by a delivery worker.
    channels: { type: [String], default: ['IN_APP'] },
  },
  { timestamps: true }
);

export default mongoose.model('Notification', notificationSchema);
