import express from "express";
import {
    getAppVersion,
    upsertAppVersion,
    listAppVersions,
    deleteAppVersion,
} from "../Controllers/appVersionController.js";
import authAdmin from "../Middleware/authAdmin.js";
import { requirePermission } from '../Middleware/requirePermission.js';

const router = express.Router();

router.get("/", getAppVersion);                    // GET /api/app-version?app=mobile&platform=android (public, called on app launch)
router.get("/all", authAdmin, requirePermission('settings.manage'), listAppVersions);     // GET /api/app-version/all (admin dashboard)
router.post("/", authAdmin, requirePermission('settings.manage'), upsertAppVersion);      // POST /api/app-version (admin updates when publishing)
router.delete("/:id", authAdmin, requirePermission('settings.manage'), deleteAppVersion); // DELETE /api/app-version/:id (admin)

export default router;
