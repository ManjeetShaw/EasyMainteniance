import mongoose from 'mongoose';

// Single-document collection. trackingStartMonth is the first month dues are generated for.
const settingsSchema = new mongoose.Schema(
  {
    key: { type: String, default: 'community', unique: true },
    communityName: { type: String, default: 'UTTARAYAN Apartment' },
    trackingStartMonth: { type: String, match: /^\d{4}-(0[1-9]|1[0-2])$/, default: null },
    openingBalance: { type: Number, default: 0 },
    noticeShowsFlatWise: { type: Boolean, default: true },
  },
  { timestamps: true }
);

export default mongoose.model('Settings', settingsSchema);
