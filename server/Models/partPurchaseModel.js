import mongoose from 'mongoose';

// Parts bought from a vendor, for one order or just for stock.
const partPurchaseSchema = new mongoose.Schema({
    number: { type: String, required: true, unique: true },
    vendorId: { type: mongoose.Schema.Types.ObjectId, ref: 'Vendor', default: null },   // null = another shop
    vendorName: { type: String, required: true, trim: true, maxlength: 120 },
    billNo: { type: String, trim: true, default: '', maxlength: 60 },
    purchaseDate: { type: Date, required: true },
    // The order it was bought for. Parts that order does not use stay in the inventory.
    orderId: { type: mongoose.Schema.Types.ObjectId, ref: 'Order', default: null },
    orderNumber: { type: String, trim: true, default: '' },
    lines: [{
        _id: false,
        partId: { type: mongoose.Schema.Types.ObjectId, ref: 'Part', required: true },
        name: { type: String, required: true, trim: true },
        quantity: { type: Number, required: true, min: 0 },
        mrp: { type: Number, required: true, min: 0 },    // normal price of one
        cost: { type: Number, required: true, min: 0 },   // what we pay for one
        returned: { type: Number, default: 0, min: 0 },   // sent back to the vendor; not in the totals
        toStock: { type: Number, default: 0, min: 0 },    // bought for an order that did not need them any more
    }],
    total: { type: Number, required: true, min: 0 },      // at our cost, without returned parts
    mrpTotal: { type: Number, required: true, min: 0 },   // at the normal price; the difference is what the tie-up saves
    vendorPaid: { type: Boolean, default: false },
    status: { type: String, enum: ['received', 'cancelled'], default: 'received' },
    note: { type: String, trim: true, default: '', maxlength: 300 },
    createdBy: { id: { type: mongoose.Schema.Types.ObjectId }, name: { type: String, trim: true } },
}, { timestamps: true });

partPurchaseSchema.index({ orderId: 1 });
partPurchaseSchema.index({ purchaseDate: -1 });

export default mongoose.model('PartPurchase', partPurchaseSchema);
