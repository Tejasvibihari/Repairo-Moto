import express from "express";
import { updateBrand, updateModel, addBrand, addModel, deleteBrand, deleteModel, getBrands, getModels } from "../Controllers/brandController.js";
import authAdmin from "../Middleware/authAdmin.js";
import { requirePermission } from '../Middleware/requirePermission.js';

const router = express.Router();

router.post("/addbrand", authAdmin, requirePermission('brands.manage'), addBrand);
router.put('/update/:brandId', authAdmin, requirePermission('brands.manage'), updateBrand);
router.put('/updatemodel/:brandId/models/:modelId', authAdmin, requirePermission('brands.manage'), updateModel);
router.get("/getbrands", getBrands);
router.post("/addmodel", authAdmin, requirePermission('brands.manage'), addModel);
router.get("/getmodels", getModels); // Assuming you want to get models under a brand


// /api/admin / brands / delete/${brandId}
router.delete('/delete/:brandId', authAdmin, requirePermission('brands.manage'), deleteBrand);

// /api/admin/brands/delete/${brandId}/models/${modelId}
router.delete('/delete/:brandId/models/:modelId', authAdmin, requirePermission('brands.manage'), deleteModel);
export default router