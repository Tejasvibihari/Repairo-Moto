import { processReferralCredit } from '../Utils/referral.js';
import { can } from '../services/roleService.js';
import { clientOf } from '../Utils/channel.js';
import Order, { HIDE_WORK_CODES } from "../Models/orderModel.js";
import Employee from "../Models/employeeModel.js";
import Vendor from '../Models/vendorModel.js';
import VendorOrder from "../Models/vendorOrderModel.js";
import { sendBookingConfirmationEmail } from "../Utils/mailer.js";
import User from "../Models/userModel.js";
import Invoice from "../Models/invoiceModel.js";
import Coupon from "../Models/couponModel.js";
import { validateCoupon, computeCouponDiscount, finalizeCouponUsage } from "./couponController.js";
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import {
    createNotification,
    getAdminRecipients,
    getEmployeeRecipient,
    getUserRecipient,
    notifyOrderParties,
    actorFromReq,
} from "../services/notificationService.js";
import mongoose from "mongoose";
import {
    normalizeBookingDate,
    reserveBookingDate,
    releaseBookingDate,
} from "../Utils/bookingPolicy.js";
import { arriveAtCustomer, closeTripsForOrder } from "../services/tripService.js";
import { assertSlotBookable, istNow } from "../Utils/bookingSlots.js";
import { buildEstimatedCost } from "../Utils/estimatedCost.js";
import { nextNumber } from "../Utils/serialNumber.js";
import { gstInside, invoiceLines, lineDiscount, num, withLinePrices } from "../Utils/itemPrice.js";
import { localNumber } from "../Utils/phone.js";
import { linkLines, orderSource, saveWithStock } from "../services/stockService.js";

// ─── Helpers ──────────────────────────────────────────────────────────────────
const deleteUploadedFile = (filePath) => {
    if (filePath && fs.existsSync(filePath)) {
        try { fs.unlinkSync(filePath); } catch (_) { }
    }
};

/**
 * Generate a cryptographically random 4-digit OTP string (0000–9999).
 */
const generateOtp = () => String(crypto.randomInt(1000, 9999));

/**
 * OTP is valid for 10 minutes.
 */
const OTP_TTL_MS = 10 * 60 * 1000;
const MAX_OTP_ATTEMPTS = 5;

/**
 * Build an Invoice document from an order.
 */
const buildInvoiceData = async (order, paymentInfo) => {
    const invoiceNumber = await nextNumber('invoice');

    const {
        method,
        razorpayPaymentId = null,
        razorpayOrderId = null,
        amountPaid = 0,
        referralApplied = 0,
        isCod = false,
    } = paymentInfo;

    const { partsUsed, serviceProvided } = invoiceLines(order);

    // --- Business Details (GST Invoice) ---
    let businessDetails = null;
    if (order.gstInvoice?.requested) {
        const bd = order.gstInvoice.businessDetails || {};
        const requiredFields = ['gstin', 'businessName', 'businessAddress', 'businessCity', 'businessState', 'businessPincode'];
        const missing = requiredFields.filter(f => !bd[f]);
        if (missing.length > 0) {
            throw new Error(`GST invoice requested but missing business details: ${missing.join(', ')}`);
        }
        businessDetails = {
            gstin: bd.gstin.toUpperCase(),
            businessName: bd.businessName,
            businessAddress: bd.businessAddress,
            businessCity: bd.businessCity,
            businessState: bd.businessState,
            businessPincode: bd.businessPincode,
        };
    }

    // --- Financial totals ---
    const subTotal = order.total?.subTotal ?? 0;
    const discount = order.total?.discount ?? 0;
    const discountType = order.total?.discountType ?? '';
    const referralDiscount = isCod ? 0 : (order.total?.referralDiscount ?? 0);
    const couponCode = order.total?.couponCode ?? null;
    const couponDiscount = order.total?.couponDiscount ?? 0;
    const sgst = order.total?.sgst ?? 0;
    const cgst = order.total?.cgst ?? 0;
    const sgstRate = order.total?.sgstRate ?? 0;
    const cgstRate = order.total?.cgstRate ?? 0;
    const baseAmount = order.total?.baseAmount ?? 0;

    // Pre‑wallet total (after admin discounts + taxes)
    const totalBeforeWallet = order.total?.total ?? 0;

    // Post‑wallet payable (what the customer owes after wallet deduction)
    const finalPayable = isCod
        ? totalBeforeWallet
        : (order.total?.finalPayable ?? totalBeforeWallet);

    // Wallet amount used (only for online payments, 0 for COD)
    const walletAmountUsed = isCod ? 0 : referralApplied;

    // Actual settled amount = gateway/cash + wallet
    const totalAmountPaid = amountPaid + walletAmountUsed;

    // Payment details
    const paymentDetails = {
        method,
        razorpayPaymentId,
        razorpayOrderId,
        amountPaid,
        walletAmountUsed,
        totalSettled: totalAmountPaid,
        paymentDate: new Date(),
    };

    return {
        invoiceNumber,
        orderId: order._id,
        userId: order.userId || null,
        invoiceDate: new Date(),

        customerDetails: {
            name: order.name,
            email: order.email,
            contactNo: order.contactNo,
            address: order.address,
            city: order.city,
        },

        businessDetails, // added

        vehicleDetails: {
            brand: order.selectedBrand,
            model: order.selectedModel,
            modelName: order.modelName,
            cc: order.cc,
            bs: order.bs,
        },

        partsUsed,
        serviceProvided,

        total: {
            subTotal,
            discount,
            discountType,
            referralDiscount,
            couponCode,
            couponDiscount,
            walletAmountUsed,
            sgst,
            cgst,
            sgstRate,
            cgstRate,
            baseAmount,
            total: totalBeforeWallet,
            finalPayable,
            totalAmountPaid,
        },

        paymentDetails,

        status: 'paid',
    };
};

// ─── Order Creation ───────────────────────────────────────────────────────────

const ASAP = 'As soon as possible';
const isEmergency = (serviceType) => serviceType === 'Emergency Repair';

/** Checks shared by customer and staff bookings. Returns { error } or the clean { phone, bookingDate, time }. */
const checkBooking = (b) => {
    const emergency = isEmergency(b.serviceType);
    if (!b.name || !b.contactNo || !b.city || !b.selectedBrand || !b.selectedModel || !b.cc || !b.services?.length
        || (!emergency && (!b.preferredDate || !b.preferredTime))) {
        return { error: { message: 'Please fill all required fields.' } };
    }
    if (!String(b.address || '').trim()) return { error: { message: 'Please enter the address.' } };
    const phone = localNumber(b.contactNo);
    if (!phone) return { error: { message: 'Enter a valid 10-digit mobile number.' } };
    const today = istNow().ymd;
    const bookingDate = normalizeBookingDate(b.preferredDate || (emergency && today));
    if (!bookingDate) return { error: { code: 'INVALID_DATE', message: 'Booking date must use YYYY-MM-DD format.' } };
    if (bookingDate < today) return { error: { code: 'INVALID_DATE', message: 'The booking date has already passed.' } };
    return { phone, bookingDate, time: b.preferredTime || ASAP };
};

// ─── Cancellation + status-change helpers ─────────────────────────────────────

const MIN_CANCEL_REASON = 5;
const MAX_CANCEL_REASON = 300;

/**
 * Mutates `order` into the cancelled state. Returns an error string (and leaves
 * the order untouched) when the cancellation is not allowed / reason is bad.
 */
const applyCancellation = (order, { reason, actor, force = false }) => {
    const cleaned = String(reason || '').trim();
    if (cleaned.length < MIN_CANCEL_REASON) {
        return `Please provide a cancellation reason (at least ${MIN_CANCEL_REASON} characters).`;
    }
    if (cleaned.length > MAX_CANCEL_REASON) {
        return `Cancellation reason must be ${MAX_CANCEL_REASON} characters or fewer.`;
    }
    if (order.status === 'Cancelled') return 'Order is already cancelled';
    if (!force) {
        const nonCancellable = ['Mechanic Arrived', 'In Progress', 'Completion Requested', 'Work Completed', 'Invoice Generated', 'Completed'];
        if (nonCancellable.includes(order.status)) {
            return `Cannot cancel order with status "${order.status}"`;
        }
    }
    order.status = 'Cancelled';
    order.cancellationReason = cleaned;
    order.cancelledAt = new Date();
    order.cancelledBy = { role: actor.role, id: actor.userId, name: actor.name };
    return null;
};

/** Moving an order OUT of Cancelled (force update) must not keep a stale reason. */
const clearCancellation = (order) => {
    if (order.status !== 'Cancelled') {
        order.cancellationReason = null;
        order.cancelledAt = null;
        order.cancelledBy = undefined;
    }
};

const cancelledByLabel = (order) => {
    const by = order.cancelledBy;
    if (!by?.role) return null;
    if (by.role === 'user') return 'the customer';
    return by.name || (by.role === 'admin' ? 'admin' : 'staff');
};

/** Same message set for cancel / status update / force update so nobody gets a different story. */
const notifyStatusChange = async (order, { actor, status }) => {
    const ref = { userId: actor.userId, userModel: actor.userModel };

    if (status === 'Cancelled') {
        const who = cancelledByLabel(order);
        const reasonText = order.cancellationReason ? ` Reason: ${order.cancellationReason}` : '';
        return notifyOrderParties(order, {
            type: 'order_cancelled',
            actor: ref,
            data: { cancellationReason: order.cancellationReason },
            user: {
                title: '❌ Order Cancelled',
                body: `Your order #${order.orderId} has been cancelled${actor.role === 'user' ? '' : ' by Repairo Moto'}.${reasonText}`,
            },
            staff: {
                title: '❌ Order Cancelled',
                body: `Order #${order.orderId} was cancelled${who ? ` by ${who}` : ''}.${reasonText}`,
            },
        });
    }

    return notifyOrderParties(order, {
        type: 'order_update',
        actor: ref,
        user: {
            title: '🛵 Order Status Updated',
            body: `Your order #${order.orderId} status has changed to ${status}.`,
        },
        staff: {
            title: '🛵 Order Status Updated',
            body: `Order #${order.orderId} moved to ${status}.`,
        },
    });
};

