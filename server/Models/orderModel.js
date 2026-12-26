import mongoose from 'mongoose';

const orderSchema = new mongoose.Schema({
    orderId: {
        type: String,
        required: true,
        unique: true,
        trim: true,
    },
    userId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
    },
    // Where it was booked. Set by the server; empty on orders made before this was recorded.
    channel: { type: String, enum: ['customer_app', 'customer_web', 'staff_app', 'staff_web'], default: undefined },
    name: { type: String, required: true, trim: true },
    email: { type: String },
    contactNo: { type: String, required: true, trim: true },
    city: { type: String, required: true, trim: true, uppercase: true },
    address: { type: String, required: true, trim: true },
    userLocation: {
        type: { type: String, enum: ["Point"] },
        coordinates: { type: [Number] }, // [lng, lat]
    },
    mechanicLocation: {
        type: { type: String, enum: ["Point"] },
        coordinates: { type: [Number] },
        lastUpdated: Date,
    },
    isWithinServiceArea: { type: Boolean, default: false },
    distanceFromCenter: { type: Number },

    selectedBrand: { type: String, required: true, trim: true },
    selectedModel: { type: String, required: true, trim: true },
    modelName: { type: String, default: '', trim: true },
    cc: { type: String, required: true, trim: true },
    bs: { type: String, trim: true },

    services: { type: [String], required: true, default: [] },
    serviceType: {
        type: String,
        enum: ['Schedule Repair', 'Emergency Repair'],
        default: 'Schedule Repair',
    },
    otherService: { type: String, default: '', trim: true },
    preferredDate: { type: Date, required: true },
    preferredTime: { type: String, required: true },
    estimatedBudget: { type: String, trim: true },
    // Estimate shown to the customer while booking, from the admin-managed per-brand/model
    // service prices (Models/serviceModel.js). A SNAPSHOT: later price changes do not touch it.
    // It is NOT the bill — the final amount (`total`) is generated after the repair and may be
    // higher or lower. `estimatedBudget` above mirrors estimatedCost.total for the emails.
    estimatedCost: {
        total: { type: Number, min: 0 },
        estimatedMinutes: { type: Number, min: 0 },
        items: [{
            _id: false,
            serviceId: { type: mongoose.Schema.Types.ObjectId, ref: 'Service' },
            name: { type: String, trim: true },
            price: { type: Number, min: 0 },
            estimatedMinutes: { type: Number, min: 0 },
        }],
        isEstimate: { type: Boolean, default: true },
        calculatedAt: { type: Date },
    },
    issues: { type: String, default: '', trim: true },
    reminderSent: { type: Boolean, default: false },

    // ─── Reschedule tracking ──────────────────────────────────────────────────
    // Every reschedule (by the customer or by an admin) appends one entry so
    // there is a full audit trail of who moved the booking and when.
    rescheduleCount: { type: Number, default: 0 },
    rescheduleHistory: [{
        fromDate: { type: Date },
        fromTime: { type: String },
        toDate: { type: Date },
        toTime: { type: String },
        reason: { type: String, default: '', trim: true },
        rescheduledBy: {
            role: { type: String, enum: ['user', 'admin', 'employee'] },
            id: { type: mongoose.Schema.Types.ObjectId },
            name: { type: String, trim: true },
        },
        at: { type: Date, default: Date.now },
    }],
    // ─── Service follow-up reminder ───────────────────────────────────────────
    // Scheduled push telling the customer it is time for their next service.
    // Created automatically by the scheduler after an order is Completed
    // (delay comes from ServiceReminderConfig) and can be changed per order by
    // an admin. `title`/`body` are optional per-order overrides of the template.
    followUp: {
        status: { type: String, enum: ['pending', 'sent', 'skipped', null], default: null },
        remindAfterDays: { type: Number, default: null, min: 1, max: 730 },
        remindAt: { type: Date, default: null },
        disabled: { type: Boolean, default: false },
        title: { type: String, trim: true, default: '' },
        body: { type: String, trim: true, default: '' },
        setBy: { type: String, enum: ['auto', 'admin', null], default: null },
        sentAt: { type: Date, default: null },
        skipReason: { type: String, default: '' },
    },
    // ─── Status Flow ──────────────────────────────────────────────────────────
    status: {
        type: String,
        default: 'Pending',
        enum: [
            'Pending',
            'Mechanic Assigned',
            'Mechanic Start',          // mechanic left the hub and is on the way to the customer
            'Mechanic Arrived',
            'In Progress',
            "Completion Requested",
            'Work Completed',
            'Invoice Generated',
            'Completed',
            'Cancelled',
        ],
    },

    arrivedAt: { type: Date, default: null },
    mechanicStartedAt: { type: Date, default: null },

    // ─── Mechanic travel summary ──────────────────────────────────────────────
    // Cheap copy of the mechanic's Trip (Models/tripModel.js is the source of truth) so lists and
    // the timeline can show the movement without a join. Kept in sync by services/tripService.js.
    //   phase: to_customer → at_customer → to_hub → at_hub ("Arrived to Hub"; 'closed' = auto-closed)
    // This is deliberately NOT part of `status`: the invoice / payment steps depend on the
    // order sitting in Work Completed / Invoice Generated, and the mechanic usually reaches the hub
    // after those happen.
    travel: {
        employeeId: { type: mongoose.Schema.Types.ObjectId, ref: 'Employee', default: undefined },
        tripId: { type: mongoose.Schema.Types.ObjectId, ref: 'Trip', default: undefined },
        phase: { type: String, enum: ['to_customer', 'at_customer', 'to_hub', 'at_hub', 'closed', undefined], default: undefined },
        startedAt: { type: Date, default: undefined },
        arrivedAt: { type: Date, default: undefined },
        returnStartedAt: { type: Date, default: undefined },
        hubArrivedAt: { type: Date, default: undefined },
        distanceMeters: { type: Number, default: undefined },
        outboundMeters: { type: Number, default: undefined },
        returnMeters: { type: Number, default: undefined },
    },

    // ─── Work Start OTP ───────────────────────────────────────────────────────
    // pendingPhotoPath: temporary before-photo path stored here until OTP is
    // verified. On success it is moved to beforePhotos[]. On failure/expiry it
    // is deleted from disk and this field is cleared.
    workStartOtp: {
        code: { type: String, default: null },
        expiresAt: { type: Date, default: null },
        verified: { type: Boolean, default: false },
        attempts: { type: Number, default: 0 },
        pendingPhotoPath: { type: String, default: null },
    },

    // ─── Work Completion OTP ──────────────────────────────────────────────────
    // Same pattern: pendingPhotoPath holds the temp after-photo until the
    // customer's OTP confirms the work. On success it moves to afterPhotos[].
    workCompleteOtp: {
        code: { type: String, default: null },
        expiresAt: { type: Date, default: null },
        verified: { type: Boolean, default: false },
        attempts: { type: Number, default: 0 },
        pendingPhotoPath: { type: String, default: null },
    },

    workStartedAt: { type: Date, default: null },
    workCompletedAt: { type: Date, default: null },

    // ─── Confirmed Repair Photos ──────────────────────────────────────────────
    // Only populated after successful OTP verification.
    beforePhoto: { type: String, default: null },
    afterPhoto: { type: String, default: null },
    // ─── Photo Cleanup Tracking ───────────────────────────────────────────────
    photosScheduledDeleteAt: { type: Date, default: null },
    photosDeleted: { type: Boolean, default: false },

    // ─── Assignments ──────────────────────────────────────────────────────────
    assignedMechanics: [{ type: String, trim: true }],
    mechanicIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Employee' }],
    assignedVendor: { type: String, default: null, trim: true },
    vendorId: { type: mongoose.Schema.Types.ObjectId, ref: 'Vendor', default: null },
    assignedDelivery: { type: String, default: null, trim: true },
    deliveryId: { type: mongoose.Schema.Types.ObjectId, ref: 'Employee', default: null },

    // Tasks for other staff (washer, detailer…). See Controllers/jobController.js
    jobs: [{
        employeeId: { type: mongoose.Schema.Types.ObjectId, ref: 'Employee', required: true },
        name: { type: String, trim: true },
        role: { type: String, trim: true },
        task: { type: String, required: true, trim: true, maxlength: 200 },
        status: { type: String, enum: ['assigned', 'in_progress', 'done'], default: 'assigned' },
        note: { type: String, trim: true, default: '' },
        assignedAt: { type: Date, default: Date.now },
        startedAt: { type: Date, default: null },
        doneAt: { type: Date, default: null },
    }],

    referralProcessed: { type: Boolean, default: false },

    partsUsed: [
        {
            // Set when the part comes from the inventory (services/stockService.js). What it cost is in PartUse,
            // never here: customers and vendors can read the order.
            partId: { type: mongoose.Schema.Types.ObjectId, ref: 'Part', default: undefined },
            partName: { type: String, required: true, trim: true },
            quantity: { type: Number, required: true, min: 1 },
            price: { type: Number, required: true, min: 0 },
            // Meaning of these three: Utils/itemPrice.js
            discountPrice: { type: Number, default: 0, min: 0 },
            discountType: { type: String },
            effectivePrice: { type: Number, min: 0 },
        },
    ],
    serviceProvided: [
        {
            serviceName: { type: String, required: true },
            quantity: { type: Number, required: true, min: 1 },
            price: { type: Number, required: true, min: 0 },
            discountPrice: { type: Number, default: 0, min: 0 },
            discountType: { type: String },
            effectivePrice: { type: Number, min: 0 },
        },
    ],

    invoiceDate: { type: Date },

    total: {
        subTotal: { type: Number },
        total: { type: Number },
        discount: { type: Number },
        referralDiscount: { type: Number, default: 0 },
        discountType: { type: String },
        sgst: { type: Number, default: 0 },
        cgst: { type: Number, default: 0 },
        sgstRate: { type: Number, default: 0 },
        cgstRate: { type: Number, default: 0 },
        baseAmount: { type: Number, default: 0 },
        finalPayable: { type: Number, default: 0 },

        // Coupon discount, layered on top of any manual admin discount above.
        // Populated at invoice-generation time once the coupon is finalized.
        couponCode: { type: String, default: null },
        couponDiscount: { type: Number, default: 0 },
    },

    // Coupon selected by the customer. discountAmount/finalized are only
    // resolved once a real bill amount exists (at invoice generation) —
    // see updateOrderandGenerateInvoice in orderController.js.
    coupon: {
        code: { type: String, trim: true, uppercase: true, default: null },
        couponId: { type: mongoose.Schema.Types.ObjectId, ref: 'Coupon', default: null },
        discountType: { type: String, enum: ['percentage', 'flat', null], default: null },
        discountValue: { type: Number, default: 0 },
        discountAmount: { type: Number, default: 0 },
        appliedAt: { type: Date, default: null },
        finalized: { type: Boolean, default: false },
    },
    gstInvoice: {
        requested: { type: Boolean, default: false },
        businessDetails: {
            gstin: { type: String, trim: true, uppercase: true },
            businessName: { type: String, trim: true },
            businessAddress: { type: String, trim: true },
            businessCity: { type: String, trim: true },
            businessState: { type: String, trim: true },
            businessPincode: { type: String, trim: true },
        },
    },
    paymentStatus: {
        type: String,
        enum: ['unpaid', 'partial', 'paid'],
        default: 'unpaid',
    },
    paymentMethod: {
        type: String,
        enum: ['cash', 'upi', 'card', 'razorpay', 'bank_transfer', 'referral', null],
        default: null,
    },
    amountPaid: { type: Number, default: 0, min: 0 },
    balanceDue: { type: Number, default: 0, min: 0 },
    paymentDate: { type: Date, default: null },

    razorpay: {
        orderId: { type: String, default: null, trim: true },
        paymentId: { type: String, default: null, trim: true },
        paymentLinkId: { type: String, default: null, trim: true },
        paymentLinkUrl: { type: String, default: null, trim: true },
        signature: { type: String, default: null },
        status: {
            type: String,
            enum: ['created', 'sent', 'paid', 'cancelled', 'expired', null],
            default: null,
        },
        linkCreatedAt: { type: Date, default: null },
        receiptId: { type: String, default: null, trim: true },
        webhookPayload: { type: mongoose.Schema.Types.Mixed, default: null },
        hadFailedAttempt: { type: Boolean, default: false },
        pendingReferralToApply: { type: Number, default: 0 },
        pendingOriginalPayable: { type: Number, default: 0 },
    },

    cancellationReason: { type: String, default: null, trim: true },
    cancelledAt: { type: Date, default: null },
    cancelledBy: {
        role: { type: String, enum: ['user', 'admin', 'employee'], default: undefined },
        id: { type: mongoose.Schema.Types.ObjectId, default: undefined },
        name: { type: String, trim: true, default: undefined },
    },
}, {
    timestamps: true,
});

