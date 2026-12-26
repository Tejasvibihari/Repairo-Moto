// Utils/permissions.js
//
// Everything a staff member can be allowed to do. This is the ONLY list: the admin's role editor, the
// staff sidebar on the web, the Console app menu and the API checks all work from these keys.
// To add a feature: add it here, guard its routes with requirePermission(), add its menu entry.
//
// Attendance, notifications and the own profile are available to every staff member, so they are not listed.
// Creating staff and roles is deliberately NOT a permission: only admins can, or staff could promote themselves.

export const PERMISSION_GROUPS = [
    {
        group: 'Daily work',
        items: [
            { key: 'orders.assigned', label: 'Mechanic / delivery orders', hint: 'Travel, OTP and photo steps for orders assigned to them.', builtInOnly: true },
            { key: 'jobs.work', label: 'My Jobs', hint: 'Can be given a task on an order (washing, polishing, detailing…) and mark it started and done.' },
        ],
    },
    {
        group: 'Orders and billing',
        items: [
            { key: 'dashboard.view', label: 'Business dashboard', hint: 'Revenue, order totals and charts.' },
            { key: 'orders.view', label: 'See all orders', hint: 'Every customer order, with alerts for order updates.' },
            { key: 'orders.manage', label: 'Manage orders', hint: 'Create orders, assign staff, change status.', implies: ['orders.view', 'orders.reschedule'] },
            { key: 'orders.reschedule', label: 'Cancel and reschedule orders' },
            { key: 'invoices.manage', label: 'Invoices', hint: 'Create, edit and send invoices.' },
            { key: 'tracking.view', label: 'Live tracking', hint: 'Mechanics and delivery partners on the map.' },
        ],
    },
    {
        group: 'Parts inventory',
        items: [
            { key: 'inventory.view', label: 'See parts stock', hint: 'Which parts are there, how many, where, and the selling price. Not what they cost.' },
            { key: 'inventory.manage', label: 'Manage parts and purchases', hint: 'Add parts, record what was bought from vendors, vendor discounts and stock corrections. Sees purchase prices.', implies: ['inventory.view'] },
            { key: 'inventory.profit', label: 'Parts profit report', hint: 'What parts cost, what customers paid and the profit.', implies: ['inventory.view'] },
        ],
    },
    {
        group: 'Customers',
        items: [
            { key: 'leads.own', label: 'Own leads', hint: 'Add leads and follow up the ones they created.' },
            { key: 'leads.all', label: 'All leads', hint: 'Everyone’s leads and the lead report.' },
            { key: 'chat.reply', label: 'Chat support', hint: 'Read and answer customer messages.' },
            { key: 'users.view', label: 'Customer list', hint: 'Names, phone numbers and addresses.' },
            { key: 'users.manage', label: 'Suspend customers', implies: ['users.view'] },
            { key: 'referrals.manage', label: 'Referral wallets', hint: 'Balances and withdrawal requests.' },
        ],
    },
    {
        group: 'Marketing',
        items: [
            { key: 'coupons.manage', label: 'Coupons' },
            { key: 'banners.manage', label: 'App banners' },
            { key: 'notifications.send', label: 'Send notifications', hint: 'Messages to customers and service reminders.' },
            { key: 'whatsapp.manage', label: 'WhatsApp alerts' },
            { key: 'blog.manage', label: 'Blog' },
        ],
    },
    {
        group: 'Workshop',
        items: [
            { key: 'shop.manage', label: 'Shop status', hint: 'Open or close bookings.' },
            { key: 'slots.manage', label: 'Booking slots' },
            { key: 'services.manage', label: 'Services and prices' },
            { key: 'brands.manage', label: 'Bike brands and models' },
            { key: 'areas.manage', label: 'Service areas' },
            { key: 'vendors.manage', label: 'Vendors' },
        ],
    },
    {
        group: 'Team and settings',
        items: [
            { key: 'staff.overview', label: 'Staff overview', hint: 'Performance of every staff member.' },
            { key: 'attendance.manage', label: 'Attendance of all staff', hint: 'Attendance report and alert settings.' },
            { key: 'careers.manage', label: 'Job posts and applications' },
            { key: 'settings.manage', label: 'Company settings', hint: 'Company details, payment details and app versions.' },
        ],
    },
];

const ITEMS = PERMISSION_GROUPS.flatMap((g) => g.items);
const BY_KEY = new Map(ITEMS.map((p) => [p.key, p]));
export const ALL_PERMISSIONS = ITEMS.map((p) => p.key);

const MANAGER = [
    'dashboard.view', 'orders.view', 'orders.manage', 'orders.reschedule', 'invoices.manage', 'tracking.view',
    'leads.own', 'leads.all', 'chat.reply', 'referrals.manage',
    'coupons.manage', 'banners.manage', 'notifications.send', 'whatsapp.manage',
    'shop.manage', 'slots.manage', 'services.manage', 'brands.manage',
    'staff.overview', 'settings.manage',
    'inventory.view', 'inventory.manage',   // the profit report is given by the admin, role by role
];

// What the roles could do before roles became editable.
export const BUILT_IN_ROLES = [
    { key: 'mechanic', name: 'Mechanic', description: 'Repairs bikes at the customer’s place.', permissions: ['orders.assigned'] },
    { key: 'delivery', name: 'Delivery', description: 'Picks up and delivers bikes and parts.', permissions: ['orders.assigned'] },
    { key: 'telecaller', name: 'Telecaller', description: 'Calls leads and answers customers.', permissions: ['leads.own', 'invoices.manage', 'chat.reply', 'orders.reschedule'] },
    { key: 'operational manager', name: 'Operational Manager', description: 'Runs daily operations.', permissions: MANAGER },
    { key: 'manager', name: 'Manager', description: 'Runs the business with the admin.', permissions: MANAGER },
    { key: 'employee', name: 'Employee', description: 'General staff.', permissions: ['jobs.work'] },
];
export const BUILT_IN_KEYS = new Set(BUILT_IN_ROLES.map((r) => r.key));

// Names that mean something else in tokens and notifications.
export const RESERVED_KEYS = new Set(['admin', 'user', 'customer', 'vendor']);

export const normalizeRoleKey = (value) => String(value || '').trim().toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim();

/** Known keys only, implied permissions added, built-in-only ones dropped for other roles. */
export const cleanPermissions = (list, roleKey) => {
    const out = new Set();
    for (const key of Array.isArray(list) ? list : []) {
        const p = BY_KEY.get(key);
        if (!p || (p.builtInOnly && !['mechanic', 'delivery'].includes(roleKey))) continue;
        out.add(key);
        (p.implies || []).forEach((k) => out.add(k));
    }
    return ALL_PERMISSIONS.filter((k) => out.has(k));
};