export const createManualOrder = async (req, res) => {
    try {
        const {
            name, contactNo, email, city, selectedBrand, selectedModel,
            modelName, cc, bs, services, serviceType, otherService,
            preferredDate, preferredTime, issues, coupon, address,
            userLocation, isWithinServiceArea, distanceFromCenter,
            serviceIds,
        } = req.body;

        const { error: bookingError, phone, bookingDate, time } = checkBooking(req.body);
        if (bookingError) return res.status(400).json(bookingError);

        // Optional: same server-side estimate as a customer booking when service ids are sent.
        const { estimatedCost, error: estimateError } = await buildEstimatedCost({ serviceIds, selectedBrand, selectedModel });
        if (estimateError) return res.status(400).json({ code: 'SERVICE_UNAVAILABLE', message: estimateError });

        const orderId = await nextNumber('order');

        const orderData = {
            orderId, name, contactNo: phone,
            channel: `staff_${clientOf(req)}`,
            email: email || '',
            city: city.toUpperCase(),
            address: address || '',
            selectedBrand, selectedModel,
            modelName: modelName || '',
            cc, bs: bs || '',
            services: services || [],
            serviceType: serviceType || 'Schedule Repair',
            otherService: otherService || '',
            preferredDate: new Date(bookingDate),
            preferredTime: time,
            issues: issues || '',
        };

        if (userLocation?.coordinates?.length === 2) {
            orderData.userLocation = userLocation;
            orderData.isWithinServiceArea = isWithinServiceArea ?? false;
            orderData.distanceFromCenter = distanceFromCenter || 0;
        }

        if (estimatedCost) {
            orderData.estimatedCost = estimatedCost;
            orderData.estimatedBudget = String(estimatedCost.total);
        }

        // ── Optional coupon at booking time ────────────────────────────────
        // Only the intent is stored here; the actual discount amount is
        // resolved once real pricing exists (invoice generation).
        if (coupon) {
            const couponDoc = await Coupon.findOne({ code: String(coupon).trim().toUpperCase() });
            const { valid, message } = validateCoupon(couponDoc, { serviceType: orderData.serviceType });
            if (!valid) {
                return res.status(400).json({ message: `Coupon error: ${message}` });
            }
            orderData.coupon = {
                code: couponDoc.code,
                couponId: couponDoc._id,
                discountType: couponDoc.discountType,
                discountValue: couponDoc.discountValue,
                appliedAt: new Date(),
            };
        }

        const newOrder = new Order(orderData);
        const savedOrder = await newOrder.save();

        return res.status(201).json({ message: 'Order Confirmed!', data: savedOrder });
    } catch (error) {
        console.error("Error Creating Order:", error);
        return res.status(500).json({ message: 'Server error while creating Order' });
    }
};

export const userOrder = async (req, res) => {
    let reservation = null;
    try {
        const {
            name, contactNo, email, city, address, selectedBrand, selectedModel,
            modelName, cc, bs, services, serviceType, otherService,
            preferredDate, preferredTime, issues, coupon,
            userLocation, isWithinServiceArea, distanceFromCenter,
            serviceIds,
        } = req.body;

        const userId = req.user._id;

        const { error: bookingError, phone, bookingDate, time } = checkBooking(req.body);
        if (bookingError) return res.status(400).json(bookingError);

        // Estimated cost from the admin-managed brand + model price list. Computed server side
        // (the app only sends the chosen service ids) and BEFORE the date is reserved below, so a
        // rejected request never holds a booking count.
        const { estimatedCost, error: estimateError } = await buildEstimatedCost({ serviceIds, selectedBrand, selectedModel });
        if (estimateError) return res.status(400).json({ code: 'SERVICE_UNAVAILABLE', message: estimateError });

        // Admin-managed time slots: the time must be an enabled slot with room left.
        // Checked before reserving the date so a rejected slot never holds a booking count.
        const slotCheck = await assertSlotBookable({ ymd: bookingDate, preferredTime, serviceType });

        const user = await User.findById(userId);
        if (!user) return res.status(404).json({ message: 'User not found' });

        // Checked before the date is reserved, so a wrong coupon never holds a booking count.
        let couponDoc = null;
        if (coupon) {
            couponDoc = await Coupon.findOne({ code: String(coupon).trim().toUpperCase() });
            const { valid, message } = validateCoupon(couponDoc, { userId, serviceType });
            if (!valid) return res.status(400).json({ message: `Coupon error: ${message}` });
        }

        reservation = await reserveBookingDate(bookingDate);

        const orderId = await nextNumber('order');

        const orderPayload = {
            orderId, userId, name, contactNo: phone,
            channel: `customer_${clientOf(req)}`,
            email: email || user.email,
            city: city.toUpperCase(),
            address,
            userLocation: (userLocation?.coordinates?.length === 2) ? userLocation : undefined,
            isWithinServiceArea: isWithinServiceArea ?? false,
            distanceFromCenter: distanceFromCenter || 0,
            selectedBrand, selectedModel, serviceType,
            modelName: modelName || '',
            cc, bs: bs || '',
            services: services || [],
            otherService: otherService || '',
            preferredDate: new Date(bookingDate),
            preferredTime: slotCheck.value || time, // canonical "08:00 AM" when a slot matched
            issues: issues || '',
            // status and referralProcessed always start at their defaults; the client cannot choose them
        };

        if (estimatedCost) {
            orderPayload.estimatedCost = estimatedCost;
            orderPayload.estimatedBudget = String(estimatedCost.total);
        }

        // ── Optional coupon at booking time ────────────────────────────────
        // Only the intent is stored here; the actual discount amount is
        // resolved once real pricing exists (invoice generation).
        if (couponDoc) {
            orderPayload.coupon = {
                code: couponDoc.code,
                couponId: couponDoc._id,
                discountType: couponDoc.discountType,
                discountValue: couponDoc.discountValue,
                appliedAt: new Date(),
            };
        }

        const newOrder = new Order(orderPayload);

        const savedOrder = await newOrder.save();
        reservation = null;
        await sendBookingConfirmationEmail(savedOrder, user.email);

        await notifyOrderParties(savedOrder, {
            type: 'new_order',
            actor: { userId, userModel: 'User' },
            user: {
                title: '✅ Booking Received',
                body: `Your booking #${savedOrder.orderId} is confirmed. We'll assign a mechanic shortly.`,
            },
            staff: {
                title: '🛵 New Order Received',
                body: `#${savedOrder.orderId} · ${savedOrder.selectedBrand} ${savedOrder.selectedModel} · ${savedOrder.serviceType}`,
            },
        });

        return res.status(201).json({ message: 'Order Confirmed!', data: savedOrder });
    } catch (error) {
        if (reservation?.reserved) await releaseBookingDate(reservation.date).catch(() => { });
        if (error.code === 'STORE_CLOSED' || error.code === 'DAILY_LIMIT_REACHED' || error.code === 'INVALID_DATE' || String(error.code).startsWith('SLOT_')) {
            return res.status(error.status || 409).json({ success: false, code: error.code, message: error.message, ...(error.details || {}) });
        }
        console.error("Error Creating Order:", error);
        return res.status(500).json({ message: 'Server error while creating Order' });
    }
};

// ─── Order Retrieval ──────────────────────────────────────────────────────────

// { Pending: 3, Completed: 12, … } for the same list, whatever status is being filtered
const countByStatus = async ({ status, ...filter }) => {
    const match = Order.find(filter).cast(Order);
    const rows = await Order.aggregate([{ $match: match }, { $group: { _id: '$status', n: { $sum: 1 } } }]);
    return Object.fromEntries(rows.map((r) => [r._id, r.n]));
};

export const getAllBookings = async (req, res) => {
    try {
        const {
            page = 1, limit = 10,
            status, serviceType, assignedMechanic, mechanicId,
            assignedVendor, vendorId, assignedDelivery, deliveryId,
            isWithinServiceArea, referralProcessed, selectedBrand, selectedModel, city,
            fromDate, toDate, dateField = 'createdAt',
            q, sort = 'createdAt:desc',
        } = req.query;

        const filter = {};
        if (status) filter.status = status;
        if (serviceType) filter.serviceType = serviceType;
        if (mechanicId) filter.mechanicIds = mechanicId;
        if (assignedMechanic) filter.assignedMechanics = assignedMechanic;
        if (assignedDelivery) filter.assignedDelivery = assignedDelivery;
        if (deliveryId) filter.deliveryId = deliveryId;
        if (assignedVendor) filter.assignedVendor = assignedVendor;
        if (vendorId) filter.vendorId = vendorId;
        if (isWithinServiceArea !== undefined) filter.isWithinServiceArea = isWithinServiceArea === 'true';
        if (referralProcessed !== undefined) filter.referralProcessed = referralProcessed === 'true';
        if (selectedBrand) filter.selectedBrand = selectedBrand;
        if (selectedModel) filter.selectedModel = selectedModel;
        if (city) filter.city = city.toUpperCase();
        if (fromDate || toDate) {
            filter[dateField] = {};
            // Plain dates mean whole days in India, so the last day is included.
            const plain = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d);
            if (fromDate) filter[dateField].$gte = new Date(plain(fromDate) ? `${fromDate}T00:00:00+05:30` : fromDate);
            if (toDate) filter[dateField].$lte = new Date(plain(toDate) ? `${toDate}T23:59:59.999+05:30` : toDate);
        }
        if (q) {
            const like = { $regex: String(q).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' };
            filter.$or = [{ orderId: like }, { name: like }, { email: like }, { contactNo: like }];
        }

        const pageNum = parseInt(page, 10);
        const limitNum = parseInt(limit, 10);
        const skip = (pageNum - 1) * limitNum;

        let sortCriteria = {};
        if (sort) {
            const [sortField, sortOrder] = sort.split(':');
            sortCriteria[sortField] = sortOrder === 'desc' ? -1 : 1;
        } else {
            sortCriteria = { createdAt: -1 };
        }

        const [orders, totalCount, statusCounts] = await Promise.all([
            Order.find(filter).select(HIDE_WORK_CODES).sort(sortCriteria).skip(skip).limit(limitNum).lean(),
            Order.countDocuments(filter),
            countByStatus(filter),
        ]);

        return res.status(200).json({
            success: true,
            data: orders,
            pagination: {
                currentPage: pageNum,
                totalPages: Math.ceil(totalCount / limitNum),
                totalItems: totalCount,
                itemsPerPage: limitNum,
            },
            statusCounts,
        });
    } catch (error) {
        console.error("Error fetching bookings:", error);
        return res.status(500).json({ message: 'Server error while fetching bookings' });
    }
};

export const getOrderById = async (req, res) => {
    try {
        const order = await Order.findById(req.params.id)
            .populate("userId", "firstName lastName email phone referralAmount accountType")
            .populate("mechanicIds", "firstName lastName phone profileImage");

        if (!order) return res.status(404).json({ message: 'Order not found' });
        return res.status(200).json(order);
    } catch (error) {
        console.error("Error fetching booking:", error);
        return res.status(500).json({ message: 'Server error while fetching order' });
    }
};

export const getOrderByUserId = async (req, res) => {
    try {
        const userId = req.user?._id;
        if (!userId) return res.status(401).json({ message: 'User not authenticated' });

        const orders = await Order.find({ userId });
        if (!orders.length) return res.status(404).json({ message: 'No orders found' });

        return res.status(200).json({ message: 'Orders fetched successfully', orders });
    } catch (error) {
        console.error("Error Fetching Orders:", error);
        return res.status(500).json({ message: 'Server error while fetching orders' });
    }
};

// ─── Assignment Controllers ───────────────────────────────────────────────────

