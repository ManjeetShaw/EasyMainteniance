import mongoose from 'mongoose';

// Maintenance amount is versioned: past months keep the rate that applied then.
const rateSchema = new mongoose.Schema(
  {
    amount: { type: Number, required: true, min: 0 },
    effectiveFrom: { type: String, required: true, match: /^\d{4}-(0[1-9]|1[0-2])$/ }, // 'YYYY-MM'
  },
  { _id: false }
);

const flatSchema = new mongoose.Schema(
  {
    flatNumber: { type: String, required: true, unique: true, trim: true },
    occupancyStatus: { type: String, enum: ['OWNER_OCCUPIED', 'TENANT', 'VACANT'], default: 'OWNER_OCCUPIED' },
    maintenanceRates: { type: [rateSchema], default: [] },
    openingDue: { type: Number, default: 0, min: 0 }, // dues carried over from before the tracking start month
    ledgerTouchedAt: Date, // written inside payment transactions to serialise concurrent writes per flat
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

export default mongoose.model('Flat', flatSchema);
