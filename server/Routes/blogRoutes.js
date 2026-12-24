import express from 'express';
import { blogUpload } from '../Middleware/blogMulter.js';
import { createBlog, getAllBlogs, getBlogById } from '../Controllers/blogController.js';
import authAdmin from '../Middleware/authAdmin.js';
import { requirePermission } from '../Middleware/requirePermission.js';

const router = express.Router();

router.post("/create", authAdmin, requirePermission('blog.manage'), blogUpload.single("banner"), createBlog);
router.get("/getallblog", getAllBlogs);
router.get("/blogbyid/:id", getBlogById);
export default router;