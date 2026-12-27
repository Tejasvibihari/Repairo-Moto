import express from 'express';
import authAdmin from '../Middleware/authAdmin.js';
import { requirePermission } from '../Middleware/requirePermission.js';
import {
    adjustPart, cancelPurchase, correctPurchasePrice, createPart, createPurchase, listParts, listPurchases, listVendorTerms, orderInventory,
    partHistory, partsReport, pickParts, removePart, returnPurchased, setPurchasePaid, updatePart, updateVendorTerms,
} from '../Controllers/inventoryController.js';

const router = express.Router();
router.use(authAdmin);

const view = requirePermission('inventory.view');
const manage = requirePermission('inventory.manage');

// Whoever fills in the parts of an order or a bill may choose from the stock (no purchase prices).
router.get('/parts/pick', requirePermission('orders.assigned', 'orders.manage', 'invoices.manage', 'inventory.view'), pickParts);

router.get('/parts', view, listParts);
router.post('/parts', manage, createPart);
router.put('/parts/:id', manage, updatePart);
router.delete('/parts/:id', manage, removePart);
router.post('/parts/:id/adjust', manage, adjustPart);
router.get('/parts/:id/history', view, partHistory);

router.get('/purchases', manage, listPurchases);
router.post('/purchases', manage, createPurchase);
router.patch('/purchases/:id', manage, setPurchasePaid);
router.post('/purchases/:id/cancel', manage, cancelPurchase);
router.post('/purchases/:id/price', manage, correctPurchasePrice);
router.post('/purchases/:id/return', manage, returnPurchased);

router.get('/orders/:orderId', view, orderInventory);
router.get('/vendors', manage, listVendorTerms);
router.put('/vendors/:id', manage, updateVendorTerms);
router.get('/report', requirePermission('inventory.profit'), partsReport);

export default router;
