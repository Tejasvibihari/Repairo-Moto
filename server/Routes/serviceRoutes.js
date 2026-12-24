import express from 'express';
import authAdmin from '../Middleware/authAdmin.js';
import {
    listServices,
    getService,
    createService,
    updateService,
    deleteService,
} from '../Controllers/serviceController.js';
import { requirePermission } from '../Middleware/requirePermission.js';

// Mount at /api/admin/services
//
// Reading is also open to staff who create orders or invoices, because they pick from this list.
const router = express.Router();
router.use(authAdmin);
const canRead = requirePermission('services.manage', 'orders.manage', 'invoices.manage');

router.get('/', canRead, listServices);
router.get('/:id', canRead, getService);

router.post('/', requirePermission('services.manage'), createService);
router.put('/:id', requirePermission('services.manage'), updateService);
router.delete('/:id', requirePermission('services.manage'), deleteService);

export default router;
