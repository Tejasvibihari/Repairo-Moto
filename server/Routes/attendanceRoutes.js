import express from "express";
import {
    getToday,
    checkIn,
    checkOut,
    startBreak,
    endBreak,
    getMyAttendance,
    setAddress,
    getAttendanceReport,
    getAttendanceSettings,
    updateAttendanceSettings,
} from "../Controllers/attendanceController.js";
import { authenticateEmployee } from "../Middleware/employeeAuth.js";
import authAdmin from "../Middleware/authAdmin.js";
import { requirePermission } from '../Middleware/requirePermission.js';

// ── Employee side — mounted at /api/employee/attendance ──
export const attendanceRouter = express.Router();
attendanceRouter.get("/today", authenticateEmployee, getToday);
attendanceRouter.post("/check-in", authenticateEmployee, checkIn);
attendanceRouter.post("/check-out", authenticateEmployee, checkOut);
attendanceRouter.post("/break-start", authenticateEmployee, startBreak);
attendanceRouter.post("/break-end", authenticateEmployee, endBreak);
attendanceRouter.patch("/address", authenticateEmployee, setAddress);
attendanceRouter.get("/", authenticateEmployee, getMyAttendance);

// ── Admin side — mounted at /api/admin/attendance ──
export const attendanceAdminRouter = express.Router();
attendanceAdminRouter.get("/report", authAdmin, requirePermission('attendance.manage'), getAttendanceReport);
attendanceAdminRouter.get("/settings", authAdmin, requirePermission('attendance.manage'), getAttendanceSettings);
attendanceAdminRouter.put("/settings", authAdmin, requirePermission('attendance.manage'), updateAttendanceSettings);
