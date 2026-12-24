// Two books of work, two colours, everywhere on the dashboards.
export const BOOKS = [
    { id: 'orders', label: 'Bookings', color: '#b8800f' },
    { id: 'manual', label: 'Manual invoices', color: '#2a6fb5' },
];
export const INK = '#292929';

const rupees = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 });
const whole = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 });
export const money = (n) => rupees.format(n || 0);
export const count = (n) => whole.format(n || 0);

const short = (n) => {
    const step = [[1e7, 'Cr'], [1e5, 'L'], [1e3, 'K']].find(([size]) => n >= size);
    return step ? `${Number((n / step[0]).toFixed(1))}${step[1]}` : String(Number(n.toFixed(1)));
};
export const axisMoney = (n) => `₹${short(n)}`;
export const axisCount = (n) => short(n);

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const hour = (h) => `${h % 12 || 12} ${h < 12 ? 'am' : 'pm'}`;
/** Bucket key from the server → label. `long` is for the tooltip and the table. */
export const bucketLabel = (key, granularity, long = false) => {
    if (granularity === 'hour') return long ? `${hour(+key)} to ${hour((+key + 1) % 24)}` : hour(+key);
    const [y, m, d] = key.split('-').map(Number);
    if (granularity === 'month') return long ? `${MONTHS[m - 1]} ${y}` : MONTHS[m - 1];
    if (granularity === 'week' && long) return `Week from ${d} ${MONTHS[m - 1]} ${y}`;
    return long ? `${d} ${MONTHS[m - 1]} ${y}` : `${d} ${MONTHS[m - 1]}`;
};

export const day = (value, withYear = false) => new Date(value).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', ...(withYear && { year: 'numeric' }), timeZone: 'Asia/Kolkata' });
export const rangeText = (range) => {
    if (!range) return '';
    const from = day(range.from, true), to = day(range.to, true);
    return from === to ? from : `${from} to ${to}`;
};
