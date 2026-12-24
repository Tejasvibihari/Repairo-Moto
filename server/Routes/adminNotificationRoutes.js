import express from 'express';
import authAdmin from '../Middleware/authAdmin.js';
import {
    requireAdminOnly,
    previewAudience, createCampaign, listCampaigns, cancelCampaign,
    getConfig, updateConfig,
    setOrderFollowUp, listFollowUps,
} from '../Controllers/notificationAdminController.js';
import { requirePermission } from '../Middleware/requirePermission.js';

const router = express.Router();
router.use(authAdmin);

// Manual campaigns — Admin only
router.post('/campaigns/preview', requireAdminOnly, previewAudience);
router.post('/campaigns', requireAdminOnly, createCampaign);
router.get('/campaigns', requireAdminOnly, listCampaigns);
router.delete('/campaigns/:id', requireAdminOnly, cancelCampaign);

// Automatic service-reminder settings
router.get('/reminder-config', requirePermission('notifications.send', 'orders.view'), getConfig);
router.put('/reminder-config', requireAdminOnly, updateConfig);  // only admin can change

// Per-order reminder (staff who manage bookings can set it)
router.get('/follow-ups', requirePermission('orders.view'), listFollowUps);
router.put('/follow-up/:orderId', requirePermission('orders.manage'), setOrderFollowUp);

export default router;
