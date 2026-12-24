import mongoose from 'mongoose';

const withdrawalSchema = new mongoose.Schema({
    amount: Number,
    requestDate: { type: Date, default: Date.now },
    upiId: String,
    status: { type: String, enum: ['pending', 'approved', 'rejected', 'paid'], default: 'pending' },
    adminNote: { type: String, default: null },
    processedDate: { type: Date, default: null },
    transactionId: { type: String, default: null }
});


const referralAdjustmentSchema = new mongoose.Schema({
    adminId: { type: mongoose.Schema.Types.ObjectId },
    adminName: String,
    mode: { type: String, enum: ['set', 'adjust'] },
    before: { type: mongoose.Schema.Types.Mixed },
    after: { type: mongoose.Schema.Types.Mixed },
    note: { type: String, default: '' },
    at: { type: Date, default: Date.now },
}, { _id: true });

const userSchema = new mongoose.Schema({
    firstName: {
        type: String,
        required: true,
        trim: true,
        default: 'Customer'
    },
    lastName: {
        type: String,
        trim: true
    },
    phone: {
        type: String,
        required: true,
        unique: true,
        trim: true
    },
    // email + password are OPTIONAL: customers who sign up with their phone number (WhatsApp OTP / Firebase)
    // have neither. Uniqueness of email is a *partial* index below, so many email-less users can coexist.
    email: {
        type: String,
        lowercase: true,
        trim: true
    },
    password: {
        type: String
    },
    phoneVerified: { type: Boolean, default: false },
    phoneVerifiedAt: { type: Date, default: null },
    signupMethod: { type: String, enum: ['email', 'whatsapp', 'firebase'], default: 'email' },
    role: {
        type: String,
        default: 'user'
    },
    referralCode: {
        type: String,
        unique: true
    },
    referredBy: {
        type: String,
        default: null // store referralCode of the referrer
    },
    referralType: {
        type: String
    },
    accountType: {
        type: String,
        enum: ['personal', 'business'],
        required: true,
        default: 'personal'
    },
    businessName: {
        type: String,
        default: null
    },
    gstin: {
        type: String,
        default: null,
        trim: true,
        uppercase: true,
    },
    address: String,
    city: String,
    state: String,
    pincode: String,
    businessType: {
        type: String,
        default: null
    },
    otp: {
        type: String,
        default: null,
    },
    otpExpires: {
        type: Date,
        default: null,
    },
    profileImage: {
        type: String,
        default: null
    },
    expoPushToken: {
        type: String,
        default: null,
        trim: true,
    },
    status: {
        type: String,
        enum: ['pending', 'approved', 'suspended'],
        default: 'approved'
    },
    // Who suspended the account. Only 'user' (deactivated by the customer) may be reactivated by the
    // customer; 'admin' or empty (suspended before this field existed) needs an admin.
    suspendedBy: { type: String, enum: ['admin', 'user', null], default: null },

    // 💰 Referral amounts
    pendingReferralAmount: {
        type: Number,
        default: 0 // Amount earned but not yet unlocked
    },
    referralAmount: {
        type: Number,
        default: 0 // Usable amount
    },
    referralCount: {
        type: Number,
        default: 0
    },

    totalWithdrawn: {
        type: Number,
        default: 0
    },
    // Lifetime referral money credited to the wallet (bonuses + admin top-ups) and spent at checkout.
    totalReferralEarned: { type: Number, default: 0, min: 0 },
    totalReferralRedeemed: { type: Number, default: 0, min: 0 },
    // Set on the REFERRED user once their first paid order has paid the referrer (bonus is paid only once).
    referralRewardGranted: { type: Boolean, default: false },
    referralRewardGrantedAt: { type: Date, default: null },
    referralAdjustments: [referralAdjustmentSchema],   // admin audit trail

    withdrawalRequests: [withdrawalSchema], // history of withdrawal requests

}, { timestamps: true });

userSchema.index({ email: 1 }, { unique: true, partialFilterExpression: { email: { $type: 'string' } } });

const User = mongoose.model('User', userSchema);
export default User;
