import express from "express";
import {
    createServiceArea,
    checkServiceAvailability,
    getAllServiceAreas,
    toggleServiceArea,
    updateServiceArea
} from "../Controllers/serviceAreaController.js";
import authAdmin from '../Middleware/authAdmin.js';
import { requirePermission } from '../Middleware/requirePermission.js';

const router = express.Router();

// Admin
router.post("/create", authAdmin, requirePermission('areas.manage'), createServiceArea);
router.get("/all", getAllServiceAreas);
router.put("/update/:id", authAdmin, requirePermission('areas.manage'), updateServiceArea);
router.patch("/toggle/:id", authAdmin, requirePermission('areas.manage'), toggleServiceArea);

// User
router.post("/check", checkServiceAvailability);

export default router;