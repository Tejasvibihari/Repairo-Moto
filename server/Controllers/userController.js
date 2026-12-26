import { orderSource, setUsage } from "../services/stockService.js";
import bcrypt from "bcryptjs";
import User from "../Models/userModel.js";
import { generateReferralCode } from "../Utils/generateReferralCode.js";
import { REFERRAL_BONUS_AMOUNT, normalizeReferralCode, adminAdjustReferral, round2 } from "../Utils/referral.js";
import jwt from "jsonwebtoken";
import Order from '../Models/orderModel.js';
import BikeProfile from '../Models/bikeProfile.js';
import Employee from "../Models/employeeModel.js";
import Invoice from '../Models/invoiceModel.js';
import ManualInvoice from '../Models/manualInvoiceModel.js';
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import mongoose from "mongoose";
import { sendWelcomeEmail } from '../Utils/mailer.js';
import { localNumber, looksLikePhone, phoneMatchQuery } from "../Utils/phone.js";
import { passwordError } from "../Utils/password.js";
import Vendor from "../Models/vendorModel.js";
import { can } from "../services/roleService.js";
import { canSelfReactivate, isSuspended, signUserToken, suspendedBody, userAuthPayload } from "../Utils/userAuth.js";
import { disconnectUserChat } from "../sockets/chatSocket.js";
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);


const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const createUser = async (req, res) => {
    try {
        const {
            firstName,
            lastName,
            phone,
            email,
            password,
            accountType,
            referredBy,
            businessName,
            address,
            city,
            state,
            pincode,
            businessType
        } = req.body;

        if (!String(firstName || '').trim()) return res.status(400).json({ message: "Please enter your first name." });
        if (!localNumber(phone)) return res.status(400).json({ message: "Enter a valid 10-digit mobile number." });
        if (!EMAIL.test(String(email || '').trim())) return res.status(400).json({ message: "Enter a valid e-mail address." });
        const weak = passwordError(password);
        if (weak) return res.status(400).json({ message: weak });

        // Check for existing user
        const phoneQuery = phoneMatchQuery(phone);   // same number however it was typed (+91, spaces ...)
        const existingUser = await User.findOne({ $or: [{ phone }, { email }, ...(phoneQuery ? [phoneQuery] : [])] });
        if (existingUser) {
            const phoneTaken = existingUser.email !== (email || '').toLowerCase().trim();
            return res.status(409).json({
                message: phoneTaken && !existingUser.password
                    ? "An account with this phone number already exists. Please log in with your phone number (OTP)."
                    : "User with phone or email already exists",
            });
        }

        // Handle profile image if uploaded
        let profileImage = null;
        if (req.file) {
            profileImage = `/uploads/user/${req.file.filename}`;
        }

        // Hash password
        const hashedPassword = await bcrypt.hash(password, 10);

        // Generate a referral code
        const referralCode = generateReferralCode(firstName, phone);

        // Prepare new user data
        const newUserData = {
            firstName,
            lastName,
            phone,
            email,
            password: hashedPassword,
            referralCode,
            referralType: null,
            referredBy: referredBy || null,
            accountType,
            businessName,
            address,
            city,
            state,
            pincode,
            businessType,
            profileImage
        };

        // 🚀 Referral logic — validate the code now, credit the referrer only after the new account is saved
        let referrer = null;
        const refCode = normalizeReferralCode(referredBy);
        if (refCode) {
            referrer = await User.findOne({ referralCode: refCode });
            if (!referrer) {
                return res.status(400).json({ message: "Invalid referral code" });
            }
            newUserData.referredBy = refCode;
            newUserData.referralType = referrer.accountType;
        } else {
            newUserData.referredBy = null;
        }
        if (accountType === "personal") {
            newUserData.status = "approved"; // Set status to active for personal accounts
        }
        // Create new user
        const newUser = new User(newUserData);
        await newUser.save();

        // Referrer: +1 referral and the bonus is "pending" until this user's first paid order unlocks it
        // (see Utils/referral.js → processReferralCredit).
        if (referrer) {
            await User.updateOne({ _id: referrer._id }, {
                $inc: { referralCount: 1, pendingReferralAmount: REFERRAL_BONUS_AMOUNT },
            });
        }

        // Send welcome email
        await sendWelcomeEmail({ firstName, lastName, email, accountType, referralCode });

        res.status(201).json({
            message: "User created successfully",
            user: {
                _id: newUser._id,
                firstName: newUser.firstName,
                lastName: newUser.lastName,
                email: newUser.email,
                referralCode: newUser.referralCode,
                accountType: newUser.accountType
            }
        });

    } catch (error) {
        console.error("Error creating user:", error);
        res.status(500).json({ message: "Internal server error" });
    }
};



