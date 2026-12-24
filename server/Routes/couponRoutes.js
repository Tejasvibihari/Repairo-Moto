import express from 'express';
import authAdmin from '../Middleware/authAdmin.js';
import authUser from '../Middleware/authUser.js';
import {
    createCoupon,
    getAllCoupons,
    getCouponById,
    updateCoupon,
    deleteCoupon,
    toggleCouponStatus,
    getCouponUsageReport,
    verifyCoupon,
    applyCouponToOrder,
    removeCouponFromOrder,
    adminRemoveCouponFromOrder,
} from '../Controllers/couponController.js';
import { requirePermission } from '../Middleware/requirePermission.js';

// ─── Admin router — mount at /api/admin/coupons ──────────────────────────────
export const adminCouponRouter = express.Router();

adminCouponRouter.post('/create', authAdmin, requirePermission('coupons.manage'), createCoupon);
adminCouponRouter.get('/all', authAdmin, requirePermission('coupons.manage'), getAllCoupons);
adminCouponRouter.get('/:id', authAdmin, requirePermission('coupons.manage'), getCouponById);
adminCouponRouter.put('/:id', authAdmin, requirePermission('coupons.manage'), updateCoupon);
adminCouponRouter.delete('/:id', authAdmin, requirePermission('coupons.manage'), deleteCoupon);
adminCouponRouter.patch('/:id/toggle', authAdmin, requirePermission('coupons.manage'), toggleCouponStatus);
adminCouponRouter.get('/:id/usage', authAdmin, requirePermission('coupons.manage'), getCouponUsageReport);
adminCouponRouter.delete('/order/:orderId', authAdmin, requirePermission('coupons.manage', 'orders.manage'), adminRemoveCouponFromOrder); // remove a coupon from any order (pre-invoice)

// ─── User-facing router — mount at /api/coupons ──────────────────────────────
export const userCouponRouter = express.Router();

userCouponRouter.post('/verify', authUser, verifyCoupon);
userCouponRouter.post('/apply', authUser, applyCouponToOrder);
userCouponRouter.post('/remove', authUser, removeCouponFromOrder);

export default adminCouponRouter;