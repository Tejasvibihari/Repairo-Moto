import Lead from '../Models/leadModel.js';
import { addDays, buildAttendanceStats, istEnd, istStart } from '../Utils/employeeStats.js';
import { bucketKeyIST, bucketKeys, getGranularity, pctChange, PERIODS, resolveRange } from '../Utils/reportRange.js';
import { getBills, getReceipts, publicReceipt, receiptsByBucket, totals } from '../services/revenueService.js';
import { istDateKey, istMonthKey } from '../Utils/attendanceUtils.js';

// Statuses that mean "this lead is finished" — a follow-up date on them no longer needs action.
const CONVERTED = ['booked', 'completed', 'direct_booking'];
const CLOSED = [...CONVERTED, 'not_interested'];

// Numbers for the chosen period: the leads this person added in it, and the money received in it
// on manual invoices that belong to them (made from one of their leads, or created by them).
const buildAnalytics = async (query, employee, baseMatch) => {
    const period = PERIODS.includes(query.period) ? query.period : 'month';
    const range = resolveRange({ period, from: query.from, to: query.to });
    if (range.error) return range;
    const { start, end, prevStart, prevEnd } = range;
    const granularity = getGranularity(start, end, query.group);

    const [leads, leadsBefore, mine] = await Promise.all([
        Lead.find({ ...baseMatch, createdAt: { $gte: start, $lt: end } }).select('status source createdAt').lean(),
        Lead.countDocuments({ ...baseMatch, createdAt: { $gte: prevStart, $lt: prevEnd } }),
        Lead.find(baseMatch).distinct('_id'),
    ]);
    const manual = { $or: [{ leadId: { $in: mine } }, { 'createdBy.id': employee._id }] };
    const only = { orders: null, manual };
    const [receipts, receiptsBefore, bills] = await Promise.all([
        getReceipts({ start, end, ...only }),
        getReceipts({ start: prevStart, end: prevEnd, ...only }),
        getBills({ start, end, ...only }),
    ]);

    const tally = (rows, keyOf) => {
        const map = new Map();
        for (const lead of rows) {
            const key = keyOf(lead);
            const row = map.get(key) || { name: key, total: 0, converted: 0 };
            row.total += 1;
            if (CONVERTED.includes(lead.status)) row.converted += 1;
            map.set(key, row);
        }
        return map;
    };
    const keys = bucketKeys(start, end, granularity);
    const perBucket = tally(leads, (l) => bucketKeyIST(l.createdAt, granularity));
    const converted = leads.filter((l) => CONVERTED.includes(l.status)).length;
    const money = totals(receipts);

    return {
        period,
        range: { from: start, to: new Date(end.getTime() - 1) },
        leads: {
            added: leads.length,
            change: pctChange(leads.length, leadsBefore),
            converted,
            conversionPct: leads.length ? Math.round((converted / leads.length) * 100) : 0,
        },
        revenue: { total: money.total, count: money.manualCount, change: pctChange(money.total, totals(receiptsBefore).total), bills: bills.manual },
        granularity,
        points: receiptsByBucket(receipts, keys, granularity).map((p) => ({
            key: p.key,
            revenue: p.total,
            leads: perBucket.get(p.key)?.total || 0,
            converted: perBucket.get(p.key)?.converted || 0,
        })),
        sources: [...tally(leads, (l) => l.source || 'other').values()].sort((a, b) => b.total - a.total),
        statuses: Object.fromEntries([...tally(leads, (l) => l.status)].map(([k, v]) => [k, v.total])),
        recentPayments: receipts.slice(0, 6).map(publicReceipt),
    };
};

// GET /api/employee/dashboard?period=&from=&to=&group=
export const getTelecallerDashboard = async (req, res) => {
    try {
        const employee = req.employee;
        const leadBy = req.user?.leadBy;

        if (!employee || !leadBy) {
            return res.status(401).json({ success: false, message: 'Unauthorized' });
        }

        // "Today" and "this month" are IST days, not the server's (usually UTC) day.
        const now = new Date();
        const today = istDateKey(now);
        const month = istMonthKey(now);
        const dayStart = istStart(today);
        const dayEnd = istEnd(today);
        const monthStart = istStart(`${month}-01`);

        // Same ownership rule as the admin Staff Overview: by id, falling back to the
        // name for older leads that were saved before `leadById` existed.
        const baseMatch = {
            isDeleted: { $ne: true },
            $or: [{ leadById: employee._id }, { leadById: null, leadBy }],
        };
        const openFollowUp = { status: { $nin: CLOSED } };

        const [
            totalAssigned,
            statusAgg,
            newToday,
            followUpsToday,
            overdueFollowUps,
            bookedCount,
            convertedCount,
            monthLeads,
            monthConverted,
            invoicesLinked,
            recentLeads,
            att,
            analytics,
        ] = await Promise.all([
            Lead.countDocuments(baseMatch),
            Lead.aggregate([
                { $match: baseMatch },
                { $group: { _id: '$status', count: { $sum: 1 } } },
            ]),
            Lead.countDocuments({ ...baseMatch, createdAt: { $gte: dayStart, $lte: dayEnd } }),
            Lead.countDocuments({ ...baseMatch, ...openFollowUp, 'followUp.date': { $gte: dayStart, $lte: dayEnd } }),
            Lead.countDocuments({ ...baseMatch, ...openFollowUp, 'followUp.date': { $lt: dayStart } }),
            Lead.countDocuments({ ...baseMatch, status: 'booked' }),
            Lead.countDocuments({ ...baseMatch, status: { $in: CONVERTED } }),
            Lead.countDocuments({ ...baseMatch, createdAt: { $gte: monthStart, $lte: dayEnd } }),
            Lead.countDocuments({ ...baseMatch, status: { $in: CONVERTED }, createdAt: { $gte: monthStart, $lte: dayEnd } }),
            Lead.countDocuments({ ...baseMatch, 'invoice.linked': true }),
            Lead.find(baseMatch)
                .sort({ createdAt: -1 })
                .limit(10)
                .select('customer vehicle status followUp invoice createdAt')
                .lean(),
            buildAttendanceStats(employee._id, { today, month, now }),
            buildAnalytics(req.query, employee, baseMatch),
        ]);
        if (analytics.error) return res.status(400).json({ success: false, message: analytics.error });

        const countsByStatus = {};
        (statusAgg || []).forEach((it) => {
            countsByStatus[it._id] = it.count;
        });

        return res.status(200).json({
            success: true,
            data: {
                totalAssigned,
                countsByStatus,
                newToday,
                followUpsToday,
                overdueFollowUps,
                bookedCount,
                convertedCount,
                monthLeads,
                monthConverted,
                conversionPct: monthLeads ? Math.round((monthConverted / monthLeads) * 100) : 0,
                invoicesLinked,
                analytics,
                recentLeads,
                attendance: att.attendance,
                week: Array.from({ length: 7 }, (_, i) => {
                    const date = addDays(today, i - 6);
                    return { date, present: att.presentDays.has(date), minutes: att.minutesByDay.get(date) || 0 };
                }),
            },
        });
    } catch (err) {
        console.error('Telecaller dashboard error:', err);
        return res.status(500).json({ success: false, message: 'Could not load the dashboard.' });
    }
};

export default { getTelecallerDashboard };