export const userSignIn = async (req, res) => {
    // `email` may hold an email OR a phone number (the app has one "Phone or Email" box)
    const { email, password } = req.body;

    try {
        const identifier = String(email ?? "").trim();
        const user = looksLikePhone(identifier)
            ? await User.findOne(phoneMatchQuery(identifier) || { _id: null })
            : await User.findOne({ email: identifier.toLowerCase() });
        if (!user) {
            return res.status(404).json({ message: "User not found" });
        }

        // Accounts created with a phone number have no password: they sign in with the OTP
        if (!user.password) {
            return res.status(400).json({ message: "This account signs in with a phone number. Please use OTP login.", code: "USE_OTP" });
        }

        // Verify the password
        const isPasswordValid = await bcrypt.compare(password || "", user.password);
        if (!isPasswordValid) {
            return res.status(401).json({ message: "Invalid credentials" });
        }

        if (isSuspended(user)) return res.status(403).json(suspendedBody(user));

        res.status(200).json({
            message: "Sign-in successful",
            token: signUserToken(user),
            user: userAuthPayload(user),
        });
    } catch (error) {
        console.log(error);
        res.status(500).json({ message: "Internal server error" });
    }
};

export const getAllUser = async (req, res) => {
    try {
        // Fetch all users from the database
        const users = await User.find().select("-password -otp -otpExpires"); // Exclude the password field for security

        // Return the list of users
        res.status(200).json({
            message: "Users fetched successfully",
            users,
        });
    } catch (error) {
        console.error("Error fetching users:", error);
        res.status(500).json({ message: "Internal server error" });
    }
};


const canSeeCustomers = (user) => ['users.view', 'orders.view', 'invoices.manage'].some((p) => can(user, p));

export const getAllUserByReferralCode = async (req, res) => {
    try {
        const { referalcode } = req.params;

        if (!referalcode) {
            return res.status(400).json({ success: false, message: "Referral code is required." });
        }

        // Customers, vendors and staff may only list the people who used their OWN code.
        const code = normalizeReferralCode(referalcode);
        if (!canSeeCustomers(req.user) && !can(req.user, 'referrals.manage')) {
            const Model = { User, Employee, Vendor }[req.user.model];
            const me = Model && await Model.findById(req.user._id).select('referralCode').lean();
            if (!code || normalizeReferralCode(me?.referralCode) !== code) {
                return res.status(403).json({ success: false, message: "You can only see your own referrals." });
            }
        }

        const users = await User.find({ referredBy: code })
            .select("firstName lastName email profileImage status accountType createdAt referralRewardGranted")
            .sort({ createdAt: -1 })
            .lean();

        res.status(200).json({
            success: true,
            count: users.length,
            data: users
        });
    } catch (error) {
        console.error("Error fetching referred users:", error);
        res.status(500).json({ success: false, message: "Server Error" });
    }
};


