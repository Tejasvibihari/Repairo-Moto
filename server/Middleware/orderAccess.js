import mongoose from 'mongoose';
import Order from '../Models/orderModel.js';
import { can } from '../services/roleService.js';

const same = (a, b) => !!a && !!b && String(a) === String(b);
const deny = (res) => res.status(403).json({ success: false, message: 'You do not have access to this order.' });

/** How the signed-in person (req.user from authGeneric) is connected to this order. */
const linksTo = (user, order) => ({
    customer: user.model === 'User' && same(order.userId, user._id),
    vendor: user.model === 'Vendor' && same(order.vendorId, user._id),
    assigned: user.model === 'Employee'
        && (order.mechanicIds?.some((id) => same(id, user._id)) || same(order.deliveryId, user._id)),
    job: user.model === 'Employee' && !!order.jobs?.some((j) => same(j.employeeId, user._id)),
});

/**
 * Use AFTER authGeneric on routes with an order in :id (or `param`).
 * Lets in admins, staff with one of the `permissions`, and the people in `people`
 * ('customer' | 'vendor' | 'assigned' | 'job') who belong to this very order.
 */
export const orderAccess = ({ people = [], permissions = [], param = 'id' }) => async (req, res, next) => {
    try {
        if (!mongoose.Types.ObjectId.isValid(req.params[param])) {
            return res.status(404).json({ success: false, message: 'Order not found' });
        }
        if (req.user.model === 'Admin' || permissions.some((p) => can(req.user, p))) return next();

        const order = await Order.findById(req.params[param])
            .select('userId vendorId mechanicIds deliveryId jobs.employeeId').lean();
        if (!order) return res.status(404).json({ success: false, message: 'Order not found' });

        const links = linksTo(req.user, order);
        return people.some((p) => links[p]) ? next() : deny(res);
    } catch (error) {
        console.error('Order access check failed:', error);
        return res.status(500).json({ success: false, message: 'Server error' });
    }
};

/** Use AFTER authGeneric: the id in the request must be the signed-in person's own, unless they hold a permission. */
export const selfOr = (getId, ...permissions) => (req, res, next) => {
    const id = getId(req);
    if (req.user.model === 'Admin' || permissions.some((p) => can(req.user, p)) || same(id, req.user._id)) return next();
    return deny(res);
};