export const updateMechanic = async (req, res) => {
    try {
        const { id } = req.params;
        const { mechanicIds } = req.body;

        if (!mechanicIds || !Array.isArray(mechanicIds) || mechanicIds.length === 0) {
            return res.status(400).json({ message: "mechanicIds array with at least one ID is required" });
        }

        const mechanics = await Employee.find({ _id: { $in: mechanicIds }, position: 'mechanic' });
        if (mechanics.length !== mechanicIds.length) {
            const foundIds = mechanics.map(m => m._id.toString());
            const missing = mechanicIds.filter(id => !foundIds.includes(id));
            return res.status(404).json({ message: `Mechanics not found: ${missing.join(', ')}` });
        }

        const order = await Order.findById(id).populate("userId");
        if (!order) return res.status(404).json({ message: "Order not found" });

        const forbiddenStatuses = ["Work Completed", "Invoice Generated", "Completed", "Cancelled"];
        if (forbiddenStatuses.includes(order.status)) {
            return res.status(400).json({
                message: `Cannot assign mechanics. Order is already ${order.status.toLowerCase()}.`,
            });
        }

        const previousMechanicIds = (order.mechanicIds || []).map(String);
        // A mechanic who is already on the road keeps his "Mechanic Start" status when the admin merely
        // adds / swaps someone else; if HE is taken off, the order goes back to "Mechanic Assigned".
        const starterId = order.status === 'Mechanic Start' ? String(order.travel?.employeeId || '') : '';
        const starterKept = !!starterId && mechanics.some(m => String(m._id) === starterId);
        order.mechanicIds = mechanics.map(m => m._id);
        order.assignedMechanics = mechanics.map(m => `${m.firstName} ${m.lastName}`);
        order.status = starterKept ? "Mechanic Start" : "Mechanic Assigned";
        if (starterId && !starterKept) order.travel = undefined;
        await order.save();

        const actor = actorFromReq(req);
        const actorRef = { userId: actor.userId, userModel: actor.userModel };
        const newIds = mechanics.map(m => String(m._id));

        // Mechanics taken off a running order stop being a "trip" for it (distance so far is kept)
        const removedIds = previousMechanicIds.filter(id => !newIds.includes(id));
        if (removedIds.length) {
            await closeTripsForOrder(order._id, removedIds, 'reassigned')
                .catch(e => console.error('close trips on reassign failed:', e.message));
        }

        // Newly assigned mechanics
        for (const mechanic of mechanics.filter(m => !previousMechanicIds.includes(String(m._id)))) {
            await createNotification({
                type: 'mechanic_assigned',
                title: '🛵 New Order Assigned',
                body: `#${order.orderId} · ${order.selectedBrand} ${order.selectedModel} · ${order.serviceType}`,
                recipients: getEmployeeRecipient(mechanic._id, 'mechanic'),
                orderId: order._id,
                data: { orderId: order._id.toString(), screenOrderId: order.orderId },
                triggeredBy: actorRef,
            }).catch(e => console.error('mechanic_assigned notify failed:', e));
        }

        // Mechanics who were taken off this order
        for (const removedId of previousMechanicIds.filter(id => !newIds.includes(id))) {
            await createNotification({
                type: 'order_update',
                title: '📋 Order Unassigned',
                body: `You are no longer assigned to order #${order.orderId}.`,
                recipients: getEmployeeRecipient(removedId, 'mechanic'),
                orderId: order._id,
                data: { orderId: order._id.toString(), screenOrderId: order.orderId },
                triggeredBy: actorRef,
            }).catch(e => console.error('unassign notify failed:', e));
        }

        // Customer
        const mechanicNames = mechanics.map(m => `${m.firstName} ${m.lastName}`).join(', ');
        await notifyOrderParties(order, {
            type: 'mechanic_assigned',
            actor: actorRef,
            user: {
                title: '🛵 Mechanic(s) Assigned',
                body: `${mechanicNames} ${mechanics.length === 1 ? 'has' : 'have'} been assigned to your order #${order.orderId}.`,
            },
            // Admins / managers / vendor / delivery get an FYI (mechanics already got their own message above)
            staff: {
                title: '👨‍🔧 Mechanic Assigned',
                body: `${mechanicNames} assigned to order #${order.orderId}.`,
            },
            skipRoles: ['mechanic'],
        });

        return res.status(200).json({
            message: `${mechanics.length} mechanic(s) assigned successfully.`,
            data: order,
        });
    } catch (error) {
        console.error("Error updating mechanics:", error);
        return res.status(500).json({ message: "Server error while updating mechanics" });
    }
};

export const updateDelivery = async (req, res) => {
    try {
        const { id } = req.params;
        const { deliveryId } = req.body;

        if (!deliveryId) return res.status(400).json({ message: "Delivery person ID is required" });

        const deliveryPerson = await Employee.findById(deliveryId);
        if (!deliveryPerson) return res.status(404).json({ message: "Delivery person not found" });
        if (deliveryPerson.position !== 'delivery') {
            return res.status(400).json({ message: `${deliveryPerson.firstName} is not a delivery person. Choose someone with the delivery role.` });
        }

        const order = await Order.findById(id);
        if (!order) return res.status(404).json({ message: "Order not found" });

        const forbiddenStatuses = ["Work Completed", "Invoice Generated", "Completed", "Cancelled"];
        if (forbiddenStatuses.includes(order.status)) {
            return res.status(400).json({
                message: `Cannot assign delivery person. Order is already ${order.status.toLowerCase()}.`,
            });
        }

        order.assignedDelivery = `${deliveryPerson.firstName} ${deliveryPerson.lastName}`;
        order.deliveryId = deliveryPerson._id;
        await order.save();

        const deliveryRecipients = getEmployeeRecipient(deliveryPerson._id, 'delivery');
        await createNotification({
            type: 'delivery_assigned',
            title: '🛵 New Order Assigned',
            body: `#${order.orderId} · ${order.selectedBrand} ${order.selectedModel} · ${order.serviceType}`,
            recipients: deliveryRecipients,
            orderId: order._id,
            data: { orderId: order._id.toString(), screenOrderId: order.orderId },
            triggeredBy: { userId: req.user._id, userModel: req.user.model },
        });

        res.status(200).json({ message: "Delivery person assigned successfully.", data: order });
    } catch (error) {
        console.error("Error updating delivery person:", error);
        res.status(500).json({ message: "Server error while updating delivery person" });
    }
};

export const updateVendor = async (req, res) => {
    try {
        const { id } = req.params;
        const { vendorId } = req.body;

        if (!vendorId) return res.status(400).json({ message: "Vendor ID is required" });

        const vendor = await Vendor.findById(vendorId);
        if (!vendor) return res.status(404).json({ message: "Vendor not found" });

        const current = await Order.findById(id).select('status').lean();
        if (current && ['Work Completed', 'Invoice Generated', 'Completed', 'Cancelled'].includes(current.status)) {
            return res.status(400).json({ message: `Cannot assign a vendor. Order is already ${current.status.toLowerCase()}.` });
        }

        const updatedOrder = await Order.findByIdAndUpdate(
            id,
            { assignedVendor: `${vendor.firstName} ${vendor.lastName}`, vendorId: vendor._id },
            { new: true }
        );
        if (!updatedOrder) return res.status(404).json({ message: "Order not found" });

        const actor = req.user ? actorFromReq(req) : null;
        await createNotification({
            type: 'order_assigned',
            title: '📦 New Order Assigned',
            body: `#${updatedOrder.orderId} · ${updatedOrder.selectedBrand} ${updatedOrder.selectedModel} · ${updatedOrder.serviceType}`,
            recipients: [{ userId: vendor._id, userModel: 'Vendor', role: 'vendor' }],
            orderId: updatedOrder._id,
            data: { orderId: updatedOrder._id.toString(), screenOrderId: updatedOrder.orderId },
            triggeredBy: actor ? { userId: actor.userId, userModel: actor.userModel } : null,
        }).catch(e => console.error('vendor assign notify failed:', e));

        res.status(200).json({ message: "Vendor updated successfully", data: updatedOrder });
    } catch (error) {
        console.error("Error updating vendor:", error);
        res.status(500).json({ message: "Server error while updating vendor" });
    }
};

export const updateOrderStatus = async (req, res) => {
    try {
        const { id } = req.params;
        const { status, reason } = req.body;

        // Payment status on its own: "paid" records the full amount as cash and makes the invoice.
        if (!status && req.body.paymentStatus) {
            if (req.body.paymentStatus === 'paid') {
                req.body = {};
                return markPaidCod(req, res);
            }
            return res.status(400).json({ message: 'Only "paid" can be recorded here. A received payment cannot be undone.' });
        }
        if (!status) return res.status(400).json({ message: "Status is required" });

        const restrictedStatuses = [
            "Mechanic Assigned", "Mechanic Start", "Mechanic Arrived", "In Progress", "Completion Requested",
            "Work Completed", "Invoice Generated", "Completed",
        ];
        if (restrictedStatuses.includes(status)) {
            return res.status(400).json({
                message: `Status "${status}" cannot be set manually. Use the dedicated endpoint for this transition.`,
            });
        }

        const order = await Order.findById(id);
        if (!order) return res.status(404).json({ message: "Order not found" });

        const actor = actorFromReq(req);
        const wasCancelled = order.status === 'Cancelled';

        if (status === 'Cancelled') {
            const err = applyCancellation(order, { reason, actor });
            if (err) return res.status(400).json({ message: err });
        } else {
            if (!['Pending', 'Mechanic Assigned', 'Mechanic Start', 'Mechanic Arrived', 'Cancelled'].includes(order.status)) {
                return res.status(400).json({ message: `Work has already started. An order in "${order.status}" cannot go back to ${status}.` });
            }
            order.status = status;
            clearCancellation(order);
        }
        await order.save();
        if (status === 'Cancelled' && !wasCancelled) {
            await releaseBookingDate(order.preferredDate?.toISOString().slice(0, 10));
        }

        await notifyStatusChange(order, { actor, status });

        return res.status(200).json({ message: "Order status updated successfully", data: order });
    } catch (error) {
        console.error("Error updating order status:", error);
        return res.status(500).json({ message: "Server error while updating order status" });
    }
};

// ─── Step 1 — Mechanic Confirms Arrival ──────────────────────────────────────

export const confirmMechanicArrival = async (req, res) => {
    try {
        const { id } = req.params;
        const order = await Order.findById(id);
        if (!order) return res.status(404).json({ message: 'Order not found' });

        // Normal flow is Mechanic Start → Mechanic Arrived. Mechanic Assigned is still accepted so an
        // older app build (or a mechanic who forgot to tap Start) is never blocked — that trip simply
        // has no recorded distance.
        if (order.status !== 'Mechanic Start' && order.status !== 'Mechanic Assigned') {
            return res.status(400).json({
                message: `Cannot confirm arrival. Current status is "${order.status}".`,
            });
        }

        order.status = 'Mechanic Arrived';
        order.arrivedAt = new Date();
        await order.save();

        // Close the outbound leg: the distance up to the customer's door is now final.
        // The app sends its current position in the body so the last stretch is counted too.
        await arriveAtCustomer({ orderId: order._id, role: 'mechanic', lat: req.body?.lat, lng: req.body?.lng })
            .catch(e => console.error('Trip arrival sync failed:', e.message));

        if (order.userId) {
            const userRecipient = getUserRecipient(order.userId);
            await createNotification({
                type: 'mechanic_arrived',
                title: '📍 Mechanic Has Arrived',
                body: `Your mechanic has arrived for order #${order.orderId}. They will start work shortly.`,
                recipients: userRecipient,
                orderId: order._id,
                data: { orderId: order._id.toString(), screenOrderId: order.orderId },
            });
        }

        await notifyOrderParties(order, {
            type: 'mechanic_arrived',
            staff: { title: '📍 Mechanic Arrived', body: `Mechanic has arrived for order #${order.orderId}.` },
            skipRoles: ['mechanic'],
        });

        return res.status(200).json({ message: 'Arrival confirmed.', data: order });
    } catch (error) {
        console.error('Error confirming mechanic arrival:', error);
        return res.status(500).json({ message: 'Server error' });
    }
};

