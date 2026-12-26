import express from "express";
import cors from "cors";
import mongoose from "mongoose";
import dotenv from "dotenv";
import bodyParser from "body-parser";
import http from "http";
import { Server as SocketServer } from "socket.io";

// Import Routes
import adminRoutes from "./Routes/adminRoutes.js";
import brandRoutes from "./Routes/brandRoutes.js";
import orderRouter from "./Routes/orderRoutes.js";
import employeeRouter from "./Routes/employeeRoutes.js";
import vendorRouter from "./Routes/vendorRoutes.js";
import userRouter from "./Routes/userRoutes.js";
import employeeAuthRouter from "./Routes/employeeAuth.js";
import vendorAuthRouter from "./Routes/vendorAuth.js";
import blogRouter from "./Routes/blogRoutes.js";
import contactRouter from "./Routes/contactRoutes.js";
import vendorOrderRouter from "./Routes/vendorOrderRoutes.js";
import bikeProfileRoutes from "./Routes/bikeProfileRoutes.js";
import serviceAreaRoutes from "./Routes/serviceAreRoutes.js";
import notificationRouter from "./Routes/notificationsRoutes.js";
import adminNotificationRouter from "./Routes/adminNotificationRoutes.js";
import dashboardRouter from "./Routes/dashboardRoutes.js";
import telecallerDashboardRouter from "./Routes/telecallerDashboardRoutes.js";
import mechanicDashboardRouter from "./Routes/mechanicDashboardRoutes.js";
import deliveryDashboardRouter from "./Routes/deliveryDashboardRoutes.js";
import employeeDashboardRouter from "./Routes/employeeDashboardRoutes.js";
import paymentRouter from "./Routes/paymentRoutes.js";
import webhookRouter from "./Routes/webhookRoutes.js";
import chatRoutes from "./Routes/chatRoutes.js";
import manualInvoiceRouter from "./Routes/manualInvoiceRoutes.js";
import leadRouter from "./Routes/leadRoutes.js";
import appContentRouter from "./Routes/appContentRoutes.js";
import { adminCouponRouter, userCouponRouter } from "./Routes/couponRoutes.js";
import bannerRouter from "./Routes/bannerRoutes.js";
import appVersionRoutes from "./Routes/appVersionRoutes.js";
import { publicCareerRouter, adminCareerRouter } from "./Routes/careerRoutes.js";
import adminSettingsRoutes from "./Routes/adminSettingsRoutes.js";
import trackingAdminRouter from "./Routes/trackingAdminRoutes.js";
import tripRouter from "./Routes/tripRoutes.js";
import { adminBookingSlotRouter, publicBookingSlotRouter } from "./Routes/bookingSlotRoutes.js";
import staffOverviewRouter from "./Routes/staffOverviewRoutes.js";
import serviceRouter from "./Routes/serviceRoutes.js";
import servicePricingRouter from "./Routes/servicePricingRoutes.js";
import { attendanceRouter, attendanceAdminRouter } from "./Routes/attendanceRoutes.js";
import roleRouter from "./Routes/roleRoutes.js";
import jobRouter from "./Routes/jobRoutes.js";
import inventoryRouter from "./Routes/inventoryRoutes.js";
import { ensureUserIndexes } from "./Utils/userIndexes.js";
import { ensureAuthIndexes } from "./Utils/authIndexes.js";
import { ensureServiceIndexes } from "./Utils/serviceIndexes.js";
import "./Utils/photoCleanCron.js";
import './Utils/upcomingBookingReminder.js';
import './Utils/notificationScheduler.js';
import './Utils/mechanicStaleCron.js';
import './Utils/tripCron.js';
// Socket setup
import { setupChatSockets } from "./sockets/chatSocket.js";
import { setupTrackingSockets } from "./sockets/trackingSocket.js";

const app = express();
dotenv.config();

// Middleware
app.use(cors());

// Razorpay webhook needs raw body for signature verification — must be before bodyParser.json()
app.use("/api/webhooks/razorpay", express.raw({ type: "application/json" }));

