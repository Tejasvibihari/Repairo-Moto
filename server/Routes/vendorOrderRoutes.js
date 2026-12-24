import express from 'express';
import authGeneric from '../Middleware/authGeneric.js';
import { orderAccess, selfOr } from '../Middleware/orderAccess.js';
import { getVendorOrderByOrderId, getVendorOrderByVendorId } from '../Controllers/vendorOrderController.js';

const router = express.Router();

router.get("/getvendororder/:vendorId", authGeneric, selfOr((req) => req.params.vendorId, 'orders.view', 'vendors.manage'), getVendorOrderByVendorId);
router.get("/getvendororder/orderid/:orderId", authGeneric,
    orderAccess({ people: ['vendor', 'assigned'], permissions: ['orders.view'], param: 'orderId' }), getVendorOrderByOrderId);

// /api/vendor/vendororder/getvendorOrder/:orderId
export default router;