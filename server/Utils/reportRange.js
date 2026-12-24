// ─────────────────────────────────────────────────────────────────────────────
// Date helpers — everything is bucketed in IST (Asia/Kolkata, UTC+05:30) so that
// "Today" means the admin's today, not the server's (usually UTC) today.
// ─────────────────────────────────────────────────────────────────────────────
const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
export const DAY_MS = 24 * 60 * 60 * 1000;

// Midnight IST of the day containing `date`, returned as a real UTC Date.
export const startOfDayIST = (date) => {
    const shifted = new Date(date.getTime() + IST_OFFSET_MS);
    shifted.setUTCHours(0, 0, 0, 0);
    return new Date(shifted.getTime() - IST_OFFSET_MS);
};

// 'YYYY-MM-DD' (an IST calendar day) → midnight IST as UTC Date, or null.
const parseISTDate = (str) => {
    if (typeof str !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(str)) return null;
    const d = new Date(`${str}T00:00:00+05:30`);
    return Number.isNaN(d.getTime()) ? null : d;
};

export const PERIODS = ['today', 'yesterday', 'week', 'last7', 'last30', 'month', 'year', 'custom'];

/**
 * Resolve a period key into a half-open range [start, end).
 * Also returns the immediately preceding range of equal length so the UI can
 * show "vs previous period" deltas.
 *
 *  today      – since midnight IST
 *  yesterday  – yesterday midnight → today midnight
 *  week       – calendar week to date (Monday 00:00 IST → now)
 *  last7      – last 7 days (incl. today)
 *  last30     – last 30 days (incl. today)
 *  month      – calendar month to date
 *  year       – calendar year to date
 *  custom     – ?from=YYYY-MM-DD&to=YYYY-MM-DD (both inclusive)
 */
export const resolveRange = ({ period, from, to }) => {
    const now = new Date();
    const todayStart = startOfDayIST(now);
    const tomorrowStart = new Date(todayStart.getTime() + DAY_MS);
    let start;
    let end = tomorrowStart;

    switch (period) {
        case 'today':
            start = todayStart;
            break;
        case 'yesterday':
            start = new Date(todayStart.getTime() - DAY_MS);
            end = todayStart;
            break;
        case 'week': {
            // todayStart shifted by the IST offset reads as 00:00 UTC of the IST day,
            // so getUTCDay() is the IST weekday. Monday = 0.
            const dow = (new Date(todayStart.getTime() + IST_OFFSET_MS).getUTCDay() + 6) % 7;
            start = new Date(todayStart.getTime() - dow * DAY_MS);
            break;
        }
        case 'last7':
            start = new Date(todayStart.getTime() - 6 * DAY_MS);
            break;
        case 'last30':
            start = new Date(todayStart.getTime() - 29 * DAY_MS);
            break;
        case 'month': {
            const s = new Date(todayStart.getTime() + IST_OFFSET_MS);
            s.setUTCDate(1);
            start = new Date(s.getTime() - IST_OFFSET_MS);
            break;
        }
        case 'year': {
            const s = new Date(todayStart.getTime() + IST_OFFSET_MS);
            s.setUTCMonth(0, 1);
            start = new Date(s.getTime() - IST_OFFSET_MS);
            break;
        }
        case 'custom': {
            const f = parseISTDate(from);
            const t = parseISTDate(to);
            if (!f || !t) return { error: 'Custom range needs valid from and to dates (YYYY-MM-DD).' };
            if (t < f) return { error: '"To" date cannot be before "From" date.' };
            if ((t - f) / DAY_MS > 731) return { error: 'Custom range cannot exceed 2 years.' };
            start = f;
            end = new Date(t.getTime() + DAY_MS); // make `to` inclusive
            break;
        }
        default:
            return { error: 'Invalid period.' };
    }

    const length = end.getTime() - start.getTime();
    return {
        start,
        end,
        prevStart: new Date(start.getTime() - length),
        prevEnd: start,
    };
};

// ── Chart bucketing ──────────────────────────────────────────────────────────
// hour buckets for ≤ 1 day, day buckets up to ~3 months, month buckets beyond.
// `wanted` (day | week | month) is the viewer's own choice, used when it gives a readable chart.
export const getGranularity = (start, end, wanted) => {
    const days = (end - start) / DAY_MS;
    if (days <= 1) return 'hour';
    if (wanted === 'day' && days <= 186) return 'day';
    if (wanted === 'week' && days > 7) return 'week';
    if (wanted === 'month' && days > 31) return 'month';
    if (days <= 92) return 'day';
    return 'month';
};

export const bucketKeyIST = (date, granularity) => {
    const s = new Date(date.getTime() + IST_OFFSET_MS).toISOString(); // IST wall-clock as ISO
    if (granularity === 'hour') return s.slice(11, 13);
    if (granularity === 'day') return s.slice(0, 10);
    if (granularity === 'week') { // the Monday of that week
        const d = new Date(`${s.slice(0, 10)}T00:00:00Z`);
        d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
        return d.toISOString().slice(0, 10);
    }
    return s.slice(0, 7);
};

// Every bucket of the range, also the empty ones, so the chart has no holes.
export const bucketKeys = (start, end, granularity) => {
    if (granularity === 'hour') return Array.from({ length: 24 }, (_, h) => String(h).padStart(2, '0'));
    const keys = new Set();
    for (let t = start.getTime(); t < end.getTime(); t += DAY_MS) keys.add(bucketKeyIST(new Date(t), granularity));
    return [...keys];
};

export const pctChange = (curr, prev) => {
    if (!prev) return curr ? null : 0; // null → "new" (no baseline to compare to)
    return Math.round(((curr - prev) / prev) * 1000) / 10;
};
