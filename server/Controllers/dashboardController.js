import Order from '../Models/orderModel.js';
import ManualInvoice from '../Models/manualInvoiceModel.js';
import User from '../Models/userModel.js';
import Employee from '../Models/employeeModel.js';
import Vendor from '../Models/vendorModel.js';
import mongoose from 'mongoose';
import { countOrdersByBucket, orderScopeFor } from '../Utils/employeeStats.js';
import { DAY_MS, PERIODS, bucketKeyIST, bucketKeys, getGranularity, pctChange, resolveRange, startOfDayIST } from '../Utils/reportRange.js';
import { breakdowns, getBills, getReceipts, publicReceipt, receiptsByBucket, round2, totals } from '../services/revenueService.js';

const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Orders that are booked but work has not started yet.
const UPCOMING_STATUSES = ['Pending', 'Mechanic Assigned'];
// Manual invoices that count as "issued" (drafts / cancelled are reported separately).
const ISSUED_INVOICE_STATUSES = ['paid', 'unpaid'];

// ── GET /api/admin/dashboard ─────────────────────────────────────────────────
// Query params:
//   period       today | yesterday | week | last7 | last30 | month | year | custom   (default: month)
//   from, to     YYYY-MM-DD (IST, inclusive) — required when period=custom
//   city         exact city (case-insensitive)
//   serviceType  'Schedule Repair' | 'Emergency Repair'
//   mechanicId   Employee _id — orders and manual invoices of that mechanic
//   group        day | week | month — chart step (default: chosen from the range)
export const getAdminDashboard = async (req, res) => {
    try {
        const period = PERIODS.includes(req.query.period) ? req.query.period : 'month';
        const range = resolveRange({ period, from: req.query.from, to: req.query.to });
        if (range.error) {
            return res.status(400).json({ success: false, message: range.error });
        }
        const { start, end, prevStart, prevEnd } = range;

        // ── Scope filters (apply to every order-based number) ─────────────
        const scope = {};
        const city = (req.query.city || '').trim();
        if (city) scope.city = new RegExp(`^${escapeRegex(city)}$`, 'i');

        const serviceType = (req.query.serviceType || '').trim();
        if (serviceType) {
            if (!['Schedule Repair', 'Emergency Repair'].includes(serviceType)) {
                return res.status(400).json({ success: false, message: 'Invalid serviceType.' });
            }
            scope.serviceType = serviceType;
        }

        const mechanicId = (req.query.mechanicId || '').trim();
        if (mechanicId) {
            if (!mongoose.Types.ObjectId.isValid(mechanicId)) {
                return res.status(400).json({ success: false, message: 'Invalid mechanicId.' });
            }
            scope.mechanicIds = new mongoose.Types.ObjectId(mechanicId);
        }

        const periodMatch = { ...scope, createdAt: { $gte: start, $lt: end } };
        const prevMatch = { ...scope, createdAt: { $gte: prevStart, $lt: prevEnd } };
        const billedMatch = { ...periodMatch, status: { $ne: 'Cancelled' }, 'total.finalPayable': { $gt: 0 } };

        const granularity = getGranularity(start, end, req.query.group);

        // Upcoming = scheduled from today onwards, work not started. Ignores the
        // period filter on purpose (it is a look-ahead) but honours city / service /
        // mechanic scope.
        const todayStart = startOfDayIST(new Date());
        const tomorrowStart = new Date(todayStart.getTime() + DAY_MS);
        const in7Days = new Date(todayStart.getTime() + 7 * DAY_MS);
        const upcomingMatch = {
            ...scope,
            status: { $in: UPCOMING_STATUSES },
            preferredDate: { $gte: todayStart },
        };

        // Manual invoices have a city and a mechanic, but no service type: they are left out when
        // that filter is on, so every number on the page describes the same work.
        const invoiceScope = serviceType ? { _id: null } : {};
        if (city) invoiceScope['customerDetails.city'] = new RegExp(`^${escapeRegex(city)}$`, 'i');
        if (mechanicId) invoiceScope.$or = [{ 'mechanics.id': scope.mechanicIds }, { 'mechanic.id': scope.mechanicIds }];
        const money = { orders: scope, manual: serviceType ? null : invoiceScope };
        const invoiceMatch = { ...invoiceScope, invoiceDate: { $gte: start, $lt: end } };
        const prevInvoiceMatch = {
            ...invoiceScope,
            invoiceDate: { $gte: prevStart, $lt: prevEnd },
            status: { $in: ISSUED_INVOICE_STATUSES },
        };

        const mechanicFilter = { position: 'mechanic' };
        if (city) mechanicFilter.city = new RegExp(`^${escapeRegex(city)}$`, 'i');

        const [
            periodOrders,
            prevOrders,
            statusAgg,
            receipts,
            prevReceipts,
            bills,
            paymentAgg,
            recentOrders,
            bookedOrders,
            bookedInvoices,
            topServices,
            totalUsers,
            newUsers,
            totalMechanics,
            totalVendors,
            allTimeOrders,
            invoiceAgg,
            prevInvoiceCount,
            upcomingTotal,
            upcomingToday,
            upcomingNext7,
            upcomingList,
        ] = await Promise.all([
            Order.countDocuments(periodMatch),
            Order.countDocuments(prevMatch),

            // one pass instead of six countDocuments — also picks up statuses the
            // old dashboard silently ignored (Mechanic Arrived, Work Completed, …)
            Order.aggregate([
                { $match: periodMatch },
                { $group: { _id: '$status', count: { $sum: 1 } } },
            ]),

            getReceipts({ start, end, ...money }),
            getReceipts({ start: prevStart, end: prevEnd, ...money }),
            getBills({ start, end, ...money }),

            // Payment health: only orders that actually have a bill and aren't cancelled
            Order.aggregate([
                { $match: billedMatch },
                {
                    $group: {
                        _id: '$paymentStatus',
                        count: { $sum: 1 },
                        outstanding: {
                            $sum: {
                                $max: [0, { $subtract: ['$total.finalPayable', { $ifNull: ['$amountPaid', 0] }] }],
                            },
                        },
                    },
                },
            ]),

            Order.find(periodMatch)
                .sort({ updatedAt: -1 })
                .limit(10)
                .select('orderId name city status serviceType total paymentStatus createdAt updatedAt assignedMechanics')
                .lean(),

            // When work comes in (chart and busy-hours grid)
            Order.find(periodMatch).select('createdAt').lean(),
            ManualInvoice.find({ ...invoiceScope, createdAt: { $gte: start, $lt: end }, status: { $in: ISSUED_INVOICE_STATUSES } }).select('createdAt').lean(),

            Order.aggregate([
                { $match: periodMatch },
                { $unwind: '$services' },
                { $group: { _id: '$services', count: { $sum: 1 } } },
                { $sort: { count: -1 } },
                { $limit: 5 },
            ]),

            // Users have no city, so these two are global by design
            User.countDocuments(),
            User.countDocuments({ createdAt: { $gte: start, $lt: end } }),
            Employee.countDocuments(mechanicFilter),
            Vendor.countDocuments(),

            // All-time orders within the current scope filters
            Order.countDocuments(scope),

            // Manual invoices in range, grouped by status
            ManualInvoice.aggregate([
                { $match: invoiceMatch },
                {
                    $group: {
                        _id: '$status',
                        count: { $sum: 1 },
                        amount: { $sum: { $ifNull: ['$total.finalPayable', 0] } },
                    },
                },
            ]),
            ManualInvoice.countDocuments(prevInvoiceMatch),

            Order.countDocuments(upcomingMatch),
            Order.countDocuments({ ...upcomingMatch, preferredDate: { $gte: todayStart, $lt: tomorrowStart } }),
            Order.countDocuments({ ...upcomingMatch, preferredDate: { $gte: todayStart, $lt: in7Days } }),
            Order.find(upcomingMatch)
                .sort({ preferredDate: 1, createdAt: 1 })
                .limit(8)
                .select('orderId name city status serviceType services preferredDate preferredTime assignedMechanics')
                .lean(),
        ]);

        // ── Shape results ─────────────────────────────────────────────────
        const statusCount = Object.fromEntries(statusAgg.map((s) => [s._id, s.count]));
        const orderStatus = {
            pending: statusCount['Pending'] || 0,
            mechanicAssigned: statusCount['Mechanic Assigned'] || 0,
            mechanicStart: statusCount['Mechanic Start'] || 0,
            mechanicArrived: statusCount['Mechanic Arrived'] || 0,
            inProgress: statusCount['In Progress'] || 0,
            completionRequested: statusCount['Completion Requested'] || 0,
            workCompleted: statusCount['Work Completed'] || 0,
            invoiceGenerated: statusCount['Invoice Generated'] || 0,
            completed: statusCount['Completed'] || 0,
            cancelled: statusCount['Cancelled'] || 0,
        };

        const pay = Object.fromEntries(paymentAgg.map((p) => [p._id, p]));
        const payments = {
            unpaid: pay.unpaid?.count || 0,
            partial: pay.partial?.count || 0,
            paid: pay.paid?.count || 0,
        };
        const outstandingAmount = (pay.unpaid?.outstanding || 0) + (pay.partial?.outstanding || 0);

        const inv = Object.fromEntries(invoiceAgg.map((r) => [r._id, r]));
        const invPaid = inv.paid?.count || 0;
        const invUnpaid = inv.unpaid?.count || 0;
        const invIssued = invPaid + invUnpaid;
        const manualInvoices = {
            total: invIssued,
            change: pctChange(invIssued, prevInvoiceCount),
            paid: invPaid,
            unpaid: invUnpaid,
            draft: inv.draft?.count || 0,
            cancelled: inv.cancelled?.count || 0,
            billedAmount: (inv.paid?.amount || 0) + (inv.unpaid?.amount || 0),
            paidAmount: inv.paid?.amount || 0,
            unpaidAmount: inv.unpaid?.amount || 0,
        };

        // ── Revenue: bookings + manual invoices, see services/revenueService.js ──
        const received = totals(receipts);
        const before = totals(prevReceipts);
        const receiptCount = received.ordersCount + received.manualCount;
        const revenue = {
            ...received,
            change: pctChange(received.total, before.total),
            ordersChange: pctChange(received.orders, before.orders),
            manualChange: pctChange(received.manual, before.manual),
            previous: before,
            bills: { orders: bills.orders, manual: bills.manual },
        };

        const keys = bucketKeys(start, end, granularity);
        const perBucket = (docs) => {
            const count = {};
            for (const d of docs) { const k = bucketKeyIST(d.createdAt, granularity); count[k] = (count[k] || 0) + 1; }
            return count;
        };
        const ordersIn = perBucket(bookedOrders);
        const invoicesIn = perBucket(bookedInvoices);
        const points = receiptsByBucket(receipts, keys, granularity).map((p) => ({
            key: p.key,
            revenue: p.total,            // read by app versions already installed
            orders: ordersIn[p.key] || 0,
            invoices: invoicesIn[p.key] || 0,
            fromOrders: p.orders,
            fromManual: p.manual,
        }));

        // busy[weekday Mon..Sun][3-hour block of the day], IST
        const busy = Array.from({ length: 7 }, () => Array.from({ length: 8 }, () => ({ orders: 0, manual: 0 })));
        const markBusy = (docs, kind) => docs.forEach(({ createdAt }) => {
            const ist = new Date(createdAt.getTime() + 5.5 * 60 * 60 * 1000);
            busy[(ist.getUTCDay() + 6) % 7][Math.floor(ist.getUTCHours() / 3)][kind] += 1;
        });
        markBusy(bookedOrders, 'orders');
        markBusy(bookedInvoices, 'manual');

        res.json({
            success: true,
            period,
            range: { from: start, to: new Date(end.getTime() - 1) },
            filters: { city: city || null, serviceType: serviceType || null, mechanicId: mechanicId || null },
            data: {
                kpi: {
                    periodRevenue: received.total,
                    revenueChange: revenue.change,
                    periodOrders,
                    ordersChange: pctChange(periodOrders, prevOrders),
                    totalOrders: allTimeOrders,
                    outstandingAmount,
                    avgOrderValue: receiptCount ? round2(received.total / receiptCount) : 0,
                    totalUsers,
                    newUsers,
                    totalMechanics,
                    totalVendors,
                },
                orderStatus,
                payments,
                manualInvoices,
                upcoming: {
                    total: upcomingTotal,
                    today: upcomingToday,
                    next7Days: upcomingNext7,
                    orders: upcomingList,
                },
                revenueChart: {
                    granularity,
                    points,
                },
                revenue,
                breakdown: breakdowns(receipts),
                busy,
                recentPayments: receipts.slice(0, 10).map(publicReceipt),
                topServices,
                recentOrders,
            },
        });
    } catch (err) {
        console.error('[Dashboard]', err);
        res.status(500).json({ success: false, message: err.message });
    }
};

