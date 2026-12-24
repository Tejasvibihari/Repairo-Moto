import express from "express";
import authAdmin from "../Middleware/authAdmin.js";
import { appContentUpload } from "../Middleware/appContentMulter.js";
import {
    createAppContent,
    deleteAppContent,
    getActiveAppContent,
    getAllAppContent,
    updateAppContent,
} from "../Controllers/appContentController.js";
import { requirePermission } from '../Middleware/requirePermission.js';

const router = express.Router();

router.get("/active", getActiveAppContent);
router.get("/", authAdmin, requirePermission('banners.manage'), getAllAppContent);
router.post("/", authAdmin, requirePermission('banners.manage'), appContentUpload.single("image"), createAppContent);
router.patch("/:id", authAdmin, requirePermission('banners.manage'), appContentUpload.single("image"), updateAppContent);
router.delete("/:id", authAdmin, requirePermission('banners.manage'), deleteAppContent);

export default router;
