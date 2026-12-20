import mongoose from 'mongoose';

const residentSchema = new mongoose.Schema(
  {
    flat: { type: mongoose.Schema.Types.ObjectId, ref: 'Flat', required: true },
    name: { type: String, required: true, trim: true },
    phone: { type: String, required: true, trim: true },
    email: { type: String, trim: true, lowercase: true },
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    // Only one current holder per flat; past holders are kept for history.
    isCurrent: { type: Boolean, default: true },
    accountStatus: { type: String, enum: ['ACTIVE', 'INACTIVE'], default: 'ACTIVE' },
  },
  { timestamps: true }
);

residentSchema.index({ flat: 1 }, { unique: true, partialFilterExpression: { isCurrent: true } });
residentSchema.index({ name: 'text' });

export default mongoose.model('Resident', residentSchema);
