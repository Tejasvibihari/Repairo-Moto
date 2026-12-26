import mongoose from 'mongoose';

// How many of one stock part an order or manual invoice holds now, and what they cost Repairo Moto.
// Kept apart from the order on purpose: customers, mechanics and vendors can read the order.
const partUseSchema = new mongoose.Schema({
    kind: { type: String, enum: ['order', 'invoice'], required: true },
    sourceId: { type: mongoose.Schema.Types.ObjectId, required: true },
    partId: { type: mongoose.Schema.Types.ObjectId, ref: 'Part', required: true },
    quantity: { type: Number, default: 0, min: 0 },
    cost: { type: Number, default: 0 },     // for all units together
}, { timestamps: true });

partUseSchema.index({ sourceId: 1, partId: 1 }, { unique: true });

export default mongoose.model('PartUse', partUseSchema);
