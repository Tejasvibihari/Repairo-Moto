import express from "express";
import { addVendor, deleteVendor, getAllVendor, updateVendorById } from "../Controllers/vendorController.js";
import { vendorUpload } from "../Middleware/vendorMulter.js";
import authAdmin from "../Middleware/authAdmin.js";
import authGeneric from '../Middleware/authGeneric.js';
import { notCustomer, requirePermission } from '../Middleware/requirePermission.js';


const router = express.Router();

router.post("/addvendor", authAdmin, requirePermission('vendors.manage'), vendorUpload.single('profileImage'), addVendor);
router.get("/getallvendor", authGeneric, notCustomer, getAllVendor);
router.delete("/deletevendor/:id", authAdmin, requirePermission('vendors.manage'), deleteVendor);
router.put("/updatevendor/:id", authAdmin, requirePermission('vendors.manage'), vendorUpload.single('profileImage'), updateVendorById);

export default router;