// ─── Step 2 — Request Work Start: Upload temp before-photo + send OTP ────────
/**
 * @route   POST /api/admin/order/:id/request-work-start
 * @desc    Mechanic uploads before-photo (stored as TEMP) and triggers OTP to customer.
 *          Photo is saved to a temp path. It is only moved to beforePhotos[] on
 *          successful OTP verification in verifyWorkStart.
 *          If this endpoint is called again (retry/resend), any existing temp photo
 *          is deleted and replaced with the new one.
 * @files   beforePhoto (multipart, image)
 * @access  Employee (mechanic)
 */
export const requestWorkStart = async (req, res) => {
    let uploadedFilePath = req.file?.path || null;
    try {
        const { id } = req.params;
        const order = await Order.findById(id);
        if (!order) {
            deleteUploadedFile(uploadedFilePath);
            return res.status(404).json({ message: 'Order not found' });
        }

        if (order.status !== 'Mechanic Arrived') {
            deleteUploadedFile(uploadedFilePath);
            return res.status(400).json({
                message: `Cannot request work start. Current status is "${order.status}".`,
            });
        }

        if (!req.file) {
            return res.status(400).json({ message: 'Before-repair photo is required.' });
        }

        // ── Delete old pending temp photo if one exists ───────────────────────
        // This handles the case where the mechanic retries or the app was killed
        // mid-flow (photo uploaded but OTP never verified).
        if (order.workStartOtp?.pendingPhotoPath) {
            deleteUploadedFile(order.workStartOtp.pendingPhotoPath);
        }
        // If a confirmed beforePhoto already exists, delete it (we're replacing)
        if (order.beforePhoto) {
            deleteUploadedFile(order.beforePhoto);
        }

        // Generate OTP
        const otp = generateOtp();

        // Store temp photo path alongside OTP — NOT in beforePhotos yet
        order.workStartOtp = {
            code: otp,
            expiresAt: new Date(Date.now() + OTP_TTL_MS),
            verified: false,
            attempts: 0,
            pendingPhotoPath: uploadedFilePath,   // ← temp storage
        };
        await order.save();

        // Send OTP to the user via push notification
        if (order.userId) {
            const userRecipient = getUserRecipient(order.userId);
            await createNotification({
                type: 'work_start_otp',
                title: '🔑 Confirm Work Start',
                body: `Your mechanic is ready to start work on order #${order.orderId}. Your OTP is: ${otp}`,
                recipients: userRecipient,
                orderId: order._id,
                data: {
                    orderId: order._id.toString(),
                    screenOrderId: order.orderId,
                    otp,
                },
            });
        }

        return res.status(200).json({
            message: 'Photo uploaded. OTP sent to customer for work start confirmation.',
        });
    } catch (error) {
        // Photo was uploaded but something failed — delete the temp file
        deleteUploadedFile(uploadedFilePath);
        console.error('Error requesting work start:', error);
        return res.status(500).json({ message: 'Server error' });
    }
};

// ─── Step 2b — Resend Work Start OTP (reuses existing temp photo) ─────────────
/**
 * @route   POST /api/admin/order/:id/resend-work-start-otp
 * @desc    Regenerates OTP. The pendingPhotoPath from a prior requestWorkStart
 *          call is preserved — no new photo upload needed.
 * @access  Employee (mechanic)
 */
export const resendWorkStartOtp = async (req, res) => {
    try {
        const order = await Order.findById(req.params.id);
        if (!order) return res.status(404).json({ message: 'Order not found' });

        if (order.status !== 'Mechanic Arrived') {
            return res.status(400).json({ message: `Cannot resend OTP at status "${order.status}".` });
        }

        // Must have a pending photo already (from a prior requestWorkStart call)
        if (!order.workStartOtp?.pendingPhotoPath) {
            return res.status(400).json({
                message: 'No pending photo found. Please restart the work start flow.',
            });
        }

        const otp = generateOtp();
        order.workStartOtp = {
            ...order.workStartOtp.toObject?.() || order.workStartOtp,
            code: otp,
            expiresAt: new Date(Date.now() + OTP_TTL_MS),
            verified: false,
            attempts: 0,
            // pendingPhotoPath is preserved — no new upload
        };
        await order.save();

        if (order.userId) {
            const userRecipient = getUserRecipient(order.userId);
            await createNotification({
                type: 'work_start_otp',
                title: '🔑 New OTP — Confirm Work Start',
                body: `New OTP for order #${order.orderId}: ${otp}`,
                recipients: userRecipient,
                orderId: order._id,
                data: { orderId: order._id.toString(), screenOrderId: order.orderId, otp },
            });
        }

        return res.status(200).json({ message: 'Work start OTP resent.' });
    } catch (error) {
        console.error('Error resending work start OTP:', error);
        return res.status(500).json({ message: 'Server error' });
    }
};

// ─── Step 3 — Verify Work Start OTP ──────────────────────────────────────────
/**
 * @route   POST /api/admin/order/:id/verify-work-start
 * @desc    Mechanic submits customer OTP. On success the temp photo is moved
 *          to beforePhotos[] and status advances to "In Progress".
 *          On failure the temp photo stays until the mechanic retries or
 *          explicitly re-initiates the flow.
 * @body    { otp: string }
 * @access  Employee (mechanic)
 */
export const verifyWorkStart = async (req, res) => {
    try {
        const { id } = req.params;
        const { otp } = req.body;
        if (!otp) return res.status(400).json({ message: 'OTP is required.' });

        const order = await Order.findById(id);
        if (!order) return res.status(404).json({ message: 'Order not found' });

        if (order.status !== 'Mechanic Arrived') {
            return res.status(400).json({
                message: `Cannot verify work start. Current status is "${order.status}".`,
            });
        }

        const workStartOtp = order.workStartOtp;

        if (!workStartOtp?.pendingPhotoPath) {
            return res.status(400).json({
                message: 'No pending photo found. Please initiate the work start flow again.',
            });
        }

        if ((workStartOtp.attempts || 0) >= MAX_OTP_ATTEMPTS) {
            // Clean up the pending photo since max attempts exhausted
            deleteUploadedFile(workStartOtp.pendingPhotoPath);
            order.workStartOtp.pendingPhotoPath = null;
            await order.save();
            return res.status(429).json({ message: 'Too many incorrect attempts. Please retake the photo and restart.' });
        }

        if (!workStartOtp.expiresAt || new Date() > workStartOtp.expiresAt) {
            // OTP expired — delete stale photo so mechanic must retake
            deleteUploadedFile(workStartOtp.pendingPhotoPath);
            order.workStartOtp.pendingPhotoPath = null;
            await order.save();
            return res.status(400).json({ message: 'OTP expired. Please retake the photo and restart.' });
        }

        if (workStartOtp.code !== String(otp)) {
            order.workStartOtp.attempts = (workStartOtp.attempts || 0) + 1;
            await order.save();
            return res.status(400).json({
                message: 'Incorrect OTP.',
                attemptsLeft: MAX_OTP_ATTEMPTS - order.workStartOtp.attempts,
            });
        }

        // ── OTP correct: commit the photo ────────────────────────────────────
        const confirmedPhotoPath = workStartOtp.pendingPhotoPath;

        order.workStartOtp = {
            code: null,
            expiresAt: null,
            verified: true,
            attempts: workStartOtp.attempts,
            pendingPhotoPath: null,   // cleared — photo now lives in beforePhotos
        };
        order.status = 'In Progress';
        order.workStartedAt = new Date();
        order.beforePhoto = confirmedPhotoPath;
        await order.save();
        if (order.userId) {
            const userRecipient = getUserRecipient(order.userId);
            await createNotification({
                type: 'work_started',
                title: '⚙️ Work In Progress',
                body: `Work has started on your order #${order.orderId}.`,
                recipients: userRecipient,
                orderId: order._id,
                data: { orderId: order._id.toString(), screenOrderId: order.orderId },
            });
        }

        await notifyOrderParties(order, {
            type: 'work_started',
            staff: { title: '⚙️ Work Started', body: `Work has started on order #${order.orderId}.` },
            skipRoles: ['mechanic'],
        });

        return res.status(200).json({ message: 'Work started successfully.', data: order });
    } catch (error) {
        console.error('Error verifying work start OTP:', error);
        return res.status(500).json({ message: 'Server error' });
    }
};

// ─── Step 4 — Mark Work Complete: Upload temp after-photo + send OTP ─────────
/**
 * @route   POST /api/admin/order/:id/complete-work
 * @desc    Mechanic uploads after-photo (stored as TEMP) and triggers completion
 *          OTP to the customer. Photo is only committed to afterPhotos[] on
 *          successful OTP verification in confirmWorkCompletion.
 *          If called again (retry), old temp photo is deleted and replaced.
 * @files   afterPhoto (multipart, image)
 * @access  Employee (mechanic)
 */
export const markWorkComplete = async (req, res) => {
    let uploadedFilePath = req.file?.path || null;
    try {
        const { id } = req.params;
        const order = await Order.findById(id);
        if (!order) {
            deleteUploadedFile(uploadedFilePath);
            return res.status(404).json({ message: 'Order not found' });
        }
        if (order.status !== 'In Progress') {
            deleteUploadedFile(uploadedFilePath);
            return res.status(400).json({ message: `Cannot mark work complete. Current status is "${order.status}".` });
        }
        if (!req.file) {
            return res.status(400).json({ message: 'After-repair photo is required.' });
        }

        // ── Delete old pending temp after-photo if one exists ─────────────────
        if (order.workCompleteOtp?.pendingPhotoPath) {
            deleteUploadedFile(order.workCompleteOtp.pendingPhotoPath);
        }
        // Delete existing confirmed afterPhoto (we're replacing)
        if (order.afterPhoto) {
            deleteUploadedFile(order.afterPhoto);
        }

        const otp = generateOtp();

        // Status moves to Work Completed but photo is NOT committed yet
        order.status = 'Completion Requested';
        // order.status = 'Work Completed';
        order.workCompletedAt = new Date();
        order.workCompleteOtp = {
            code: otp,
            expiresAt: new Date(Date.now() + OTP_TTL_MS),
            verified: false,
            attempts: 0,
            pendingPhotoPath: uploadedFilePath,   // ← temp storage
        };
        await order.save();

        if (order.userId) {
            const userRecipient = getUserRecipient(order.userId);
            await createNotification({
                type: 'work_complete_otp',
                title: '✅ Work Completed — Confirm',
                body: `The mechanic has completed work on order #${order.orderId}. Your confirmation OTP is: ${otp}`,
                recipients: userRecipient,
                orderId: order._id,
                data: { orderId: order._id.toString(), screenOrderId: order.orderId, otp },
            });
        }

        await notifyOrderParties(order, {
            type: 'general',
            staff: { title: '🔧 Work Marked Complete', body: `Mechanic finished order #${order.orderId}. Waiting for customer confirmation.` },
            skipRoles: ['mechanic'],
        });

        return res.status(200).json({ message: 'Work marked as complete. OTP sent to customer.', data: order });
    } catch (error) {
        deleteUploadedFile(uploadedFilePath);
        console.error('Error marking work complete:', error);
        return res.status(500).json({ message: 'Server error' });
    }
};