export const getUserById = async (req, res) => {
    try {
        const { userId } = req.params;

        // Validate ObjectId
        if (!mongoose.Types.ObjectId.isValid(userId)) {
            return res.status(400).json({ message: 'Invalid user ID' });
        }

        const own = req.user.model === 'User' && String(req.user._id) === userId;
        const wallet = own || can(req.user, 'referrals.manage');
        if (!own && !wallet && !canSeeCustomers(req.user)) {
            // A mechanic, delivery partner or vendor only gets the contact of a customer they are working for.
            const linked = req.user.model !== 'User' && await Order.exists({
                userId,
                $or: [{ mechanicIds: req.user._id }, { deliveryId: req.user._id }, { vendorId: req.user._id }, { 'jobs.employeeId': req.user._id }],
            });
            if (!linked) return res.status(403).json({ message: 'You do not have access to this customer.' });
            const contact = await User.findById(userId).select('firstName lastName phone profileImage accountType');
            if (!contact) return res.status(404).json({ message: 'User not found' });
            return res.status(200).json({ message: 'User fetched successfully', user: contact });
        }

        // Fetch user, excluding sensitive fields
        const user = await User.findById(userId)
            .select(`-password -otp -otpExpires -__v${own ? '' : ' -expoPushToken'}${wallet ? '' : ' -withdrawalRequests'}`);

        if (!user) {
            return res.status(404).json({ message: 'User not found' });
        }

        // Count total orders and bikes for this user (concurrent queries)
        const [totalOrders, totalBikes] = await Promise.all([
            Order.countDocuments({ userId, status: { $in: ['Work Completed', 'Invoice Generated', 'Completed'] } }),
            BikeProfile.countDocuments({ user: userId })
        ]);

        res.status(200).json({
            message: 'User fetched successfully',
            user,
            totalOrders,   // repairs done, without pending and cancelled bookings
            totalBikes,    // number of bikes registered by the user
        });
    } catch (error) {
        console.error('Error fetching user:', error);
        res.status(500).json({ message: 'Internal server error' });
    }
};


export const editUser = async (req, res) => {
    try {

        const {
            firstName,
            lastName,
            phone,
            accountType,
            businessName,
            businessType,
            address,
            city,
            state,
            pincode,
            gstin,
            currentPassword,
            newPassword,
            confirmPassword,
        } = req.body;
        let userId = req.user._id;
        // Find the user by ID
        const user = await User.findById(userId);
        if (!user) {
            return res.status(404).json({ message: "User not found" });
        }


        // Phone: must be a real mobile number that no other customer uses. It is how people sign in,
        // so changing it means it has to be verified again.
        if (phone && localNumber(phone) !== localNumber(user.phone)) {
            const next = localNumber(phone);
            if (!next) return res.status(400).json({ message: "Enter a valid 10-digit mobile number." });
            if (await User.exists({ ...phoneMatchQuery(next), _id: { $ne: userId } })) {
                return res.status(400).json({ message: "This phone number is already used by another account." });
            }
            user.phone = next;
            user.phoneVerified = false;
            user.phoneVerifiedAt = null;
        }

        // Handle profile image upload
        if (req.file) {
            // Remove the previous profile image if it exists
            if (user.profileImage) {
                // Construct the correct path for the old profile image
                const oldImagePath = path.join(__dirname, "..", "uploads", "user", path.basename(user.profileImage));
                if (fs.existsSync(oldImagePath)) {
                    fs.unlink(oldImagePath, (err) => {
                        if (err) {
                            console.error("Error deleting old profile image:", err);
                        } else {
                            console.log("Old profile image deleted successfully");
                        }
                    });
                } else {
                    console.log("Old profile image does not exist:", oldImagePath);
                }
            }

            // Set the new profile image
            user.profileImage = `/uploads/user/${req.file.filename}`;
        }

        // Update basic user fields
        user.firstName = firstName || user.firstName;
        user.lastName = lastName || user.lastName;
        if (accountType === 'personal' || accountType === 'business') user.accountType = accountType;
        // Left out = unchanged. Only a personal account has no business details.
        if (user.accountType === 'business') {
            user.businessName = businessName ?? user.businessName;
            user.businessType = businessType ?? user.businessType;
        } else {
            user.businessName = null;
            user.businessType = null;
        }
        user.address = address || user.address;
        user.city = city || user.city;
        user.state = state || user.state;
        user.pincode = pincode || user.pincode;
        user.gstin = gstin || user.gstin;

        // Handle password update
        if (currentPassword || newPassword || confirmPassword) {
            // phone-only accounts have no password yet → nothing to compare, they may simply set one
            if (user.password) {
                const isMatch = await bcrypt.compare(currentPassword || "", user.password);
                if (!isMatch) {
                    return res.status(400).json({ message: "Current password is incorrect" });
                }
            }

            if (newPassword !== confirmPassword) {
                return res.status(400).json({ message: "New password and confirmation do not match" });
            }
            const weak = passwordError(newPassword);
            if (weak) return res.status(400).json({ message: weak });

            const salt = await bcrypt.genSalt(10);
            user.password = await bcrypt.hash(newPassword, salt);
        }

        // Save the updated user to the database
        await user.save();

        // Return the updated user (excluding the password)
        const updatedUser = await User.findById(userId).select("-password -otp -otpExpires");
        res.status(200).json({
            message: "User updated successfully",
            user: updatedUser,
        });
    } catch (error) {
        if (error?.code === 11000) return res.status(400).json({ message: "This phone number is already used by another account." });
        console.error("Error updating user:", error);
        res.status(500).json({ message: "Internal server error" });
    }
};