// ── GET /api/admin/dashboard/filters ─────────────────────────────────────────
// Options that populate the dashboard filter sheet.
export const getDashboardFilterOptions = async (req, res) => {
    try {
        const [cities, mechanics] = await Promise.all([
            Order.distinct('city'),
            Employee.find({ position: 'mechanic' })
                .select('firstName lastName city')
                .sort({ firstName: 1 })
                .lean(),
        ]);

        res.json({
            success: true,
            data: {
                cities: cities.filter(Boolean).sort(),
                serviceTypes: ['Schedule Repair', 'Emergency Repair'],
                mechanics: mechanics.map((m) => ({
                    _id: m._id,
                    name: `${m.firstName || ''} ${m.lastName || ''}`.trim() || 'Unnamed',
                    city: m.city || '',
                })),
            },
        });
    } catch (err) {
        console.error('[Dashboard filters]', err);
        res.status(500).json({ success: false, message: err.message });
    }
};

export const getOrderCounts = async (req, res) => {
    try {
        const employee = req.employee; // from auth middleware
        if (!employee) {
            return res.status(401).json({ success: false, message: 'Unauthorized' });
        }

        // mechanic → orders where he is in `mechanicIds`; delivery → `deliveryId`;
        // managers → their city (Order.city is upper-case); anyone else → every order.
        const { total, pending, open, completed, cancelled } = await countOrdersByBucket(orderScopeFor(employee));

        // Buckets are exclusive:  pending + inProgress + completed + cancelled = total
        return res.status(200).json({
            success: true,
            data: {
                totalOrders: total,
                pendingOrders: pending,
                inProgressOrders: open,
                completedOrders: completed,
                cancelledOrders: cancelled,
            },
        });

    } catch (error) {
        console.error('Order counts error:', error);
        return res.status(500).json({
            success: false,
            message: 'Server error',
            error: error.message
        });
    }
};