// ─── Step 4b — Resend Completion OTP (reuses existing temp photo) ─────────────
/**
 * @route   POST /api/admin/order/:id/resend-completion-otp
 * @desc    Regenerates completion OTP. The pendingPhotoPath is preserved.
 * @access  Employee (mechanic)
 */
export const resendCompletionOtp = async (req, res) => {
    try {
        const order = await Order.findById(req.params.id);
        if (!order) return res.status(404).json({ message: 'Order not found' });

        if (order.status !== 'In Progress' && order.status !== 'Completion Requested') {
            return res.status(400).json({ message: `Cannot resend OTP at status "${order.status}".` });
        }

        if (!order.workCompleteOtp?.pendingPhotoPath) {
            return res.status(400).json({
                message: 'No pending photo found. Please restart the complete work flow.',
            });
        }

        const otp = generateOtp();
        order.status = 'Completion Requested';  // Ensure status remains correct
        order.workCompleteOtp = {
            ...order.workCompleteOtp.toObject?.() || order.workCompleteOtp,
            code: otp,
            expiresAt: new Date(Date.now() + OTP_TTL_MS),
            verified: false,
            attempts: 0,
            // pendingPhotoPath preserved
        };
        await order.save();

        if (order.userId) {
            const userRecipient = getUserRecipient(order.userId);
            await createNotification({
                type: 'work_complete_otp',
                title: '✅ New OTP — Confirm Completion',
                body: `New completion OTP for order #${order.orderId}: ${otp}`,
                recipients: userRecipient,
                orderId: order._id,
                data: { orderId: order._id.toString(), screenOrderId: order.orderId, otp },
            });
        }

        return res.status(200).json({ message: 'Completion OTP resent.' });
    } catch (error) {
        console.error('Error resending completion OTP:', error);
        return res.status(500).json({ message: 'Server error' });
    }
};

// ─── Step 5 — User Confirms Work Completion via OTP ──────────────────────────
/**
 * @route   POST /api/admin/order/:id/confirm-completion
 * @desc    Customer submits the completion OTP. On success the temp after-photo
 *          is committed to afterPhotos[]. Status → Completion Requested
 * @body    { otp: string }
 * @access  Private (authUser)
 */
export const confirmWorkCompletion = async (req, res) => {
    try {
        const { id } = req.params;
        const { otp } = req.body;

        if (!otp) return res.status(400).json({ message: 'OTP is required.' });

        const order = await Order.findById(id);
        if (!order) return res.status(404).json({ message: 'Order not found' });

        if (order.status !== 'Completion Requested') {
            return res.status(400).json({
                message: `Cannot confirm completion. Current status is "${order.status}".`,
            });
        }

        const { workCompleteOtp } = order;

        if ((workCompleteOtp.attempts || 0) >= MAX_OTP_ATTEMPTS) {
            deleteUploadedFile(workCompleteOtp.pendingPhotoPath);
            order.workCompleteOtp.pendingPhotoPath = null;
            await order.save();
            return res.status(429).json({ message: 'Too many incorrect attempts. Please request a new OTP.' });
        }

        if (!workCompleteOtp.expiresAt || new Date() > workCompleteOtp.expiresAt) {
            deleteUploadedFile(workCompleteOtp.pendingPhotoPath);
            order.workCompleteOtp.pendingPhotoPath = null;
            await order.save();
            return res.status(400).json({ message: 'OTP has expired. Please request a new one.' });
        }

        if (workCompleteOtp.code !== String(otp)) {
            order.workCompleteOtp.attempts = (workCompleteOtp.attempts || 0) + 1;
            await order.save();
            return res.status(400).json({
                message: 'Incorrect OTP.',
                attemptsLeft: MAX_OTP_ATTEMPTS - order.workCompleteOtp.attempts,
            });
        }

        // ── OTP correct: commit the after-photo ──────────────────────────────
        const confirmedPhotoPath = workCompleteOtp.pendingPhotoPath;

        order.workCompleteOtp = {
            code: null,
            expiresAt: null,
            verified: true,
            attempts: workCompleteOtp.attempts,
            pendingPhotoPath: null,
        };
        order.status = 'Work Completed';
        order.afterPhoto = confirmedPhotoPath;
        await order.save();

        await notifyOrderParties(order, {
            type: 'order_confirmed_complete',
            actor: { userId: order.userId, userModel: 'User' },
            user: { title: '✅ Work Confirmed', body: `Thanks for confirming order #${order.orderId}. Your bill will be ready shortly.` },
            staff: { title: '✅ Customer Confirmed Completion', body: `Customer confirmed completion for order #${order.orderId}.` },
        });

        return res.status(200).json({ message: 'Completion confirmed by customer.', data: order });
    } catch (error) {
        console.error('Error confirming work completion:', error);
        return res.status(500).json({ message: 'Server error' });
    }
};

