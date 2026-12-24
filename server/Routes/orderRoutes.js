import express from "express";
import {
    createManualOrder,
    getAllBookings,
    getOrderByUserId,
    getAllBookingsByEmployee,
    getAllBookingsByVendor,
    getOrderById,
    updateDelivery,
    updateMechanic,
    updateOrderStatus,
    updatePartsPrice,
    updateVendor,
    updateOrderandGenerateInvoice,
    userOrder,
    cancelOrder,
    rescheduleOrderByAdmin,
    rescheduleOrderByUser,
    getOrdersByPosition,
    completedOrders,
    completeRevenue,
    updateItems,
    confirmMechanicArrival,
    requestWorkStart,
    verifyWorkStart,
    markWorkComplete,
    confirmWorkCompletion,
    resendWorkStartOtp,
    resendCompletionOtp,
    forceUpdateOrderStatus,
    getInvoice,
    markPaidCod,
} from "../Controllers/orderController.js";
import authAdmin from "../Middleware/authAdmin.js";
import shopGate from "../Middleware/shopGate.js";
import authUser from "../Middleware/authUser.js";
import authGeneric from "../Middleware/authGeneric.js";
import { uploadSingle } from "../Middleware/photoUpload.js";
import { requirePermission } from '../Middleware/requirePermission.js';
import { orderAccess, selfOr } from '../Middleware/orderAccess.js';
import { addJob, getJobStaff, removeJob } from '../Controllers/jobController.js';

const router = express.Router();

// Who may do what with ONE order. Admins always may.
const canRead = orderAccess({
    people: ['customer', 'vendor', 'assigned', 'job'],
    permissions: ['orders.view', 'orders.reschedule', 'invoices.manage', 'chat.reply', 'tracking.view'],
});
const canWork = orderAccess({ people: ['assigned'], permissions: ['orders.manage'] });
const canTakeCash = orderAccess({ people: ['assigned'], permissions: ['orders.manage', 'invoices.manage'] });
const canPriceParts = orderAccess({ people: ['vendor'], permissions: ['orders.manage'] });

// -------------------------------------------------------------------
// ORDER CREATION
// -------------------------------------------------------------------
router.post("/manualorder", authAdmin, requirePermission('orders.manage'), createManualOrder);
router.post("/userorder", authUser, shopGate, userOrder);

// -------------------------------------------------------------------
// ORDER RETRIEVAL
// -------------------------------------------------------------------
router.get("/getallorder", authAdmin, requirePermission('orders.view'), getAllBookings);
router.get("/getorderbyid/:id", authGeneric, canRead, getOrderById);
router.get('/all', authUser, getOrderByUserId);

// -------------------------------------------------------------------
// MECHANIC FLOW
// -------------------------------------------------------------------

/**
 * @route   PUT /:id/mechanic-arrived
 * @desc    Mechanic confirms arrival. Status: Mechanic Assigned → Mechanic Arrived
 */
router.put('/:id/mechanic-arrived', authGeneric, canWork, confirmMechanicArrival);

/**
 * @route   POST /:id/request-work-start
 * @desc    Mechanic uploads before-photo (stored as temp) + triggers OTP to customer.
 *          Photo is only committed to beforePhotos[] after OTP is verified.
 *          If called again (retry/app restart), any old temp photo is deleted first.
 * @files   beforePhoto (multipart, image)
 */
router.post('/:id/request-work-start', authGeneric, canWork, uploadSingle('beforePhoto'), requestWorkStart);

/**
 * @route   POST /:id/verify-work-start
 * @desc    Mechanic submits customer OTP. On success temp photo → beforePhotos[].
 *          Status: Mechanic Arrived → In Progress
 * @body    { otp: string }
 */
router.post('/:id/verify-work-start', authGeneric, canWork, verifyWorkStart);

/**
 * @route   POST /:id/complete-work
 * @desc    Mechanic uploads after-photo (stored as temp) + triggers completion OTP.
 *          Photo is only committed to afterPhotos[] after confirmWorkCompletion.
 *          If called again (retry), old temp after-photo is deleted first.
 *          Status: In Progress → Work Completed
 * @files   afterPhoto (multipart, image)
 */
router.post('/:id/complete-work', authGeneric, canWork, uploadSingle('afterPhoto'), markWorkComplete);

/**
 * @route   POST /:id/confirm-completion
 * @desc    Customer submits completion OTP. On success temp photo → afterPhotos[].
 *          Status: Work Completed → Completed
 * @body    { otp: string }
 * @access  Private (assigned mechanic, office staff or the customer)
 */
router.post('/:id/confirm-completion', authGeneric, orderAccess({ people: ['customer', 'assigned'], permissions: ['orders.manage'] }), confirmWorkCompletion);

