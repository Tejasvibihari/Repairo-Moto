import express from "express";
import authAdmin from "../Middleware/authAdmin.js";
import { bannerUpload } from "../Middleware/bannerMulter.js";
import {
    createBanner,
    getAllBanners,
    getActiveBanners,
    updateBanner,
    reorderBanners,
    deleteBanner,
} from "../Controllers/bannerController.js";
import { requirePermission } from '../Middleware/requirePermission.js';

const router = express.Router();

// Public — used by the mobile app to fetch the banners to display (max 5, admin order)
router.get("/active", getActiveBanners);

// Admin — manage banners
router.get("/", authAdmin, requirePermission('banners.manage'), getAllBanners);
router.post("/", authAdmin, requirePermission('banners.manage'), bannerUpload.single("image"), createBanner);
router.patch("/reorder", authAdmin, requirePermission('banners.manage'), reorderBanners);
router.patch("/:id", authAdmin, requirePermission('banners.manage'), bannerUpload.single("image"), updateBanner);
router.delete("/:id", authAdmin, requirePermission('banners.manage'), deleteBanner);

export default router;