// ─── Invoice Generation ───────────────────────────────────────────────────────
export const updateOrderandGenerateInvoice = async (req, res) => {
    const { id } = req.params;
    const data = req.body;

    try {
        // 1. Validate order existence
        const order = await Order.findById(id);
        if (!order) {
            return res.status(404).json({
                success: false,
                message: `Order with ID ${id} not found.`,
            });
        }

        // 2. Check if order is in the correct status for invoice generation
        if (order.status !== 'Work Completed') {
            return res.status(400).json({
                success: false,
                message: `Invoice cannot be generated. The order must be in "Work Completed" status. Current status: "${order.status}".`,
                currentStatus: order.status,
                requiredStatus: 'Work Completed',
            });
        }

        // 3. Validate required data structure
        if (!data || typeof data !== 'object') {
            return res.status(400).json({
                success: false,
                message: 'Invalid request body. Expected an object with invoice details.',
            });
        }

        const { partsAndServices, total, invoiceDetails, gstInvoice, customerDetails } = data;

        if (!Array.isArray(partsAndServices)) {
            return res.status(400).json({
                success: false,
                message: 'Missing or invalid "partsAndServices" array.',
            });
        }

        if (!total || typeof total !== 'object') {
            return res.status(400).json({
                success: false,
                message: 'Missing or invalid "total" object containing financial details.',
            });
        }

        // 4. Validate required total fields
        const requiredTotalFields = ['subTotal', 'total', 'baseAmount'];
        const missingFields = requiredTotalFields.filter(field => total[field] === undefined || total[field] === null);
        if (missingFields.length > 0) {
            return res.status(400).json({
                success: false,
                message: `Missing required total fields: ${missingFields.join(', ')}.`,
            });
        }

        // ──────────────────────────────────────────────────────────────
        // 4b. AUTO‑POPULATE BUSINESS DETAILS FOR BUSINESS ACCOUNTS
        // ──────────────────────────────────────────────────────────────
        let autoBusinessDetails = null;

        if (order.userId) {
            const orderUser = await User.findById(order.userId)
                .select('accountType businessName gstin address city state pincode');

            // A business customer who has not filled in every GST detail gets a normal bill,
            // or a GST bill when the details are typed in on the bill form (6b below).
            const complete = ['businessName', 'gstin', 'address', 'city', 'state', 'pincode']
                .every(f => String(orderUser?.[f] || '').trim());
            if (orderUser?.accountType === 'business' && complete) {
                autoBusinessDetails = {
                    gstin: orderUser.gstin.trim().toUpperCase(),
                    businessName: orderUser.businessName.trim(),
                    businessAddress: orderUser.address.trim(),
                    businessCity: orderUser.city.trim(),
                    businessState: orderUser.state.trim(),
                    businessPincode: orderUser.pincode.trim(),
                };
            }
        }

        // 5. Process parts and services
        const sentParts = partsAndServices.filter(item => item.type === 'part');
        const partsUsed = await linkLines(sentParts
            .map(item => {
                if (!item.name || item.quantity == null || item.price == null) {
                    throw new Error(`Invalid part entry: name, quantity, and price are required.`);
                }
                return {
                    partName: item.name.trim(),
                    quantity: Number(item.quantity),
                    price: Number(item.price),
                    ...lineDiscount(item, { amountOnly: true }),
                };
            }), sentParts, order.partsUsed);

        const serviceProvided = partsAndServices
            .filter(item => item.type === 'service')
            .map(item => {
                if (!item.name || item.quantity == null || item.price == null) {
                    throw new Error(`Invalid service entry: name, quantity, and price are required.`);
                }
                return {
                    serviceName: item.name.trim(),
                    quantity: Number(item.quantity),
                    price: Number(item.price),
                    ...lineDiscount(item, { amountOnly: true }),
                };
            });

        // 6. Build update object
        const updatedFields = {
            invoiceDate: invoiceDetails?.invoiceDate ? new Date(invoiceDetails.invoiceDate) : new Date(),
            partsUsed,
            serviceProvided,
            status: 'Invoice Generated',
            total: {
                subTotal: Number(total.subTotal),
                discount: Number(total.discount) || 0,
                discountType: total.discountType || '',
                referralDiscount: 0,
                total: Number(total.total),
                finalPayable: Number(total.finalPayable) || Number(total.total),
            },
            paymentStatus: 'unpaid',
        };

        // 6-. Corrections to the customer's details typed on the bill form (left out by older clients)
        const customerName = String(customerDetails?.name || '').trim();
        const customerCity = String(customerDetails?.city || '').trim();
        const customerPhone = String(customerDetails?.contactNo || '').trim();
        if (customerPhone && customerPhone !== order.contactNo && !localNumber(customerPhone)) {
            return res.status(400).json({ success: false, message: 'Enter a valid 10-digit phone number for the customer.' });
        }
        if (customerName) updatedFields.name = customerName;
        if (customerCity) updatedFields.city = customerCity;
        if (customerPhone) updatedFields.contactNo = customerPhone;

        // 6a. Resolve any coupon selected by the customer at booking time.
        // The discount is computed here — server-side, against the real
        // subtotal — never trusted from the client. It layers on top of the
        // admin's manual `total.discount` above.
        let couponToFinalize = null;
        if (order.coupon?.code && !order.coupon?.finalized) {
            const couponDoc = await Coupon.findById(order.coupon.couponId);
            const { valid, message } = validateCoupon(couponDoc, {
                orderAmount: Number(total.subTotal),
                userId: order.userId,
                serviceType: order.serviceType,
            });

            if (!valid) {
                return res.status(400).json({
                    success: false,
                    couponInvalid: true,
                    message: `Coupon "${order.coupon.code}" is no longer valid: ${message} Remove it from the order and try again.`,
                });
            }

            const couponDiscount = computeCouponDiscount(couponDoc, Number(total.subTotal));

            updatedFields.total.couponCode = couponDoc.code;
            updatedFields.total.couponDiscount = couponDiscount;
            updatedFields.total.total = Math.max(0, Number(updatedFields.total.total) - couponDiscount);
            updatedFields.total.finalPayable = Math.max(0, Number(updatedFields.total.finalPayable) - couponDiscount);

            updatedFields.coupon = {
                code: couponDoc.code,
                couponId: couponDoc._id,
                discountType: couponDoc.discountType,
                discountValue: couponDoc.discountValue,
                discountAmount: couponDiscount,
                appliedAt: order.coupon.appliedAt || new Date(),
                finalized: true,
            };

            couponToFinalize = { couponId: couponDoc._id, userId: order.userId, orderId: order._id, discountAmount: couponDiscount };
        } else if (order.coupon?.code) {
            // The bill is made again. The coupon was already counted as used, so it only has to be taken off again.
            const couponDoc = await Coupon.findById(order.coupon.couponId).lean();
            const { discountType, discountValue } = order.coupon;
            const couponDiscount = computeCouponDiscount({ discountType, discountValue, maxDiscountAmount: couponDoc?.maxDiscountAmount }, Number(total.subTotal));
            updatedFields.total.couponCode = order.coupon.code;
            updatedFields.total.couponDiscount = couponDiscount;
            updatedFields.total.total = Math.max(0, updatedFields.total.total - couponDiscount);
            updatedFields.total.finalPayable = Math.max(0, updatedFields.total.finalPayable - couponDiscount);
            updatedFields['coupon.discountAmount'] = couponDiscount;
        }

        // GST is worked out here, on the amount after the coupon; the amounts sent by the client are not used.
        Object.assign(updatedFields.total, gstInside(updatedFields.total.total, total.sgstRate, total.cgstRate));

        // 6b. Set GST invoice details – prefer auto‑populated business details
        if (autoBusinessDetails) {
            updatedFields.gstInvoice = {
                requested: true,
                businessDetails: autoBusinessDetails,
            };
        } else if (gstInvoice?.requested) {
            // Existing manual validation for non‑business / guest orders
            const bd = gstInvoice.businessDetails || {};
            const requiredGstFields = ['gstin', 'businessName', 'businessAddress', 'businessCity', 'businessState', 'businessPincode'];
            const missingGstFields = requiredGstFields.filter(f => !bd[f]);
            if (missingGstFields.length > 0) {
                return res.status(400).json({
                    success: false,
                    message: `GST invoice requested but missing business details: ${missingGstFields.join(', ')}.`,
                });
            }
            updatedFields.gstInvoice = {
                requested: true,
                businessDetails: {
                    gstin: bd.gstin.trim().toUpperCase(),
                    businessName: bd.businessName.trim(),
                    businessAddress: bd.businessAddress.trim(),
                    businessCity: bd.businessCity.trim(),
                    businessState: bd.businessState.trim(),
                    businessPincode: bd.businessPincode.trim(),
                },
            };
        } else {
            updatedFields.gstInvoice = { requested: false };
        }

        // 7. Update the order. What is billed is what was used: the stock follows, unused parts stay in it.
        const updatedOrder = await saveWithStock(orderSource(order), partsUsed, actorFromReq(req), () => Order.findByIdAndUpdate(
            id,
            { $set: updatedFields },
            { new: true, runValidators: true }
        ));

        if (!updatedOrder) {
            return res.status(500).json({
                success: false,
                message: 'Failed to update the order. Please try again.',
            });
        }

        // 7b. Record coupon usage now that the invoice update has committed.
        if (couponToFinalize) {
            try {
                await finalizeCouponUsage(couponToFinalize);
            } catch (couponUsageError) {
                console.error('Error finalizing coupon usage:', couponUsageError);
            }
        }

        // 8. Send notification to customer
        if (updatedOrder.userId) {
            try {
                const userRecipient = getUserRecipient(updatedOrder.userId);
                await createNotification({
                    type: 'invoice_generated',
                    title: '🧾 Invoice Ready',
                    body: `Your invoice for order #${updatedOrder.orderId} is ready. Please review and pay.`,
                    recipients: userRecipient,
                    orderId: updatedOrder._id,
                    data: {
                        orderId: updatedOrder._id.toString(),
                        screenOrderId: updatedOrder.orderId,
                    },
                });
                await notifyOrderParties(updatedOrder, {
                    type: 'invoice_generated',
                    actor: req.user ? { userId: req.user._id, userModel: req.user.model } : null,
                    staff: { title: '🧾 Invoice Generated', body: `Invoice generated for order #${updatedOrder.orderId}. Awaiting payment.` },
                });
            } catch (notifError) {
                console.error('Notification failed:', notifError);
            }
        }

        // 9. Success response
        return res.status(200).json({
            success: true,
            message: 'Invoice generated successfully. The order is now awaiting payment.',
            order: updatedOrder,
        });

    } catch (error) {
        if (error.isStockError) return res.status(error.status).json({ success: false, message: error.message });
        console.error('Error generating invoice:', error);

        if (error.message && error.message.includes('Invalid')) {
            return res.status(400).json({
                success: false,
                message: error.message,
            });
        }

        if (error.name === 'ValidationError') {
            const messages = Object.values(error.errors).map(e => e.message);
            return res.status(400).json({
                success: false,
                message: 'Validation failed.',
                errors: messages,
            });
        }

        return res.status(500).json({
            success: false,
            message: 'An unexpected error occurred while generating the invoice. Please try again later.',
        });
    }
};
export const getInvoice = async (req, res) => {

    try {
        const { id: orderId } = req.params;

        // Validate ObjectId format
        if (!mongoose.Types.ObjectId.isValid(orderId)) {
            return res.status(400).json({
                success: false,
                message: 'Invalid order ID format',
            });
        }

        const invoice = await Invoice.findOne({ orderId }).lean();

        if (!invoice) {
            return res.status(404).json({
                success: false,
                message: 'Invoice not found for this order',
            });
        }

        res.status(200).json({
            success: true,
            invoice: withLinePrices(invoice),
        });
    } catch (error) {
        console.error('Error fetching invoice:', error);
        res.status(500).json({
            success: false,
            message: 'Server error while fetching invoice',
        });
    }
};
// ─── COD Payment ──────────────────────────────────────────────────────────────
export const markPaidCod = async (req, res) => {
    try {
        const { id } = req.params;
        const { amountCollected } = req.body;

        const order = await Order.findById(id);
        if (!order) {
            return res.status(404).json({ message: 'Order not found' });
        }

        // ── Guard: only allow COD when invoice has been generated ─────────────
        if (order.status !== 'Invoice Generated') {
            return res.status(400).json({
                message: `Order must be in "Invoice Generated" status to mark as paid. Current: "${order.status}".`,
            });
        }

        // ── Guard: prevent double-payment ────────────────────────────────────
        if (order.paymentStatus === 'paid') {
            return res.status(400).json({ message: 'Order is already paid.' });
        }

        // ── Resolve amount ────────────────────────────────────────────────────
        // COD always uses order.total.total (the pre-referral, pre-wallet total).
        // No referral or online-wallet discount applies for cash payment.
        const codPayable = order.total?.total || 0;
        const collected = amountCollected != null ? Number(amountCollected) : codPayable;
        // Less than ₹1 may be missing (rounding to whole rupees); otherwise the full bill must be collected.
        if (!Number.isFinite(collected) || collected <= codPayable - 1) {
            return res.status(400).json({ message: `Collect the full amount of ₹${codPayable} to mark this order as paid.` });
        }

        // ── Update order ──────────────────────────────────────────────────────
        order.status = 'Completed';
        order.total.referralDiscount = 0;       // no referral discount for COD
        order.total.finalPayable = codPayable;
        // Note: any coupon discount was already baked into order.total.total
        // (and total.couponDiscount) at invoice-generation time, so it's kept
        // here — codPayable already reflects it. Only clear a stray,
        // never-finalized coupon selection as a safety net.
        if (!order.coupon?.finalized) {
            order.coupon = undefined;
        }
        order.paymentStatus = 'paid';
        order.paymentMethod = 'cash';
        order.amountPaid = collected;
        order.balanceDue = 0;
        order.paymentDate = new Date();
        // Schedule repair photos for deletion 7 days after payment
        order.photosScheduledDeleteAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
        order.photosDeleted = false;
        await order.save();

        // ── Referral bonus: referee's first paid order (cash counts too; paid once per referee) ──
        if (order.userId) {
            await processReferralCredit(order.userId);
            await Order.findByIdAndUpdate(order._id, { $set: { referralProcessed: true } });
        }

        // ── Generate invoice ──────────────────────────────────────────────────
        const invoiceData = await buildInvoiceData(order, {
            method: 'cash',
            amountPaid: collected,
            isCod: true,
        });
        const invoice = await Invoice.create(invoiceData);

        // ── Notifications ─────────────────────────────────────────────────────
        const notificationData = {
            orderId: order._id.toString(),
            screenOrderId: order.orderId,
            invoiceId: invoice._id.toString(),
            invoiceNumber: invoice.invoiceNumber,
            amountPaid: collected,
        };

        // Notify customer
        if (order.userId) {
            const userRecipient = getUserRecipient(order.userId);
            await createNotification({
                type: 'payment_received',
                title: '✅ Payment Confirmed',
                body: `Your cash payment of ₹${collected} for order #${order.orderId} has been received. Invoice #${invoice.invoiceNumber} generated.`,
                recipients: userRecipient,
                orderId: order._id,
                data: notificationData,
            });
        }

        // Notify admins
        const adminRecipients = await getAdminRecipients();
        if (adminRecipients.length) {
            await createNotification({
                type: 'payment_received',
                title: '💰 Cash Payment Received',
                body: `₹${collected} cash collected for order #${order.orderId}. Invoice #${invoice.invoiceNumber} generated.`,
                recipients: adminRecipients,
                orderId: order._id,
                data: notificationData,
            });
        }

        // Notify assigned mechanic(s)
        if (order.mechanicIds?.length) {
            for (const mechanicId of order.mechanicIds) {
                const mechanicRecipients = getEmployeeRecipient(mechanicId, 'mechanic');
                await createNotification({
                    type: 'payment_received',
                    title: '💰 Cash Payment Confirmed',
                    body: `Cash ₹${collected} collected for order #${order.orderId}. Invoice #${invoice.invoiceNumber} generated.`,
                    recipients: mechanicRecipients,
                    orderId: order._id,
                    data: notificationData,
                });
            }
        }

        return res.status(200).json({
            success: true,
            message: 'Cash payment recorded. Invoice generated.',
            order,
            invoice,
        });
    } catch (error) {
        console.error('Error marking COD payment:', error);
        return res.status(500).json({ message: 'Server error while recording payment.' });
    }
};


// ─── Parts & Items Update ─────────────────────────────────────────────────────

