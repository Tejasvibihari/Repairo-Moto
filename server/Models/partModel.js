import mongoose from 'mongoose';

// One spare part Repairo Moto keeps. `quantity` and `stockValue` are changed ONLY by services/stockService.js.
const partSchema = new mongoose.Schema({
    // Unique, because an order or a vendor price without a link is matched by name.
    name: { type: String, required: true, trim: true, maxlength: 120 },
    partNumber: { type: String, trim: true, default: '', maxlength: 60 },
    category: { type: String, trim: true, default: '', maxlength: 60 },
    unit: { type: String, trim: true, default: 'pcs', maxlength: 20 },
    location: { type: String, trim: true, default: '', maxlength: 60 },   // shelf / box
    // Bikes it fits. Empty = any bike. A brand without a model = every model of that brand.
    fits: [{ _id: false, brand: { type: String, required: true, trim: true }, model: { type: String, trim: true, default: '' } }],
    sellPrice: { type: Number, default: 0, min: 0 },      // what the customer pays for one (MRP, GST included)
    minStock: { type: Number, default: 0, min: 0 },       // "low stock" at or below this; 0 = no warning

    quantity: { type: Number, default: 0, min: 0 },
    stockValue: { type: Number, default: 0, min: 0 },     // what the stock on the shelf cost in total
    lastCost: { type: Number, default: 0, min: 0 },       // unit cost of the latest purchase

    // Price agreed with a vendor for this part. It wins over the vendor's general discount (Vendor.partsDiscount).
    vendorRates: [{
        _id: false,
        vendorId: { type: mongoose.Schema.Types.ObjectId, ref: 'Vendor', required: true },
        price: { type: Number, required: true, min: 0 },
    }],
    isActive: { type: Boolean, default: true },
}, { timestamps: true });

partSchema.index({ name: 1 }, { unique: true, collation: { locale: 'en', strength: 2 } });

export default mongoose.model('Part', partSchema);
