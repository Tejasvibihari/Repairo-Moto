import {
    Bike, BookOpen, Briefcase, CalendarCheck, CalendarDays, Clock3, FilePlus, HandCoins, Home, Image, Map, MapPin,
    Megaphone, MessageCircle, Package, PhoneCall, QrCode, Receipt, ShoppingCart, Smartphone, Sparkles, Store, Ticket, Truck,
    UserCog, UserPlus, Users, Wallet, Wrench,
} from 'lucide-react';

/* The staff area, in one place. `needs` = the staff member must have ONE of these permissions
   (keys come from server/Utils/permissions.js); no `needs` = every staff member.
   The sidebar, the page guard and the home-screen shortcuts all read this list. */
export const STAFF_MENU = [
    { id: 'dashboard', path: '/employee/dashboard', label: 'Dashboard', icon: Home },
    { id: 'my-jobs', path: '/employee/my-jobs', label: 'My Jobs', icon: Sparkles, needs: ['jobs.work'] },
    { id: 'all-booking', path: '/employee/all-booking', label: 'My Orders', icon: ShoppingCart, needs: ['orders.assigned'] },
    {
        group: 'orders', label: 'Orders & Billing', icon: Truck,
        items: [
            { id: 'manager-orders', path: '/employee/manager-orders', label: 'Orders', icon: ShoppingCart, needs: ['orders.view'] },
            { id: 'invoices-create', path: '/employee/invoices/create', label: 'Create Invoice', icon: FilePlus, needs: ['invoices.manage'] },
            { id: 'invoices', path: '/employee/invoices', label: 'Invoices', icon: Receipt, needs: ['invoices.manage'] },
            { id: 'live-tracking', path: '/employee/live-tracking', label: 'Live Tracking', icon: MapPin, needs: ['tracking.view'] },
        ],
    },
    {
        group: 'customers', label: 'Customers', icon: Users,
        items: [
            { id: 'manager-leads', path: '/employee/manager-leads', label: 'All Leads', icon: PhoneCall, needs: ['leads.all'] },
            { id: 'leads', path: '/employee/leads', label: 'Leads', icon: PhoneCall, needs: ['leads.own', 'leads.all'], hideWith: 'leads.all' },
            { id: 'chat-support', path: '/employee/chat-support', label: 'Chat Support', icon: MessageCircle, needs: ['chat.reply'] },
            { id: 'all-user', path: '/employee/all-user', label: 'Customers', icon: Users, needs: ['users.view'] },
            { id: 'manage-qr', path: '/employee/manage-qr', label: 'Referral QR Codes', icon: QrCode, needs: ['users.view'] },
            { id: 'referral-wallets', path: '/employee/referral-wallets', label: 'Referral Wallets', icon: Wallet, needs: ['referrals.manage'] },
        ],
    },
    {
        group: 'marketing', label: 'Marketing', icon: Megaphone,
        items: [
            { id: 'manager-coupons', path: '/employee/manager-coupons', label: 'Coupons', icon: Ticket, needs: ['coupons.manage'] },
            { id: 'manager-banners', path: '/employee/manager-banners', label: 'Banners', icon: Image, needs: ['banners.manage'] },
            { id: 'manager-notifications', path: '/employee/manager-notifications', label: 'Send Notification', icon: Megaphone, needs: ['notifications.send'] },
            { id: 'manager-whatsapp', path: '/employee/manager-whatsapp', label: 'WhatsApp Alerts', icon: MessageCircle, needs: ['whatsapp.manage'] },
            { id: 'add-blog', path: '/employee/add-blog', label: 'Add Blog', icon: FilePlus, needs: ['blog.manage'] },
            { id: 'manage-blog', path: '/employee/manage-blog', label: 'Manage Blog', icon: BookOpen, needs: ['blog.manage'] },
        ],
    },
    {
        group: 'workshop', label: 'Workshop', icon: Store,
        items: [
            { id: 'inventory', path: '/employee/inventory', label: 'Parts Inventory', icon: Package, needs: ['inventory.view'] },
            { id: 'manager-shop', path: '/employee/manager-shop', label: 'Shop Status', icon: Store, needs: ['shop.manage'] },
            { id: 'manager-slots', path: '/employee/manager-slots', label: 'Booking Slots', icon: Clock3, needs: ['slots.manage'] },
            { id: 'manager-services', path: '/employee/manager-services', label: 'Services', icon: Wrench, needs: ['services.manage'] },
            { id: 'model', path: '/employee/model', label: 'Bike Brands', icon: Bike, needs: ['brands.manage'] },
            { id: 'service-area', path: '/employee/service-area', label: 'Service Areas', icon: Map, needs: ['areas.manage'] },
            { id: 'manage-vendor', path: '/employee/manage-vendor', label: 'Vendors', icon: Briefcase, needs: ['vendors.manage'] },
        ],
    },
    {
        group: 'team', label: 'Team & Settings', icon: UserCog,
        items: [
            { id: 'manager-staff', path: '/employee/manager-staff', label: 'Staff Overview', icon: Users, needs: ['staff.overview'] },
            { id: 'staff-attendance', path: '/employee/staff-attendance', label: 'Staff Attendance', icon: CalendarCheck, needs: ['attendance.manage'] },
            { id: 'careers', path: '/employee/careers', label: 'Careers', icon: UserPlus, needs: ['careers.manage'] },
            { id: 'app-version', path: '/employee/app-version', label: 'App Version', icon: Smartphone, needs: ['settings.manage'] },
        ],
    },
    { id: 'attendance', path: '/employee/attendance', label: 'My Attendance', icon: CalendarDays },
    { id: 'referral', path: '/employee/referral', label: 'Referral & Earnings', icon: HandCoins },
];

// Pages that are opened from another page, plus addresses used before the menus were merged.
const OTHER_PAGES = [
    { path: '/employee/edit-blog', needs: ['blog.manage'] },
    { path: '/employee/generate-invoice', needs: ['orders.manage', 'invoices.manage'] },
    { path: '/employee/manage-order', needs: ['orders.view'] },
    { path: '/employee/invoice', needs: ['orders.view'] },
    { path: '/employee/manager-invoices', needs: ['invoices.manage'] },
    { path: '/employee/manager-chat', needs: ['chat.reply'] },
];

const has = (permissions, needs) => !needs || needs.some((p) => permissions.includes(p));

/** The menu for one staff member: only allowed entries, no empty groups. */
export const menuFor = (permissions = []) => {
    const allowed = (i) => has(permissions, i.needs) && !(i.hideWith && permissions.includes(i.hideWith));
    return STAFF_MENU
        .map((e) => (e.group ? { ...e, items: e.items.filter(allowed) } : e))
        .filter((e) => (e.group ? e.items.length : allowed(e)))
        // a group with a single entry is shown as that entry
        .map((e) => (e.group && e.items.length === 1 ? e.items[0] : e));
};

const ALL_PAGES = [...STAFF_MENU.flatMap((e) => (e.group ? e.items : [e])), ...OTHER_PAGES];

/** May someone with these permissions open this address? (longest matching path decides) */
export const canOpen = (pathname, permissions = []) => {
    const page = ALL_PAGES
        .filter((p) => pathname === p.path || pathname.startsWith(`${p.path}/`))
        .sort((a, b) => b.path.length - a.path.length)[0];
    return has(permissions, page?.needs);
};