export const updateItems = async (req, res) => {
    const { id } = req.params;
    const { partsUsed, serviceProvided } = req.body;

    try {
        const order = await Order.findById(id);
        if (!order) return res.status(404).json({ message: 'Order not found' });

        if (order.status === 'Cancelled') {
            return res.status(400).json({ message: 'Cannot update items. Order is cancelled.' });
        }

        if (['Invoice Generated', 'Completed'].includes(order.status)) {
            return res.status(400).json({ message: 'The bill is already made, so items cannot be changed.' });
        }

        // An item sent without a price keeps the price and discount it already has (set by the vendor or office).
        const clean = (list, key, current) => list.map((item) => {
            const name = item[key]?.trim() || '';
            const quantity = num(item.quantity) || 1;
            const before = item.price == null || item.price === ''
                ? current.find((c) => c[key]?.trim().toLowerCase() === name.toLowerCase())
                : null;
            const src = before || item;
            const line = { price: num(src.price), quantity, discountPrice: src.discountPrice, discountType: src.discountType };
            return { [key]: name, quantity, price: line.price, ...lineDiscount(line) };
        });
        if (Array.isArray(partsUsed)) {
            order.partsUsed = await linkLines(clean(partsUsed, 'partName', order.partsUsed), partsUsed, order.partsUsed);
        }
        if (Array.isArray(serviceProvided)) order.serviceProvided = clean(serviceProvided, 'serviceName', order.serviceProvided);

        await saveWithStock(orderSource(order), order.partsUsed, actorFromReq(req), () => order.save());
        res.status(200).json({ message: 'Items updated successfully', order });
    } catch (error) {
        if (error.isStockError) return res.status(error.status).json({ message: error.message });
        console.error('Error updating items:', error);
        res.status(500).json({ message: 'Server error while updating items' });
    }
};

export const updatePartsPrice = async (req, res) => {
    const { id } = req.params;
    const { partsUsed, pricing } = req.body;

    try {
        const order = await Order.findById(id);
        if (!order) return res.status(404).json({ message: 'Order not found' });

        if (!Array.isArray(partsUsed)) return res.status(400).json({ message: 'partsUsed is required' });
        if (!order.vendorId) return res.status(400).json({ message: 'Assign a vendor to this order first.' });

        const vendorParts = partsUsed.map((part) => ({
            partName: part.partName,
            quantity: num(part.quantity) || 1,
            price: num(part.price),
            ...lineDiscount(part),
        }));

        const vendorOrder = await VendorOrder.findOne({ orderId: order._id }) || new VendorOrder({ orderId: order._id });

        // The bill is final; until then the customer's part prices follow the vendor's. Parts from the inventory
        // keep their own price, and parts the mechanic added after the vendor's first price list are not lost.
        if (!['Invoice Generated', 'Completed', 'Cancelled'].includes(order.status)) {
            const named = (list, name) => list.find((p) => p.partName === name);
            const kept = order.partsUsed.map((line) => {
                const priced = line.partId ? null : named(vendorParts, line.partName);
                if (!priced) return line;
                const { partName, quantity, price } = priced;
                return {
                    partName, quantity, price,
                    ...lineDiscount({ price, quantity, discountPrice: line.discountPrice, discountType: line.discountType }),
                };
            });
            const added = vendorParts
                .filter((p) => !named(order.partsUsed, p.partName) && !named(vendorOrder.partsUsed, p.partName))
                .map(({ partName, quantity, price }) => ({ partName, quantity, price, ...lineDiscount({ price, quantity }) }));
            order.partsUsed = [...kept, ...added];
            await order.save();
        }

        vendorOrder.set({
            partsUsed: vendorParts,
            pricing,
            vendorId: order.vendorId,
            deliveryBoyId: order.deliveryId,
            deliveryBoyName: order.assignedDelivery || '',
            orderDate: new Date(),
        });
        await vendorOrder.save();

        res.status(200).json({ message: 'Parts pricing updated successfully', order, vendorOrder });
    } catch (error) {
        console.error('Error updating parts pricing:', error);
        res.status(500).json({ message: 'Internal server error' });
    }
};

// ─── Employee / Vendor Booking Views ─────────────────────────────────────────

export const getAllBookingsByEmployee = async (req, res) => {
    const { employeeId } = req.params;
    const { page = 1, limit = 10, sort = 'createdAt:desc' } = req.query;

    try {
        const filter = {
            $or: [
                { mechanicIds: employeeId },
                { deliveryId: employeeId },
                { vendorId: employeeId },
            ],
        };

        const pageNum = parseInt(page, 10);
        const limitNum = parseInt(limit, 10);
        const skip = (pageNum - 1) * limitNum;

        let sortCriteria = {};
        if (sort) {
            const [sortField, sortOrder] = sort.split(':');
            sortCriteria[sortField] = sortOrder === 'desc' ? -1 : 1;
        } else {
            sortCriteria = { createdAt: -1 };
        }

        const [orders, totalCount, statusCounts] = await Promise.all([
            Order.find(filter).select(HIDE_WORK_CODES).sort(sortCriteria).skip(skip).limit(limitNum).lean(),
            Order.countDocuments(filter),
            countByStatus(filter),
        ]);

        if (!orders?.length) return res.status(404).json({ message: 'No bookings found for this employee.' });

        res.status(200).json({
            message: 'Orders fetched successfully',
            data: orders,
            pagination: {
                currentPage: pageNum,
                totalPages: Math.ceil(totalCount / limitNum),
                totalItems: totalCount,
                itemsPerPage: limitNum,
            },
            statusCounts,
        });
    } catch (error) {
        console.error('Error fetching bookings:', error);
        res.status(500).json({ message: 'Internal server error' });
    }
};

export const getAllBookingsByVendor = async (req, res) => {
    const { vendorId } = req.params;
    const { page = 1, limit = 10, sort = 'createdAt:desc' } = req.query;

    try {
        const pageNum = parseInt(page, 10);
        const limitNum = parseInt(limit, 10);
        const skip = (pageNum - 1) * limitNum;

        let sortCriteria = {};
        if (sort) {
            const [sortField, sortOrder] = sort.split(':');
            sortCriteria[sortField] = sortOrder === 'desc' ? -1 : 1;
        } else {
            sortCriteria = { createdAt: -1 };
        }

        const [orders, totalCount] = await Promise.all([
            Order.find({ vendorId })
                .select(HIDE_WORK_CODES)
                .sort(sortCriteria)
                .skip(skip)
                .limit(limitNum)
                .populate('mechanicIds', 'phone')
                .populate('deliveryId', 'phone')
                .lean(),
            Order.countDocuments({ vendorId }),
        ]);

        if (!orders?.length) return res.status(404).json({ message: 'No bookings found for this vendor.' });

        const transformedOrders = orders.map(order => ({
            ...order,
            mechanicPhone: order.mechanicIds?.[0]?.phone || null,
            deliveryPhone: order.deliveryId?.phone || null,
            deliveryId: order.deliveryId?._id || order.deliveryId,
        }));

        res.status(200).json({
            message: 'Bookings fetched successfully',
            data: transformedOrders,
            pagination: {
                currentPage: pageNum,
                totalPages: Math.ceil(totalCount / limitNum),
                totalItems: totalCount,
                itemsPerPage: limitNum,
            },
        });
    } catch (error) {
        console.error('Error fetching bookings by vendor:', error);
        res.status(500).json({ message: 'Internal server error' });
    }
};

export const getOrdersByPosition = async (req, res) => {
    const { position, employeeId } = req.query;

    if (!position || !employeeId) {
        return res.status(400).json({ message: 'Position and employeeId are required.' });
    }

    try {
        let filter = {};
        switch (position.toLowerCase()) {
            case 'delivery': filter = { deliveryId: employeeId }; break;
            case 'mechanic': filter = { mechanicIds: employeeId }; break;
            default: return res.status(400).json({ message: 'Invalid position provided.' });
        }

        const orders = await Order.find(filter);
        res.status(200).json(orders);
    } catch (error) {
        console.error('Error fetching orders:', error);
        res.status(500).json({ message: 'Server Error' });
    }
};

// ─── Cancellation ─────────────────────────────────────────────────────────────

/**
 * @route   PUT /api/admin/order/cancel/:id
 * @body    { reason: string }   (required, 5–300 chars)
 * @access  Private (authGeneric) —
 *          user: own orders only · admin: any · employee: manager / operational manager / telecaller
 */
export const cancelOrder = async (req, res) => {
    const { id } = req.params;
    const { reason } = req.body;

    try {
        const order = await Order.findById(id);
        if (!order) return res.status(404).json({ message: 'Order not found' });

        const actor = actorFromReq(req);
        const wasCancelled = order.status === 'Cancelled';

        if (actor.role === 'user') {
            if (String(order.userId) !== String(actor.userId)) {
                return res.status(403).json({ message: 'You can only cancel your own orders' });
            }
            if (order.status === 'Mechanic Start') {
                return res.status(400).json({ message: 'Your mechanic is already on the way. Please contact support if you need to cancel.' });
            }
        } else if (actor.role === 'employee') {
            if (!can(req.user, 'orders.reschedule')) {
                return res.status(403).json({ message: 'You are not allowed to cancel orders' });
            }
        } else if (actor.role !== 'admin') {
            return res.status(403).json({ message: 'Not allowed to cancel orders' });
        }

        const err = applyCancellation(order, { reason, actor });
        if (err) return res.status(400).json({ message: err });
        await order.save();
        if (!wasCancelled) {
            await releaseBookingDate(order.preferredDate?.toISOString().slice(0, 10));
        }

        await notifyStatusChange(order, { actor, status: 'Cancelled' });

        res.status(200).json({ message: 'Order cancelled successfully', order });
    } catch (error) {
        console.error('Cancel order error:', error);
        res.status(500).json({ message: 'Server error while cancelling order' });
    }
};

// ─── Reschedule ───────────────────────────────────────────────────────────────

// Statuses in which a booking may still be moved. Once the mechanic has arrived
// (or work has started) the customer can no longer reschedule.
const USER_RESCHEDULABLE_STATUSES = ['Pending', 'Mechanic Assigned'];
// Admin uses its own list so it can be widened later without touching the user rule.
const ADMIN_RESCHEDULABLE_STATUSES = ['Pending', 'Mechanic Assigned'];

// Booking times are entered in Indian Standard Time.
const IST_OFFSET = '+05:30';

/**
 * Parse "10:00 AM" / "9:30 pm" → { label: '09:30 PM', hours24, minutes }.
 * The label is zero-padded so it matches the format used at booking time.
 */
const normalizeTimeSlot = (raw) => {
    const m = String(raw || '').trim().toUpperCase().match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/);
    if (!m) return null;
    const h12 = parseInt(m[1], 10);
    const minutes = parseInt(m[2], 10);
    if (h12 < 1 || h12 > 12 || minutes > 59) return null;
    return {
        label: `${String(h12).padStart(2, '0')}:${m[2]} ${m[3]}`,
        hours24: (h12 % 12) + (m[3] === 'PM' ? 12 : 0),
        minutes,
    };
};

/**
 * Validate the new schedule from a request body. Returns { error } or
 * { ymd, slot, at } where `at` is the absolute appointment instant.
 */
const parseRescheduleInput = (body = {}) => {
    const { preferredDate, preferredTime } = body;
    if (!preferredDate || !preferredTime) {
        return { error: 'New date and time are required.' };
    }

    const ymd = String(preferredDate).slice(0, 10);
    // Round-trip check: V8 silently rolls "2026-02-31" over to March 3rd.
    const parsedDate = new Date(ymd);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd) || isNaN(parsedDate.getTime()) || parsedDate.toISOString().slice(0, 10) !== ymd) {
        return { error: 'Invalid date. Use the format YYYY-MM-DD.' };
    }

    const slot = normalizeTimeSlot(preferredTime);
    if (!slot) {
        return { error: 'Invalid time. Use a format like "10:00 AM".' };
    }

    const hh = String(slot.hours24).padStart(2, '0');
    const mm = String(slot.minutes).padStart(2, '0');
    const at = new Date(`${ymd}T${hh}:${mm}:00${IST_OFFSET}`);
    if (isNaN(at.getTime())) return { error: 'Invalid date or time.' };
    if (at.getTime() <= Date.now()) {
        return { error: 'The new schedule must be in the future.' };
    }
    return { ymd, slot, at };
};

