export const ORDER_STATUSES = [
    'Pending', 'Mechanic Assigned', 'Mechanic Start', 'Mechanic Arrived', 'In Progress',
    'Completion Requested', 'Work Completed', 'Invoice Generated', 'Completed', 'Cancelled',
];

// A line discount is stored as a percent ("Percentage") or as ₹ off the whole line ("Flat").
// The website's forms use "percentage" and "amount" (₹ off ONE unit), so stored lines are converted.
export const toFormDiscount = (item) => {
    const value = Number(item.discountPrice) || 0;
    if (/^percent/i.test(item.discountType || '')) return { discountType: 'percentage', discountPrice: value };
    const perUnit = ['flat', 'amount'].includes(item.discountType);
    const qty = Math.max(1, Number(item.quantity) || 1);
    return { discountType: 'amount', discountPrice: perUnit ? value : Math.round((value / qty) * 10000) / 10000 };
};

/** Price of one unit after a form discount ("percentage" / "amount"). */
export const formUnitPrice = ({ price, discountPrice, discountType }) => {
    const p = Number(price) || 0;
    const d = Number(discountPrice) || 0;
    return Math.max(0, discountType === 'percentage' ? p - (p * d) / 100 : p - d);
};

/** Price of one unit of a stored line. */
export const storedUnitPrice = (item) =>
    Number(item.effectivePrice) || formUnitPrice({ price: item.price, ...toFormDiscount(item) });

/** Google Maps link to the customer: the exact point when it was saved, otherwise the address. */
export const customerMapUrl = (order) => {
    const [lng, lat] = order?.userLocation?.coordinates || [];
    const place = lat && lng ? `${lat},${lng}` : [order?.address, order?.city].filter(Boolean).join(', ');
    return place ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(place)}` : null;
};