export const getWithdraHistory = async (req, res) => {
    const { userId } = req.params;
    if (String(req.user._id) !== String(userId)) return res.status(403).json({ message: "Not allowed" });
    try {
        const user = await User.findById(userId).select("withdrawalRequests");
        if (!user) {
            return res.status(404).json({ message: "User not found" });
        }

        res.status(200).json({
            message: "Withdrawal history fetched successfully",
            withdrawalHistory: user.withdrawalRequests || [],
        });
    } catch (error) {
        console.error("Error fetching withdrawal history:", error);
        res.status(500).json({ message: "Internal server error" });
    }

}
export const withdrawRequest = async (req, res) => {
    const { upiid } = req.body;
    const amount = round2(req.body.amount);
    const { userId } = req.params;
    try {
        // A customer can only withdraw their own balance.
        if (req.user && String(req.user._id) !== String(userId)) {
            return res.status(403).json({ message: "Not allowed" });
        }
        if (!Number.isFinite(amount) || amount < 100) {
            return res.status(400).json({ message: "Minimum withdrawal is ₹100" });
        }
        if (!upiid || !String(upiid).trim()) {
            return res.status(400).json({ message: "UPI ID is required" });
        }
        const existing = await User.findById(userId, "accountType");
        if (!existing) return res.status(404).json({ message: "User not found" });
        if (existing.accountType !== "business") {
            return res.status(403).json({ message: "Only business accounts can withdraw cash. Personal credit is used at checkout." });
        }

        // Atomic: deducts only while the balance still covers it, so two taps can never overdraw.
        const user = await User.findOneAndUpdate(
            { _id: userId, referralAmount: { $gte: amount } },
            { $inc: { referralAmount: -amount }, $push: { withdrawalRequests: { amount, upiId: String(upiid).trim(), status: "pending" } } },
            { new: true }
        );
        if (!user) {
            return res.status(400).json({ message: "Invalid withdrawal amount" });
        }
        const withdrawalRequest = user.withdrawalRequests[user.withdrawalRequests.length - 1];
        res.status(200).json({
            message: "Withdrawal request submitted successfully",
            withdrawalRequest,
            availableAmount: user.referralAmount // Return the updated referral amount
        });

    } catch (error) {
        console.error("Error processing withdrawal request:", error);
        res.status(500).json({ message: "Internal server error" });
    }
}

export const updateWithdrawalStatus = async (req, res) => {
    try {
        const { userId } = req.params;
        const { requestId, status, transactionId, adminNote } = req.body;

        const user = await User.findById(userId);
        if (!user) {
            return res.status(404).json({ message: "User not found" });
        }

        const withdrawal = user.withdrawalRequests.id(requestId);
        if (!withdrawal) {
            return res.status(404).json({ message: "Withdrawal request not found" });
        }

        // 🚫 Prevent multiple updates if already finalized
        if (["rejected", "paid"].includes(withdrawal.status)) {
            return res.status(400).json({
                message: `This withdrawal has already been ${withdrawal.status} and cannot be updated again.`,
                withdrawal,
            });
        }

        if (status === "approved") {
            withdrawal.status = "approved"; // just approve, money already deducted
            withdrawal.adminNote = adminNote || withdrawal.adminNote;
            withdrawal.processedDate = new Date();
        }
        else if (status === "paid") {
            withdrawal.status = "paid";
            withdrawal.transactionId = transactionId || withdrawal.transactionId;
            withdrawal.adminNote = adminNote || withdrawal.adminNote;
            withdrawal.processedDate = new Date();

            // finalize withdrawal (add to totalWithdrawn)
            user.totalWithdrawn += withdrawal.amount;
        }
        else if (status === "rejected") {
            withdrawal.status = "rejected";
            withdrawal.adminNote = adminNote || withdrawal.adminNote;
            withdrawal.processedDate = new Date();

            // rollback: return money to referralAmount only once
            user.referralAmount += withdrawal.amount;

            // keep transaction details but set effective amount to 0 (voided)

        }

        await user.save();

        res.status(200).json({
            message: "Withdrawal request updated successfully",
            withdrawal,
            availableAmount: user.referralAmount,
            totalWithdrawn: user.totalWithdrawn,
        });
    } catch (error) {
        console.error("Error updating withdrawal request:", error);
        res.status(500).json({ message: "Server error", error: error.message });
    }
};