const formatScheduleLabel = (date, time) => {
    const d = new Date(date).toLocaleDateString('en-IN', {
        day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC',
    });
    return `${d}, ${time}`;
};

/**
 * Shared reschedule logic.
 * actorRole: 'user' (customer, must own the order) | 'admin' (admin/employee via authAdmin)
 */
const applyReschedule = async (req, res, actorRole) => {
    let reservation = null;
    try {
        const { id } = req.params;
        if (!mongoose.Types.ObjectId.isValid(id)) {
            return res.status(400).json({ message: 'Invalid order id.' });
        }

        const parsed = parseRescheduleInput(req.body);
        if (parsed.error) return res.status(400).json({ message: parsed.error });

        const reason = String(req.body?.reason || '').trim().slice(0, 300);
        const isUser = actorRole === 'user';
        const allowedStatuses = isUser ? USER_RESCHEDULABLE_STATUSES : ADMIN_RESCHEDULABLE_STATUSES;

        const order = await Order.findById(id);
        if (!order) return res.status(404).json({ message: 'Order not found.' });

        if (isUser && String(order.userId) !== String(req.user._id)) {
            return res.status(403).json({ message: 'You can only reschedule your own bookings.' });
        }

        if (!allowedStatuses.includes(order.status)) {
            return res.status(400).json({
                message: isUser
                    ? `This booking can no longer be rescheduled (status: ${order.status}). Rescheduling is only possible before the mechanic arrives.`
                    : `Cannot reschedule an order with status "${order.status}".`,
            });
        }

        const currentSlot = normalizeTimeSlot(order.preferredTime);
        const currentYmd = order.preferredDate ? new Date(order.preferredDate).toISOString().slice(0, 10) : null;
        if (currentYmd === parsed.ymd && currentSlot?.label === parsed.slot.label) {
            return res.status(400).json({ message: 'The booking is already scheduled for this date and time.' });
        }

        // Customers can only move to an enabled slot with room left (staff may override).
        if (isUser) {
            await assertSlotBookable({
                ymd: parsed.ymd, preferredTime: parsed.slot.label,
                serviceType: order.serviceType, excludeOrderId: order._id,
            });
        }

        const movedToDifferentDay = currentYmd !== parsed.ymd;
        reservation = movedToDifferentDay ? await reserveBookingDate(parsed.ymd) : null;

        const actor = isUser
            ? {
                role: 'user',
                id: req.user._id,
                name: `${req.user.firstName || ''} ${req.user.lastName || ''}`.trim() || order.name,
            }
            : {
                role: req.user?.role === 'Employee' ? 'employee' : 'admin',
                id: req.user._id,
                name: req.user.leadBy || `${req.user.firstName || ''} ${req.user.lastName || ''}`.trim(),
            };

        // Atomic write: the status condition is re-checked inside the update, so a
        // mechanic tapping "arrived" between the read above and this write cannot
        // slip past the rule.
        const updated = await Order.findOneAndUpdate(
            { _id: id, status: { $in: allowedStatuses } },
            {
                $set: {
                    preferredDate: new Date(parsed.ymd),
                    preferredTime: parsed.slot.label,
                    reminderSent: false, // let the 2-hour reminder cron fire for the new slot
                },
                $inc: { rescheduleCount: 1 },
                $push: {
                    rescheduleHistory: {
                        fromDate: order.preferredDate,
                        fromTime: order.preferredTime,
                        toDate: new Date(parsed.ymd),
                        toTime: parsed.slot.label,
                        reason,
                        rescheduledBy: actor,
                        at: new Date(),
                    },
                },
            },
            { new: true }
        );

        if (!updated) {
            if (reservation?.reserved) await releaseBookingDate(reservation.date).catch(() => { });
            reservation = null;
            return res.status(409).json({
                message: 'The order status changed just now, so it can no longer be rescheduled. Please refresh.',
            });
        }

        if (movedToDifferentDay) await releaseBookingDate(currentYmd).catch(() => { });
        reservation = null;

        // ── Notifications (best-effort: the reschedule is already saved) ──
        // Customer reschedules → admins/managers + assigned mechanic (+ delivery/vendor if any).
        // Admin/staff reschedules → the customer + assigned mechanic (+ delivery/vendor); other
        // admins are skipped so they are not pinged about a colleague's routine action.
        // notifyOrderParties never throws and never notifies the person who did it.
        const oldLabel = formatScheduleLabel(order.preferredDate, order.preferredTime);
        const newLabel = formatScheduleLabel(updated.preferredDate, updated.preferredTime);
        const actorModel = isUser ? 'User' : (actor.role === 'employee' ? 'Employee' : 'Admin');
        const byLabel = isUser ? 'the customer' : (actor.name || 'staff');

        await notifyOrderParties(updated, {
            type: 'order_rescheduled',
            actor: { userId: actor.id, userModel: actorModel },
            user: isUser ? null : {
                title: '📅 Booking Rescheduled',
                body: `Your order #${updated.orderId} has been rescheduled to ${newLabel}.${reason ? ` Reason: ${reason}` : ''}`,
            },
            staff: {
                title: isUser ? '📅 Booking Rescheduled by Customer' : '📅 Assigned Order Rescheduled',
                body: `#${updated.orderId} · ${updated.name} moved from ${oldLabel} to ${newLabel} by ${byLabel}.${reason ? ` Reason: ${reason}` : ''}`,
            },
            skipRoles: isUser ? [] : ['admin', 'employee', 'ops_manager'],
            data: { previousSchedule: oldLabel, newSchedule: newLabel },
        });

        return res.status(200).json({ message: 'Booking rescheduled successfully.', order: updated });
    } catch (error) {
        if (reservation?.reserved) await releaseBookingDate(reservation.date).catch(() => { });
        if (error.code === 'STORE_CLOSED' || error.code === 'DAILY_LIMIT_REACHED' || error.code === 'INVALID_DATE' || String(error.code).startsWith('SLOT_')) {
            return res.status(error.status || 409).json({ success: false, code: error.code, message: error.message, ...(error.details || {}) });
        }
        console.error('Reschedule order error:', error);
        return res.status(500).json({ message: 'Server error while rescheduling order.' });
    }
};

export const rescheduleOrderByAdmin = (req, res) => applyReschedule(req, res, 'admin');
export const rescheduleOrderByUser = (req, res) => applyReschedule(req, res, 'user');

// ─── Analytics ────────────────────────────────────────────────────────────────

export const completedOrders = async (req, res) => {
    const { timeFrame } = req.query;
    try {
        let matchStage = { status: { $in: ['Invoice Generated', 'Completed'] } };
        let groupBy, format;
        const now = new Date();

        if (timeFrame === 'month') {
            matchStage.createdAt = {
                $gte: new Date(now.getFullYear(), now.getMonth(), 1),
                $lte: new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999),
            };
            groupBy = { $dayOfMonth: '$createdAt' };
            format = d => ({ label: `Date ${d._id}`, count: d.count });
        } else {
            matchStage.createdAt = {
                $gte: new Date(now.getFullYear(), 0, 1),
                $lte: new Date(now.getFullYear(), 11, 31, 23, 59, 59, 999),
            };
            groupBy = { $month: '$createdAt' };
            const monthNames = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
            format = d => ({ label: monthNames[d._id - 1], count: d.count });
        }

        const result = await Order.aggregate([
            { $match: matchStage },
            { $group: { _id: groupBy, count: { $sum: 1 } } },
            { $sort: { _id: 1 } },
        ]);

        res.status(200).json(result.map(format));
    } catch (error) {
        console.error('Error in completedOrders:', error);
        res.status(500).json({ message: 'Something went wrong' });
    }
};

export const completeRevenue = async (req, res) => {
    const { timeFrame } = req.query;
    const now = new Date();
    let matchStage = { status: { $in: ['Invoice Generated', 'Completed'] } };
    let groupStage = {};
    let formatFn;

    if (timeFrame === 'month') {
        matchStage.createdAt = {
            $gte: new Date(now.getFullYear(), now.getMonth(), 1),
            $lte: new Date(now.getFullYear(), now.getMonth() + 1, 0),
        };
        groupStage = { _id: { $dayOfMonth: '$createdAt' }, revenue: { $sum: '$total.total' } };
        formatFn = d => ({ label: `Date ${d._id}`, revenue: d.revenue });
    } else if (timeFrame === 'last6') {
        matchStage.createdAt = {
            $gte: new Date(now.getFullYear(), now.getMonth() - 5, 1),
            $lte: now,
        };
        groupStage = {
            _id: { year: { $year: '$createdAt' }, month: { $month: '$createdAt' } },
            revenue: { $sum: '$total.total' },
        };
        formatFn = d => ({
            label: new Date(d._id.year, d._id.month - 1).toLocaleString('default', { month: 'long' }),
            revenue: d.revenue,
        });
    } else {
        matchStage.createdAt = {
            $gte: new Date(now.getFullYear(), 0, 1),
            $lte: new Date(now.getFullYear(), 11, 31),
        };
        groupStage = { _id: { $month: '$createdAt' }, revenue: { $sum: '$total.total' } };
        formatFn = d => ({
            label: new Date(now.getFullYear(), d._id - 1).toLocaleString('default', { month: 'long' }),
            revenue: d.revenue,
        });
    }

    try {
        const result = await Order.aggregate([
            { $match: matchStage },
            { $group: groupStage },
            { $sort: { _id: 1 } },
        ]);
        res.status(200).json(result.map(formatFn));
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: 'Something went wrong' });
    }
};


// ─── Admin Force Status Update (No Restrictions) ───────────────────────────
/**
 * @route   PUT /api/admin/order/force-update-status/:id
 * @desc    Admin can set any status without transition checks.
 * @access  Admin only
 */
export const forceUpdateOrderStatus = async (req, res) => {
    try {
        const { id } = req.params;
        const { status, reason } = req.body;
        if (!status) {
            return res.status(400).json({ message: "Status is required" });
        }

        const order = await Order.findById(id);
        if (!order) {
            return res.status(404).json({ message: "Order not found" });
        }

        const actor = actorFromReq(req);
        const wasCancelled = order.status === 'Cancelled';

        if (status === 'Cancelled') {
            const err = applyCancellation(order, { reason, actor, force: true });
            if (err) return res.status(400).json({ message: err });
        } else {
            order.status = status;
            clearCancellation(order);
        }
        await order.save();
        if (status === 'Cancelled' && !wasCancelled) {
            await releaseBookingDate(order.preferredDate?.toISOString().slice(0, 10));
        }

        await notifyStatusChange(order, { actor, status });

        return res.status(200).json({
            message: "Order status forcefully updated",
            data: order,
        });
    } catch (error) {
        console.error("Error force updating order status:", error);
        return res.status(500).json({ message: "Server error" });
    }
};
