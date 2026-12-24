import express from "express";
import { getAdminSettings, updateAdminSettings, getShopStatus, updateShopStatus, getBookingDateAvailability, updateBookingPolicy, getWhatsAppSettings, updateWhatsAppSettings } from "../Controllers/adminSettingsController.js";
import authAdmin from "../Middleware/authAdmin.js";
import { requirePermission } from '../Middleware/requirePermission.js';

const router = express.Router();

router.get("/", getAdminSettings);              // GET /api/admin-settings (public — invoice screens read company/payment info)
router.put("/", authAdmin, requirePermission('settings.manage'), updateAdminSettings); // PUT /api/admin-settings (admin — edit from Console settings screen)

router.get("/shop-status", getShopStatus);                  // GET /api/admin-settings/shop-status (public — customer app polls this)
router.put("/shop-status", authAdmin, requirePermission('shop.manage'), updateShopStatus);    // PUT /api/admin-settings/shop-status (admin — Console "Shop Status" screen)
router.get("/booking-availability", getBookingDateAvailability);
router.put("/booking-policy", authAdmin, requirePermission('shop.manage', 'slots.manage', 'settings.manage'), updateBookingPolicy);

router.get("/whatsapp", authAdmin, requirePermission('whatsapp.manage'), getWhatsAppSettings);     // admin — WhatsApp order-alert switch
router.put("/whatsapp", authAdmin, requirePermission('whatsapp.manage'), updateWhatsAppSettings);

export default router;