export const updateUserStatus = async (req, res) => {
    const { status } = req.body;
    const { userId } = req.params;
    try {
        if (!['pending', 'approved', 'suspended'].includes(status)) {
            return res.status(400).json({ message: "Invalid status" });
        }
        const user = await User.findById(userId);
        if (!user) {
            return res.status(404).json({ message: "User not found" });
        }

        user.status = status;
        user.suspendedBy = status === 'suspended' ? 'admin' : null;
        await user.save();
        if (isSuspended(user)) disconnectUserChat(req.app.get("io"), user._id);
        res.status(200).json({
            message: "User status updated successfully",
        });
    } catch (error) {
        console.error("Error updating user status:", error);
        res.status(500).json({ message: "Internal server error" });
    }
}



export const rateEmployee = async (req, res) => {
    try {
        const userId = req.user._id;
        const { orderId, employeeId, rating, comment } = req.body;

        // Validation
        if (!orderId || !employeeId || !rating) {
            return res.status(400).json({
                success: false,
                message: "orderId, employeeId and rating are required",
            });
        }

        if (rating < 1 || rating > 5) {
            return res.status(400).json({
                success: false,
                message: "Rating must be between 1 and 5",
            });
        }

        // Find order and verify it belongs to the user and is completed
        const order = await Order.findOne({
            _id: orderId,
            userId: userId,
            status: "Completed",
        });

        if (!order) {
            return res.status(404).json({
                success: false,
                message: "Order not found, not completed, or does not belong to you",
            });
        }

        // Check if employee was assigned to this order (as mechanic or delivery)
        const isMechanic = order.mechanicIds?.some(
            (id) => id.toString() === employeeId
        );
        const isDelivery = order.deliveryId?.toString() === employeeId;

        if (!isMechanic && !isDelivery) {
            return res.status(400).json({
                success: false,
                message: "Employee was not assigned to this order",
            });
        }

        // Find employee
        const employee = await Employee.findById(employeeId);
        if (!employee) {
            return res.status(404).json({
                success: false,
                message: "Employee not found",
            });
        }

        // Check if user already rated this employee for this order
        const alreadyRated = employee.ratings.some(
            (r) =>
                r.reviewer?.toString() === userId.toString() &&
                r.orderId?.toString() === orderId
        );

        if (alreadyRated) {
            return res.status(400).json({
                success: false,
                message: "You have already rated this employee for this order",
            });
        }

        // Add new rating
        employee.ratings.push({
            rating,
            reviewer: userId,
            orderId: orderId,
            comment: comment || "",
        });

        // Recalculate average rating
        const total = employee.ratings.reduce((sum, r) => sum + r.rating, 0);
        employee.averageRating = total / employee.ratings.length;

        await employee.save();

        res.status(200).json({
            success: true,
            message: "Rating submitted successfully",
            data: {
                averageRating: employee.averageRating,
                totalRatings: employee.ratings.length,
            },
        });
    } catch (error) {
        console.error("Error in rateEmployee:", error);
        res.status(500).json({
            success: false,
            message: "Internal server error",
        });
    }
};

