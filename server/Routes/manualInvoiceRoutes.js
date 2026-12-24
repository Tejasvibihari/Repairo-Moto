import express from 'express';
import {
    createManualInvoice,
    updateManualInvoice,
    deleteManualInvoice,
    getManualInvoiceById,
    getAllManualInvoices,
    listMechanics,
} from '../Controllers/manualInvoiceController.js';
import authAdmin from '../Middleware/authAdmin.js';
import { requirePermission } from '../Middleware/requirePermission.js';

const router = express.Router();

const adminOnly = requirePermission('invoices.manage');

// Every manual-invoice route requires a valid token
router.use(authAdmin);

// Create a new manual invoice (admin only)
router.post('/', adminOnly, createManualInvoice);

// Get all manual invoices (admin only)
router.get('/', adminOnly, getAllManualInvoices);

// Mechanics to pick from on the create-invoice screen (must stay above '/:id')
router.get('/mechanics', adminOnly, listMechanics);

// Get a single manual invoice by ID.
// Staff (e.g. telecallers) can open the invoice linked to one of their leads.
router.get('/:id', requirePermission('invoices.manage', 'orders.view', 'leads.own', 'leads.all'), getManualInvoiceById);

// Update a manual invoice by ID (admin only)
router.put('/:id', adminOnly, updateManualInvoice);

// Delete a manual invoice by ID (admin only)
router.delete('/:id', adminOnly, deleteManualInvoice);

export default router;
