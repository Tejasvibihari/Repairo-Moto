import express from "express";

import {
    createLead,
    updateLead,
    getLead,
    getAllLeads,
    deleteLead,
    getLeadOverview,
} from "../Controllers/leadController.js";

import authAdmin from "../Middleware/authAdmin.js";
import { requirePermission } from '../Middleware/requirePermission.js';

const router = express.Router();

// Create lead
router.post(
    "/new",
    authAdmin,
    requirePermission('leads.own', 'leads.all'),
    createLead
);

// Admin overview: per-telecaller lead counts + status breakdown.
// Must stay above "/:id" or "overview" would be treated as an id.
router.get(
    "/overview",
    authAdmin,
    requirePermission('leads.all'),
    getLeadOverview
);

// Get all leads
router.get(
    "/",
    authAdmin,
    requirePermission('leads.own', 'leads.all'),
    getAllLeads
);

// Get single lead
router.get(
    "/:id",
    authAdmin,
    requirePermission('leads.own', 'leads.all'),
    getLead
);

// Update lead
router.put(
    "/:id",
    authAdmin,
    requirePermission('leads.own', 'leads.all'),
    updateLead
);

// Delete lead
router.delete(
    "/:id",
    authAdmin,
    requirePermission('leads.own', 'leads.all'),
    deleteLead
);

export default router;