export const getRatingStatus = async (req, res) => {
    try {
        const userId = req.user._id;
        const { orderId } = req.query;

        if (!orderId) {
            return res.status(400).json({ success: false, message: "orderId is required" });
        }

        // Find order
        const order = await Order.findOne({ _id: orderId, userId });
        if (!order) {
            return res.status(404).json({ success: false, message: "Order not found" });
        }

        // For each mechanicId on the order, check if this user already rated them
        const mechanicIds = order.mechanicIds ?? [];
        const ratingMap = {};

        for (const mechId of mechanicIds) {
            const employee = await Employee.findById(mechId).select("ratings averageRating");
            if (!employee) continue;
            const existing = employee.ratings.find(
                (r) =>
                    r.reviewer?.toString() === userId.toString() &&
                    r.orderId?.toString() === orderId
            );
            ratingMap[mechId.toString()] = existing
                ? { rated: true, rating: existing.rating, comment: existing.comment ?? "" }
                : { rated: false };
        }

        return res.status(200).json({ success: true, data: ratingMap });
    } catch (error) {
        console.error("Error in getRatingStatus:", error);
        return res.status(500).json({ success: false, message: "Internal server error" });
    }
};

// Account page on the website: e-mail + password → who it is and which actions are possible
export const findUserByEmail = async (req, res) => {
    try {
        // Defensive check: ensure req.body exists
        if (!req.body || typeof req.body !== 'object') {
            return res.status(400).json({ message: 'Invalid request format. Body is required.' });
        }

        const { email, password } = req.body;
        if (typeof email !== 'string' || typeof password !== 'string' || !email.trim() || !password) {
            return res.status(400).json({ message: 'Please enter your e-mail and password.' });
        }

        // One answer for "no such account" and "wrong password", so this cannot be used to look people up.
        const user = await User.findOne({ email: email.trim().toLowerCase() })
            .select('_id firstName lastName email status suspendedBy password');
        if (!user?.password || !await bcrypt.compare(password, user.password)) {
            return res.status(401).json({ message: 'E-mail or password is incorrect.' });
        }

        const { suspendedBy, password: _p, ...found } = user.toObject();
        res.status(200).json({
            message: 'User found',
            user: { ...found, needsSupport: isSuspended(user) && !canSelfReactivate(user) },
        });
    } catch (error) {
        console.error('Error in findUserByEmail:', error);
        res.status(500).json({ message: 'Internal server error' });
    }
};

// Verify password and perform account action: 'deactivate' or 'delete'
export const accountAction = async (req, res) => {
    try {
        // Defensive check: ensure req.body exists
        if (!req.body || typeof req.body !== 'object') {
            return res.status(400).json({ message: 'Invalid request format. Body is required.' });
        }

        const { userId, email, password, action } = req.body;
        if (!userId || typeof email !== 'string' || typeof password !== 'string' || !password || !action) {
            return res.status(400).json({ message: 'userId, email, password and action are required' });
        }

        const user = mongoose.Types.ObjectId.isValid(userId)
            ? await User.findOne({ _id: userId, email: email.trim().toLowerCase() }) : null;
        if (!user?.password || !await bcrypt.compare(password, user.password)) {
            return res.status(401).json({ message: 'E-mail or password is incorrect.' });
        }

        // Suspended by an admin: no way around it by reactivating, or by deleting and signing up again.
        if (isSuspended(user) && !canSelfReactivate(user)) {
            return res.status(403).json(suspendedBody(user));
        }

        if (action === 'deactivate') {
            user.status = 'suspended';
            user.suspendedBy = 'user';
            await user.save();
            disconnectUserChat(req.app.get("io"), user._id);
            return res.status(200).json({ message: 'Account deactivated (suspended)' });
        }

        if (action === 'delete') {
            // Remove related data where appropriate
            await BikeProfile.deleteMany({ user: user._id });
            // Bookings that will never be finished give their parts back to the inventory
            const open = await Order.find({ userId: user._id, 'partsUsed.partId': { $exists: true }, status: { $nin: ['Work Completed', 'Invoice Generated', 'Completed', 'Cancelled'] } });
            for (const order of open) await setUsage(orderSource(order), [], null, 'Customer account deleted');
            await Order.deleteMany({ userId: user._id });
            await Invoice.deleteMany({ userId: user._id });
            await ManualInvoice.deleteMany({ userId: user._id });

            // Finally, delete the user
            await User.deleteOne({ _id: user._id });

            return res.status(200).json({ message: 'Account deleted successfully' });
        }

        if (action === 'reactivate') {
            // Reactivate suspended account
            if (user.status !== 'suspended') {
                return res.status(400).json({ message: 'Account is not suspended' });
            }
            user.status = 'approved';
            user.suspendedBy = null;
            await user.save();
            return res.status(200).json({ message: 'Account reactivated successfully' });
        }

        return res.status(400).json({ message: `Invalid action. Allowed: deactivate, delete, reactivate. Got: ${action}` });
    } catch (error) {
        console.error('Error in accountAction:', error);
        res.status(500).json({ message: 'Internal server error' });
    }
};



