import Counter from '../Models/counterModel.js';
import Order from '../Models/orderModel.js';
import Invoice from '../Models/invoiceModel.js';
import PartPurchase from '../Models/partPurchaseModel.js';

const KINDS = {
    order: { prefix: 'ORD', Model: Order, field: 'orderId' },
    invoice: { prefix: 'INV', Model: Invoice, field: 'invoiceNumber' },
    purchase: { prefix: 'PUR', Model: PartPurchase, field: 'number' },
};

/**
 * Next number, e.g. ORD-241226-042. The counter is increased inside the database, so two bookings
 * at the same moment never get the same number. The first use continues from the latest document.
 */
export const nextNumber = async (kind) => {
    const { prefix, Model, field } = KINDS[kind];
    if (!await Counter.exists({ _id: kind })) {
        const latest = await Model.findOne({}).sort({ createdAt: -1 }).select(field).lean();
        const last = parseInt(latest?.[field]?.split('-')[2], 10) || 0;
        await Counter.updateOne({ _id: kind }, { $setOnInsert: { seq: last } }, { upsert: true })
            .catch((e) => { if (e.code !== 11000) throw e; }); // another request created it first
    }
    const now = new Date();
    const date = [now.getDate(), now.getMonth() + 1, now.getFullYear() % 100].map((n) => String(n).padStart(2, '0')).join('');
    for (;;) {
        const { seq } = await Counter.findOneAndUpdate({ _id: kind }, { $inc: { seq: 1 } }, { new: true });
        const value = `${prefix}-${date}-${String(seq).padStart(3, '0')}`;
        if (!await Model.exists({ [field]: value })) return value;
    }
};
