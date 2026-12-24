import express from "express";
import authAdmin from "../Middleware/authAdmin.js";
import { getLiveMechanics, getTrackableStaff } from "../Controllers/mechanicTrackingController.js";
import { getOrderTrips } from "../Controllers/tripController.js";
import { requirePermission } from '../Middleware/requirePermission.js';

const router = express.Router();

// GET /api/admin/tracking/live
router.get("/live", authAdmin, requirePermission('tracking.view'), getLiveMechanics);

// GET /api/admin/tracking/staff  (online + offline, with the reason)
router.get("/staff", authAdmin, requirePermission('tracking.view'), getTrackableStaff);

// GET /api/admin/tracking/trips/order/:orderId  (distance + route of every trip of an order)
router.get("/trips/order/:orderId", authAdmin, requirePermission('tracking.view', 'orders.view'), getOrderTrips);

export default router;