// ─── Admin: edit a user's referral wallet ────────────────────────────────────────────────────
// PUT /api/user/admin/referral/:userId   (authAdmin)
// body: { mode: "set" | "adjust", referralAmount?, pendingReferralAmount?, referralCount?, note? }
//   set    → replace the value(s)            e.g. { mode:"set", referralAmount: 200 }
//   adjust → add (or subtract with a minus)   e.g. { mode:"adjust", referralAmount: -50, note:"duplicate credit" }
export const adminUpdateReferral = async (req, res) => {
    try {
        const { userId } = req.params;
        if (!mongoose.Types.ObjectId.isValid(userId)) return res.status(400).json({ message: "Invalid user ID" });
        const { mode = "set", note, referralAmount, pendingReferralAmount, referralCount } = req.body || {};
        if (!["set", "adjust"].includes(mode)) return res.status(400).json({ message: 'mode must be "set" or "adjust"' });

        const result = await adminAdjustReferral(userId, {
            admin: req.user, mode, note,
            changes: { referralAmount, pendingReferralAmount, referralCount },
        });
        if (result.error) return res.status(result.status).json({ message: result.error });

        const u = result.user;
        res.status(200).json({
            message: "Referral details updated",
            referral: {
                referralAmount: u.referralAmount,
                pendingReferralAmount: u.pendingReferralAmount,
                referralCount: u.referralCount,
                totalReferralEarned: u.totalReferralEarned,
                totalWithdrawn: u.totalWithdrawn,
            },
            lastAdjustment: u.referralAdjustments[u.referralAdjustments.length - 1],
        });
    } catch (error) {
        console.error("Error updating referral:", error);
        res.status(500).json({ message: "Internal server error" });
    }
};

// GET /api/user/admin/referral/:userId  (authAdmin) — wallet, withdrawals and the audit trail for one user
export const adminGetReferral = async (req, res) => {
    try {
        const { userId } = req.params;
        if (!mongoose.Types.ObjectId.isValid(userId)) return res.status(400).json({ message: "Invalid user ID" });
        const u = await User.findById(userId).select(
            "firstName lastName phone email accountType referralCode referredBy referralCount referralAmount pendingReferralAmount " +
            "totalWithdrawn totalReferralEarned totalReferralRedeemed withdrawalRequests referralAdjustments"
        ).lean();
        if (!u) return res.status(404).json({ message: "User not found" });
        const referred = await User.find({ referredBy: u.referralCode })
            .select("firstName lastName phone createdAt referralRewardGranted").sort({ createdAt: -1 }).lean();
        res.status(200).json({ user: u, referred });
    } catch (error) {
        console.error("Error fetching referral:", error);
        res.status(500).json({ message: "Internal server error" });
    }
};

// GET /api/user/admin/referral-users?q=  (authAdmin) — find a customer to edit
export const adminSearchReferralUsers = async (req, res) => {
    try {
        const q = String(req.query.q || "").trim();
        const filter = q ? { $or: [
            { firstName: new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i") },
            { lastName: new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i") },
            { phone: new RegExp(q.replace(/[^\d]/g, "") || "^$") },
            { referralCode: q.toUpperCase() },
        ] } : {};
        const users = await User.find(filter)
            .select("firstName lastName phone accountType referralCode referralCount referralAmount pendingReferralAmount")
            .sort({ referralAmount: -1, createdAt: -1 }).limit(30).lean();
        res.status(200).json({ users });
    } catch (error) {
        res.status(500).json({ message: "Internal server error" });
    }
};