orderSchema.index({ userLocation: '2dsphere' });
orderSchema.index({ 'jobs.employeeId': 1 });
// Reminder scheduler lookups
orderSchema.index({ 'followUp.status': 1, 'followUp.remindAt': 1 });

orderSchema.pre('save', function (next) {
    if (this.total?.total != null) {
        const payableAmount = this.total.finalPayable || this.total.total || 0;
        const paid = this.amountPaid || 0;
        this.balanceDue = Math.max(0, payableAmount - paid);

        if (this.paymentMethod === 'referral' && this.status === 'Completed') {
            // Paid fully from the referral wallet: no money was collected, and nothing is due.
            this.paymentStatus = 'paid';
            this.balanceDue = 0;
        } else if (paid <= 0) {
            this.paymentStatus = 'unpaid';
        } else if (paid >= payableAmount) {
            this.paymentStatus = 'paid';
            this.balanceDue = 0;
        } else {
            this.paymentStatus = 'partial';
        }
    }
    next();
});

// Trip bookkeeping when the status changes (Work Completed → mechanic heads back to the hub,
// Cancelled → everybody still travelling turns back). Done here so EVERY path that changes the
// status — normal flow, admin force-update, cancel — is covered without touching each controller.
orderSchema.pre('save', function (next) {
    this.$locals.statusChanged = !this.isNew && this.isModified('status');
    next();
});
// Cancelling gives the parts back to the inventory, on every path that cancels. Awaited, so the stock is right
// before the answer is sent; a problem here must not undo the status change.
orderSchema.post('save', async function (doc) {
    if (!doc.$locals?.statusChanged) return;
    try {
        await (await import('../services/stockService.js')).onOrderStatusChanged(doc);
    } catch (err) {
        console.error('[order→stock] sync failed:', err.message);
    }
});
orderSchema.post('save', function (doc) {
    if (!doc.$locals?.statusChanged) return;
    import('../services/tripService.js')
        .then((m) => m.onOrderStatusChanged(doc))
        .catch((err) => console.error('[order→trip] status sync failed:', err.message));
});

// The customer's work codes reach the customer by notification only. They must never be part of an
// order sent to a client, or the mechanic's app could read them.
export const HIDE_WORK_CODES = '-workStartOtp.code -workCompleteOtp.code';
orderSchema.set('toJSON', {
    transform: (_doc, ret) => {
        if (ret.workStartOtp) delete ret.workStartOtp.code;
        if (ret.workCompleteOtp) delete ret.workCompleteOtp.code;
        return ret;
    },
});

const Order = mongoose.model('Order', orderSchema);
export default Order;