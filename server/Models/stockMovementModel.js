import mongoose from 'mongoose';

// The stock book: one line for every change of a part's stock. Lines are never edited.
export const MOVEMENT_TYPES = ['opening', 'purchase', 'purchase_cancelled', 'purchase_returned', 'price_corrected', 'written_off', 'used', 'returned', 'correction'];

const stockMovementSchema = new mongoose.Schema({
    partId: { type: mongoose.Schema.Types.ObjectId, ref: 'Part', required: true },
    partName: { type: String, trim: true },
    type: { type: String, enum: MOVEMENT_TYPES, required: true },
    quantity: { type: Number, required: true },   // + came in, - went out
    cost: { type: Number, default: 0 },           // value moved, same sign as quantity
    balance: { type: Number, required: true },    // stock after it
    ref: {
        kind: { type: String, enum: ['order', 'invoice', 'purchase'] },
        id: { type: mongoose.Schema.Types.ObjectId },
        label: { type: String, trim: true },
    },
    note: { type: String, trim: true, default: '', maxlength: 200 },
    by: { id: { type: mongoose.Schema.Types.ObjectId }, name: { type: String, trim: true } },
}, { timestamps: { createdAt: true, updatedAt: false } });

stockMovementSchema.index({ partId: 1, createdAt: -1 });
stockMovementSchema.index({ type: 1, createdAt: -1 });

export default mongoose.model('StockMovement', stockMovementSchema);
