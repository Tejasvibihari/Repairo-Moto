import express from "express";
import authAdmin from "../Middleware/authAdmin.js";
import { getStaffDetail, getStaffOverview } from "../Controllers/staffOverviewController.js";
import { requirePermission } from '../Middleware/requirePermission.js';

// Mounted at /api/admin/staff-overview — admins and managers can read pay-relevant numbers.
const router = express.Router();

router.get("/", authAdmin, requirePermission('staff.overview'), getStaffOverview);
router.get("/:employeeId", authAdmin, requirePermission('staff.overview'), getStaffDetail);

export default router;
