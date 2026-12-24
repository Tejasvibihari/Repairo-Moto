import fs from "fs";
import path from "path";
import Blog from "../Models/blogModel.js";


export const createBlog = async (req, res) => {
    try {
        const { title, content, author, status } = req.body;
        const banner = req.file ? `/uploads/blogs/${req.file.filename}` : null;

        if (!title || !content || !author) {
            return res.status(400).json({ message: "Title, Content, and Author are required." });
        }

        const newBlog = new Blog({
            title,
            content,
            banner,
            author,
            status: status || "draft"
        });

        const savedBlog = await newBlog.save();

        res.status(201).json({
            message: "Blog created successfully",
            blog: savedBlog
        });

    } catch (err) {
        console.error(err);
        res.status(500).json({ message: "Failed to create blog", error: err.message });
    }
};

export const getAllBlogs = async (req, res) => {
    try {
        const blogs = await Blog.find({ status: 'published' }).sort({ createdAt: -1 }); // latest first
        res.status(200).json({ success: true, blogs });
    } catch (error) {
        console.error("Error fetching blogs:", error);
        res.status(500).json({ success: false, message: "Internal Server Error" });
    }
};

// ─── Blog managers: drafts included ───────────────────────────────────────────

export const manageBlogs = async (req, res) => {
    try {
        res.status(200).json({ success: true, blogs: await Blog.find().sort({ createdAt: -1 }) });
    } catch (error) {
        console.error("Error fetching blogs:", error);
        res.status(500).json({ success: false, message: "Internal Server Error" });
    }
};

export const manageBlogById = async (req, res) => {
    const blog = await Blog.findById(req.params.id).catch(() => null);
    return blog ? res.status(200).json(blog) : res.status(404).json({ message: "Blog not found" });
};

const removeBanner = (banner) => {
    if (banner) fs.unlink(path.join("uploads", "blogs", path.basename(banner)), () => { });
};

export const updateBlog = async (req, res) => {
    try {
        const blog = await Blog.findById(req.params.id);
        if (!blog) return res.status(404).json({ message: "Blog not found" });
        const { title, content, author, status } = req.body;
        if (title !== undefined && !title.trim()) return res.status(400).json({ message: "Title is required." });
        if (content !== undefined && !content.trim()) return res.status(400).json({ message: "Content is required." });
        blog.set({
            ...(title !== undefined && { title }),
            ...(content !== undefined && { content }),
            ...(author && { author }),
            ...(status && { status }),
        });
        const oldBanner = blog.banner;
        if (req.file) blog.banner = `/uploads/blogs/${req.file.filename}`;
        await blog.save();
        if (req.file) removeBanner(oldBanner);
        res.status(200).json({ message: "Blog updated successfully", blog });
    } catch (error) {
        console.error("Error updating blog:", error);
        res.status(500).json({ message: "Failed to update blog" });
    }
};

export const deleteBlog = async (req, res) => {
    try {
        const blog = await Blog.findByIdAndDelete(req.params.id);
        if (!blog) return res.status(404).json({ message: "Blog not found" });
        removeBanner(blog.banner);
        res.status(200).json({ message: "Blog deleted successfully" });
    } catch (error) {
        console.error("Error deleting blog:", error);
        res.status(500).json({ message: "Failed to delete blog" });
    }
};


export const getBlogById = async (req, res) => {
    try {
        const blogId = req.params.id;

        const blog = await Blog.findById(blogId);

        if (blog?.status !== 'published') {
            return res.status(404).json({ message: "Blog not found" });
        }

        res.status(200).json(blog);
    } catch (error) {
        console.error("Error fetching blog by ID:", error);
        res.status(500).json({ message: "Server error", error: error.message });
    }
};