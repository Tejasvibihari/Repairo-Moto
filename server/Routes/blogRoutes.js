import express from 'express';
import { blogUpload } from '../Middleware/blogMulter.js';
import { createBlog, deleteBlog, getAllBlogs, getBlogById, manageBlogById, manageBlogs, updateBlog } from '../Controllers/blogController.js';
import authAdmin from '../Middleware/authAdmin.js';
import { requirePermission } from '../Middleware/requirePermission.js';

const router = express.Router();

router.post("/create", authAdmin, requirePermission('blog.manage'), blogUpload.single("banner"), createBlog);
router.get("/manage", authAdmin, requirePermission('blog.manage'), manageBlogs);
router.get("/manage/:id", authAdmin, requirePermission('blog.manage'), manageBlogById);
router.put("/:id", authAdmin, requirePermission('blog.manage'), blogUpload.single("banner"), updateBlog);
router.delete("/:id", authAdmin, requirePermission('blog.manage'), deleteBlog);
// Public: published posts only
router.get("/getallblog", getAllBlogs);
router.get("/blogbyid/:id", getBlogById);
export default router;