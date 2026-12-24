import express from "express";
import authUser from "../Middleware/authUser.js";
import authAdmin from "../Middleware/authAdmin.js";
import {
    getUserMessages,
    sendUserMessage,
    getChatOrdersList,
    getAdminMessages,
    sendAdminMessage,
    getUnreadCounts,
    markAdminMessagesRead,
    getReplySuggestions,
} from "../Controllers/chatController.js";
import { requirePermission } from '../Middleware/requirePermission.js';

const router = express.Router();

// User routes
router.get("/:orderId/messages", authUser, getUserMessages);
router.post("/:orderId/messages", authUser, sendUserMessage);

// Admin/Employee routes
router.get("/admin/orders", authAdmin, requirePermission('chat.reply'), getChatOrdersList);
router.get("/admin/:orderId/messages", authAdmin, requirePermission('chat.reply'), getAdminMessages);
router.post("/admin/:orderId/messages", authAdmin, requirePermission('chat.reply'), sendAdminMessage);
router.get("/admin/unread-counts", authAdmin, requirePermission('chat.reply'), getUnreadCounts);
router.post("/admin/:orderId/read", authAdmin, requirePermission('chat.reply'), markAdminMessagesRead);
router.get("/admin/:orderId/suggestions", authAdmin, requirePermission('chat.reply'), getReplySuggestions);

export default router;