/**
 * @route   POST /:id/resend-work-start-otp
 * @desc    Regenerates work-start OTP. Existing temp before-photo is preserved.
 *          Returns 400 if no pending photo exists (mechanic must re-initiate flow).
 */
router.post('/:id/resend-work-start-otp', authGeneric, canWork, resendWorkStartOtp);

/**
 * @route   POST /:id/resend-completion-otp
 * @desc    Regenerates completion OTP. Existing temp after-photo is preserved.
 *          Returns 400 if no pending photo exists (mechanic must re-initiate flow).
 */
router.post('/:id/resend-completion-otp', authGeneric, canWork, resendCompletionOtp);

// -------------------------------------------------------------------
// COD PAYMENT
// -------------------------------------------------------------------
router.post('/:id/mark-paid-cod', authGeneric, canTakeCash, markPaidCod);

// -------------------------------------------------------------------
// ADMIN ASSIGNMENT & STATUS
// -------------------------------------------------------------------
router.put("/update/updateMechanic/:id", authAdmin, requirePermission('orders.manage'), updateMechanic);
router.put("/updateDelivery/:id", authAdmin, requirePermission('orders.manage'), updateDelivery);
router.put("/updateVendor/:id", authAdmin, requirePermission('orders.manage'), updateVendor);
router.put("/updateStatus/:id", authAdmin, requirePermission('orders.manage'), updateOrderStatus);

//---------------------------------------------------------------------
// FORCE UPDATE STATUS
//---------------------------------------------------------------------
router.put("/force-update-status/:id", authAdmin, requirePermission('orders.manage'), forceUpdateOrderStatus);
// -------------------------------------------------------------------
// JOBS FOR OTHER STAFF (washer, detailer…)
// -------------------------------------------------------------------
router.get('/job-staff', authAdmin, requirePermission('orders.manage'), getJobStaff);
router.post('/:id/jobs', authAdmin, requirePermission('orders.manage'), addJob);
router.delete('/:id/jobs/:jobId', authAdmin, requirePermission('orders.manage'), removeJob);

// -------------------------------------------------------------------
// EMPLOYEE / VENDOR
// -------------------------------------------------------------------
router.get("/getorder/:employeeId", authGeneric, selfOr((req) => req.params.employeeId, 'orders.view', 'staff.overview'), getAllBookingsByEmployee);
router.get("/vendor/:vendorId", authGeneric, selfOr((req) => req.params.vendorId, 'orders.view', 'vendors.manage'), getAllBookingsByVendor);
router.get("/employee/getorderbyid/:id", authGeneric, canRead, getOrderById);

// -------------------------------------------------------------------
// PARTS & INVOICE
// -------------------------------------------------------------------
router.put('/bookings/:id/update-parts', authGeneric, canWork, updateItems);
router.put('/bookings/:id/update-parts-price', authGeneric, canPriceParts, updatePartsPrice);
router.put('/:id/update-order/generate-invoice', authAdmin, requirePermission('orders.manage', 'invoices.manage'), updateOrderandGenerateInvoice);
router.get('/:id/invoice', authGeneric, canRead, getInvoice);

// -------------------------------------------------------------------
// CANCELLATION
// -------------------------------------------------------------------
router.put('/cancel/:id', authGeneric, cancelOrder);

// -------------------------------------------------------------------
// RESCHEDULE
// -------------------------------------------------------------------

/**
 * @route   PUT /reschedule/:id
 * @desc    Admin / manager / telecaller moves a booking to a new date + time.
 *          Allowed only while status is Pending or Mechanic Assigned.
 * @body    { preferredDate: 'YYYY-MM-DD', preferredTime: '10:00 AM', reason?: string }
 * @access  Private (authAdmin)
 */
router.put('/reschedule/:id', authAdmin, requirePermission('orders.reschedule'), rescheduleOrderByAdmin);

/**
 * @route   PUT /user-reschedule/:id
 * @desc    Customer reschedules their own booking. Allowed only while status is
 *          Pending or Mechanic Assigned (i.e. until the mechanic has arrived).
 * @body    { preferredDate: 'YYYY-MM-DD', preferredTime: '10:00 AM', reason?: string }
 * @access  Private (authUser)
 */
router.put('/user-reschedule/:id', authUser, rescheduleOrderByUser);

// -------------------------------------------------------------------
// ROLE-BASED ORDER FETCH
// -------------------------------------------------------------------
router.get('/by-position', authGeneric, selfOr((req) => req.query.employeeId, 'orders.view', 'staff.overview'), getOrdersByPosition);

// -------------------------------------------------------------------
// ANALYTICS
// -------------------------------------------------------------------
router.get('/orderstatus/completed-orders', authAdmin, requirePermission('dashboard.view'), completedOrders);
router.get('/orderstatus/revenue', authAdmin, requirePermission('dashboard.view'), completeRevenue);

export default router;