app.use(bodyParser.json({ limit: "10mb" }));
app.use(bodyParser.urlencoded({ limit: "10mb", extended: true }));
app.use("/uploads", express.static("uploads"));
app.use("/static", express.static("static"));

// Routes
app.use("/api/admin", adminRoutes);
app.use("/api/admin/brands", brandRoutes);
app.use("/api/admin/order", orderRouter);
app.use("/api/admin/employee", employeeRouter);
app.use("/api/vendor", vendorRouter);
app.use("/api/user", userRouter);
app.use("/api/employee/auth", employeeAuthRouter);
app.use("/api/vendor/auth", vendorAuthRouter);
app.use("/api/admin/blog", blogRouter);
app.use("/api/contact", contactRouter);
app.use("/api/careers", publicCareerRouter);
app.use("/api/admin/careers", adminCareerRouter);
app.use("/api/vendor/vendororder", vendorOrderRouter);
app.use("/api/bike-profiles", bikeProfileRoutes);
app.use("/api/service-areas", serviceAreaRoutes);
app.use("/api/notifications", notificationRouter);
app.use("/api/admin/notifications", adminNotificationRouter);
app.use("/api/admin/dashboard", dashboardRouter);
app.use('/api/employee/dashboard/overview', employeeDashboardRouter);
app.use('/api/employee/dashboard', telecallerDashboardRouter);
app.use('/api/employee/dashboard/mechanic', mechanicDashboardRouter);
app.use('/api/employee/dashboard/delivery', deliveryDashboardRouter);
app.use("/api/orders", paymentRouter);
app.use("/api/webhooks", webhookRouter);
app.use("/api/chat", chatRoutes);
app.use('/api/manual-invoices', manualInvoiceRouter);
app.use('/api/lead/', leadRouter)
app.use("/api/app-content", appContentRouter);
app.use("/api/admin/coupons", adminCouponRouter);
app.use("/api/coupons", userCouponRouter);
app.use("/api/admin/banner", bannerRouter);
app.use("/api/app-version", appVersionRoutes);
app.use("/api/admin-settings", adminSettingsRoutes);
app.use("/api/admin/booking-slots", adminBookingSlotRouter);
app.use("/api/booking-slots", publicBookingSlotRouter);
app.use("/api/admin/tracking", trackingAdminRouter);
app.use("/api/employee/trips", tripRouter);
app.use("/api/admin/staff-overview", staffOverviewRouter);
app.use("/api/admin/roles", roleRouter);
app.use("/api/employee/jobs", jobRouter);
app.use("/api/admin/inventory", inventoryRouter);
app.use("/api/admin/services", serviceRouter);
app.use("/api/services", servicePricingRouter);
app.use("/api/employee/attendance", attendanceRouter);
app.use("/api/admin/attendance", attendanceAdminRouter);
// Used by the deployment (.github/deploy.sh) to see that the API and its database connection work
app.get("/api/health", (req, res) => {
    const ok = mongoose.connection.readyState === 1;
    res.status(ok ? 200 : 503).json({ ok });
});

app.get("/", (req, res) => {
    res.send("Welcome to the Repairo Admin API");
});

// MongoDB connection
mongoose
    .connect(process.env.MONGO_URI, {
        useNewUrlParser: true,
        useUnifiedTopology: true,
    })
    .then(async () => {
        console.log("MongoDB connected successfully");
        await ensureUserIndexes();
        await ensureAuthIndexes();
        await ensureServiceIndexes();
    })
    .catch((error) => console.error("MongoDB connection error:", error.message));

// --- Create HTTP server and attach Socket.IO ---
const server = http.createServer(app);
const io = new SocketServer(server, {
    cors: {
        origin: "*", // Restrict in production
        methods: ["GET", "POST"],
        credentials: true,
    },
});

// Make io accessible in routes/controllers (optional)
app.set("io", io);

// Initialize chat sockets
setupChatSockets(io);

// Initialize live mechanic tracking (server → admin)
setupTrackingSockets(io);

// Start server
const PORT = process.env.PORT || 5000;
server.listen(PORT, () => {
    console.log(`Server is running on port ${PORT}`);
});