import express from "express";
import { vendorSignIn } from "../Controllers/vendorController.js";
import authGeneric from "../Middleware/authGeneric.js";
import { vendorSendOtp, vendorVerifyOtp } from "../Controllers/staffOtpController.js";


const router = express.Router();

// Is this sign-in still valid? (the website asks when a vendor page opens)
router.get("/me", authGeneric, (req, res) => res.json({ success: true, role: req.user.model }));

router.post("/vendor-sign-in", vendorSignIn);
// WhatsApp OTP login
router.post("/send-otp", vendorSendOtp);
router.post("/verify-otp", vendorVerifyOtp);

export default router;