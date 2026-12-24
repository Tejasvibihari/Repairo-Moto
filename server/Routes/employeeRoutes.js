import express from "express";
import { createEmployee, deleteEmployeeById, getAllEmployee, getEmployeeById, updateEmployeeById } from "../Controllers/employeeController.js";
import { employeeUpload } from "../Middleware/employeeMulter.js";
import authAdmin from "../Middleware/authAdmin.js";
import { attachReferralCode } from "../Middleware/referralMiddleware.js";
import authGeneric from '../Middleware/authGeneric.js';
import requireAdminRole from '../Middleware/requireAdminRole.js';
import { notCustomer } from '../Middleware/requirePermission.js';


const router = express.Router();

router.post("/addemployee", authAdmin, requireAdminRole, employeeUpload.fields([
    { name: 'profileImage', maxCount: 1 },
    { name: 'aadharFront', maxCount: 1 },
    { name: 'aadharBack', maxCount: 1 },
    { name: 'dlImage', maxCount: 1 }
]), createEmployee);
router.get("/getallemployee", authGeneric, notCustomer, getAllEmployee);
router.get("/getemployee/id/:id", authGeneric, notCustomer, getEmployeeById);
router.delete("/deleteemployee/:id", authAdmin, requireAdminRole, deleteEmployeeById);
router.put("/updateemployee/:id", authAdmin, requireAdminRole, employeeUpload.single("profileImage"), updateEmployeeById);


export default router;