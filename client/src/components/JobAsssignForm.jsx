import React, { useEffect, useState, useCallback } from 'react';
import axiosClient from '../service/axiosClient';
import AlertSnackBar from './ui/AlertSnackBar';
import CircularLoading from './ui/CircularLoading';
import {
    User, Wrench, Store, Calendar, Clock, CreditCard,
    MapPin, Phone, Mail, Bike, Package, Truck, RefreshCw,
    CheckCircle, Clock as ClockIcon, XCircle, FileText, DollarSign,
    Navigation, UserCheck, ExternalLink, IndianRupee, AlertCircle, ClipboardList,
} from 'lucide-react';
import { formatDate, formatTime } from '../utils/DateFormate';
import SelectMechanicDialog from './ui/SelectMechanicDialog';
import SelectDeliveryDialog from './ui/SelectDeliveryDialog';
import SelectVendorDialog from './ui/SelectVendorDialog';
import { Link, useLocation } from 'react-router-dom';
import useAccess from '../hooks/useAccess';
import OrderJobs from './OrderJobs';
import Dialog from '@mui/material/Dialog';
import DialogTitle from '@mui/material/DialogTitle';
import DialogContent from '@mui/material/DialogContent';
import DialogActions from '@mui/material/DialogActions';
import TextField from '@mui/material/TextField';
import Button from '@mui/material/Button';

// Must match MIN_CANCEL_REASON / MAX_CANCEL_REASON in server/Controllers/orderController.js
const MIN_CANCEL_REASON = 5;
const MAX_CANCEL_REASON = 300;

export default function JobAsssignForm({ id }) {
    const { can } = useAccess();
    const canManage = can('orders.manage');   // "See all orders" alone is read-only
    const invoicePath = useLocation().pathname.startsWith('/employee/') ? '/employee/generate-invoice' : '/generate-invoice-form';
    const [snackBarOpen, setSnackBarOpen] = useState(false);
    const [snackBarMessage, setSnackBarMessage] = useState('');
    const [snackBarSeverity, setSnackBarSeverity] = useState('success');
    const [vendors, setVendors] = useState([]);
    const [mechanic, setMechanic] = useState([]);
    const [delivery, setDelivery] = useState([]);
    const [orderById, setOrderById] = useState({});
    const [modalLoading, setModalLoading] = useState(false);
    const [loading, setLoading] = useState(false);
    const [activeSection, setActiveSection] = useState('customer');
    const [refreshTrigger, setRefreshTrigger] = useState(0);
    const [paymentStatusLoading, setPaymentStatusLoading] = useState(false);
    const [codLoading, setCodLoading] = useState(false);

    const [mechanicDialogOpen, setMechanicDialogOpen] = useState(false);
    const [deliveryDialogOpen, setDeliveryDialogOpen] = useState(false);
    const [vendorDialogOpen, setVendorDialogOpen] = useState(false);

    const [currentMechanics, setCurrentMechanics] = useState([]);

    // Status as stored on the server (orderById.status changes as soon as the dropdown changes)
    const [savedStatus, setSavedStatus] = useState('');

    // Cancellation reason dialog
    const [cancelDialogOpen, setCancelDialogOpen] = useState(false);
    const [cancelReason, setCancelReason] = useState('');
    const [cancelReasonError, setCancelReasonError] = useState('');

    const handleMechanicDialogOpen = () => setMechanicDialogOpen(true);
    const handleMechanicDialogClose = () => {
        setMechanicDialogOpen(false);
        setRefreshTrigger(prev => prev + 1);
    };

    const handleDeliveryDialogOpen = () => setDeliveryDialogOpen(true);
    const handleDeliveryDialogClose = () => {
        setDeliveryDialogOpen(false);
        setRefreshTrigger(prev => prev + 1);
    };

    const handleVendorDialogOpen = () => setVendorDialogOpen(true);
    const handleVendorDialogClose = () => {
        setVendorDialogOpen(false);
        setRefreshTrigger(prev => prev + 1);
    };

    const fetchDetails = useCallback(async () => {
        if (!id) return;
        try {
            setModalLoading(true);
            const results = await Promise.allSettled([
                axiosClient.get('/api/vendor/getallvendor'),
                axiosClient.get('/api/admin/employee/getallemployee?position=mechanic'),
                axiosClient.get('/api/admin/employee/getallemployee?position=delivery'),
                axiosClient.get(`/api/admin/order/employee/getorderbyid/${id}`),
            ]);
            setVendors(results[0].status === "fulfilled" ? results[0].value.data.vendors : []);
            setMechanic(results[1].status === "fulfilled" ? results[1].value.data.employees : []);
            setDelivery(results[2].status === "fulfilled" ? results[2].value.data.employees : []);
            const orderDetail = results[3].status === "fulfilled" ? results[3].value.data : null;
            console.log(orderDetail);
            if (orderDetail) {
                setOrderById(orderDetail);
                setSavedStatus(orderDetail.status || '');
                setCurrentMechanics(orderDetail.assignedMechanics || []);
            } else {
                setSnackBarMessage("Failed to fetch order details.");
                setSnackBarSeverity("error");
                setSnackBarOpen(true);
            }
            setModalLoading(false);
        } catch (error) {
            console.error(error);
            setSnackBarMessage("An unexpected error occurred.");
            setSnackBarSeverity("error");
            setSnackBarOpen(true);
            setModalLoading(false);
        }
    }, [id]);

    useEffect(() => {
        fetchDetails();
    }, [fetchDetails, refreshTrigger]);

    const handleCloseSnackBar = (event, reason) => {
        if (reason === 'clickaway') return;
        setSnackBarOpen(false);
    };

    // Sends the status change. `reason` is required by the backend when status is "Cancelled".
    const submitStatusUpdate = async (reason) => {
        try {
            setLoading(true);
            const payload = { status: orderById.status };
            if (orderById.status === 'Cancelled') payload.reason = reason;

            const response = await axiosClient.put(`/api/admin/order/updateStatus/${orderById._id}`, payload);
            if (response.status === 200) {
                setSnackBarMessage(orderById.status === 'Cancelled' ? "Order cancelled successfully!" : "Order status updated successfully!");
                setSnackBarSeverity('success');
                setSnackBarOpen(true);
                setCancelDialogOpen(false);
                setCancelReason('');
                setCancelReasonError('');
                fetchDetails();
            } else {
                setSnackBarMessage("Failed to update status.");
                setSnackBarSeverity('error');
                setSnackBarOpen(true);
            }
        } catch (error) {
            setSnackBarMessage(error.response?.data?.message || "Error updating status.");
            setSnackBarSeverity('error');
            setSnackBarOpen(true);
        } finally {
            setLoading(false);
        }
    };

    const updateOrderStatus = () => {
        if (!orderById.status) {
            setSnackBarMessage("Please select a valid status.");
            setSnackBarSeverity('warning');
            setSnackBarOpen(true);
            return;
        }
        // Moving to Cancelled -> ask for the reason first
        if (orderById.status === 'Cancelled') {
            if (savedStatus === 'Cancelled') {
                setSnackBarMessage("Order is already cancelled.");
                setSnackBarSeverity('info');
                setSnackBarOpen(true);
                return;
            }
            setCancelReason('');
            setCancelReasonError('');
            setCancelDialogOpen(true);
            return;
        }
        submitStatusUpdate();
    };

    const closeCancelDialog = () => {
        if (loading) return;
        setCancelDialogOpen(false);
        setCancelReasonError('');
    };

    const confirmCancel = () => {
        const cleaned = cancelReason.trim();
        if (cleaned.length < MIN_CANCEL_REASON) {
            setCancelReasonError(`Please enter a reason (at least ${MIN_CANCEL_REASON} characters).`);
            return;
        }
        if (cleaned.length > MAX_CANCEL_REASON) {
            setCancelReasonError(`Reason must be ${MAX_CANCEL_REASON} characters or fewer.`);
            return;
        }
        submitStatusUpdate(cleaned);
    };

    const updatePaymentStatus = async () => {
        try {
            setPaymentStatusLoading(true);
            const response = await axiosClient.put(`/api/admin/order/updateStatus/${orderById._id}`, {
                paymentStatus: orderById.paymentStatus,
            });
            if (response.status === 200) {
                setSnackBarMessage("Payment status updated!");
                setSnackBarSeverity('success');
                setSnackBarOpen(true);
                fetchDetails();
            } else {
                throw new Error("Failed");
            }
        } catch (error) {
            setSnackBarMessage(error.response?.data?.message || "Error updating payment status.");
            setSnackBarSeverity('error');
            setSnackBarOpen(true);
        } finally {
            setPaymentStatusLoading(false);
        }
    };

    const handleMarkPaidCod = async () => {
        if (!window.confirm('Mark this order as paid via cash? This will generate the invoice and complete the order.')) return;
        try {
            setCodLoading(true);
            const response = await axiosClient.post(`/api/admin/order/${orderById._id}/mark-paid-cod`, {
                amountCollected: orderById.total?.finalPayable || orderById.total?.total || 0,
            });
            setSnackBarMessage(`Payment recorded. Invoice #${response.data.invoice.invoiceNumber} generated.`);
            setSnackBarSeverity('success');
            setSnackBarOpen(true);
            fetchDetails();
        } catch (error) {
            setSnackBarMessage(error.response?.data?.message || "Failed to mark as paid.");
            setSnackBarSeverity('error');
            setSnackBarOpen(true);
        } finally {
            setCodLoading(false);
        }
    };

    const getStatusConfig = (status) => {
        switch (status) {
            case 'Pending': return { color: 'amber', icon: ClockIcon, label: 'Pending' };
            case 'Mechanic Assigned': return { color: 'indigo', icon: UserCheck, label: 'Mechanic Assigned' };
            case 'Mechanic Arrived': return { color: 'purple', icon: Navigation, label: 'Mechanic Arrived' };
            case 'In Progress': return { color: 'blue', icon: RefreshCw, label: 'In Progress' };
            case 'Completion Requested': return { color: 'cyan', icon: AlertCircle, label: 'Completion Requested' };
            case 'Work Completed': return { color: 'emerald', icon: CheckCircle, label: 'Work Completed' };
            case 'Invoice Generated': return { color: 'orange', icon: FileText, label: 'Invoice Generated' };
            case 'Completed': return { color: 'green', icon: CheckCircle, label: 'Completed' };
            case 'Cancelled': return { color: 'red', icon: XCircle, label: 'Cancelled' };
            default: return { color: 'gray', icon: ClockIcon, label: status || 'Pending' };
        }
    };

    const getPaymentBadgeClasses = (status) => {
        switch (status?.toLowerCase()) {
            case 'paid': return 'bg-green-100 text-green-700 border-green-200';
            case 'partial': return 'bg-amber-100 text-amber-700 border-amber-200';
            case 'unpaid': return 'bg-red-100 text-red-700 border-red-200';
            default: return 'bg-gray-100 text-gray-700 border-gray-200';
        }
    };

    const getCustomerName = () => {
        if (orderById.userId?.firstName) return `${orderById.userId.firstName} ${orderById.userId.lastName || ''}`.trim();
        return orderById.name || 'N/A';
    };

    const getCustomerEmail = () => orderById.userId?.email || orderById.email || 'N/A';
    const getCustomerPhone = () => orderById.userId?.phone || orderById.contactNo || 'N/A';

    const statusConfig = getStatusConfig(orderById.status);
    const StatusIcon = statusConfig.icon;

    const sections = [
        { id: 'customer', label: 'Customer', icon: User },
        { id: 'bike', label: 'Bike & Service', icon: Bike },
        { id: 'vendor', label: 'Vendor, Parts & Jobs', icon: Package },
        { id: 'schedule', label: 'Schedule & Status', icon: Calendar },
    ];

    // Progress bar width calculation based on 7-step flow
    const getProgressWidth = () => {
        const stepMap = {
            'Pending': 1,
            'Mechanic Assigned': 2,
            'Mechanic Arrived': 3,
            'In Progress': 4,
            'Completion Requested': 5,
            'Work Completed': 6,
            'Invoice Generated': 7,
            'Completed': 8,
            'Cancelled': 0,
        };
        const step = stepMap[orderById.status] || 0;
        return step === 0 ? '0%' : `${(step / 8) * 100}%`;
    };

    return (
        <>
            <AlertSnackBar open={snackBarOpen} message={snackBarMessage} severity={snackBarSeverity} onClose={handleCloseSnackBar} />

            <SelectMechanicDialog
                open={mechanicDialogOpen}
                onClose={handleMechanicDialogClose}
                data={mechanic}
                bookingId={orderById._id}
                currentMechanics={currentMechanics}
            />
            <SelectDeliveryDialog open={deliveryDialogOpen} onClose={handleDeliveryDialogClose} data={delivery} bookingId={orderById._id} />
            <SelectVendorDialog open={vendorDialogOpen} onClose={handleVendorDialogClose} data={vendors} bookingId={orderById._id} />

            {modalLoading ? (
                <div className="flex items-center justify-center p-16"><CircularLoading /></div>
            ) : (
                <div className="bg-white rounded-2xl shadow-xl overflow-hidden max-h-[calc(100vh-100px)] flex flex-col">
                    {/* Header with gradient */}
                    <div className="bg-gradient-to-r from-amber-500 to-amber-600 px-6 py-5 flex-shrink-0">
                        <div className="flex flex-wrap items-center justify-between gap-4">
                            <div>
                                <h1 className="text-2xl font-bold text-white">Order #{orderById.orderId || 'N/A'}</h1>
                                <p className="text-amber-100 text-sm mt-1">Manage order details, assignments, and status</p>
                            </div>
                            <div className="flex gap-3">
                                <div className="bg-white/20 backdrop-blur-sm rounded-full px-4 py-2 flex items-center gap-2">
                                    <StatusIcon size={18} className="text-white" />
                                    <span className="text-white font-medium">{statusConfig.label}</span>
                                </div>
                                <div className={`rounded-full px-4 py-2 flex items-center gap-2 border ${getPaymentBadgeClasses(orderById.paymentStatus)}`}>
                                    <IndianRupee size={18} />
                                    <span className="font-medium">
                                        {orderById.paymentStatus === 'paid' ? 'Paid' : orderById.paymentStatus === 'unpaid' ? 'Unpaid' : 'N/A'}
                                    </span>
                                </div>
                            </div>
                        </div>
                    </div>

                    {/* Scrollable content */}
                    <div className="flex-1 overflow-y-auto">
                        <div className="flex flex-col lg:flex-row">
                            {/* Sidebar - Order Summary */}
                            <div className="lg:w-80 bg-gray-50 border-r border-gray-200 p-5 space-y-6 flex-shrink-0">
                                <div>
                                    <h3 className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-3">Customer</h3>
                                    <div className="flex items-center gap-3">
                                        <div className="h-12 w-12 rounded-full bg-amber-100 flex items-center justify-center">
                                            <User size={22} className="text-amber-600" />
                                        </div>
                                        <div>
                                            <p className="font-semibold text-gray-800">{getCustomerName()}</p>
                                            <p className="text-sm text-gray-500 flex items-center gap-1"><Phone size={12} /> {getCustomerPhone()}</p>
                                        </div>
                                    </div>
                                </div>

                                <div>
                                    <h3 className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-3">Location</h3>
                                    <div className="space-y-2 text-sm">
                                        <p className="flex items-start gap-2 text-gray-600"><MapPin size={16} className="mt-0.5 flex-shrink-0" /> {orderById.address || 'N/A'}</p>
                                        <p className="flex items-center gap-2 text-gray-600"><Navigation size={16} /> {orderById.city || 'N/A'}</p>
                                        {orderById.isWithinServiceArea !== undefined && (
                                            <span className={`inline-flex items-center gap-1 text-xs px-2 py-1 rounded-full ${orderById.isWithinServiceArea ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'}`}>
                                                {orderById.isWithinServiceArea ? 'Within Service Area' : 'Outside Service Area'}
                                            </span>
                                        )}
                                    </div>
                                </div>

                                <div>
                                    <h3 className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-3">Bike Info</h3>
                                    <div className="bg-white rounded-lg p-3 shadow-sm border border-gray-100">
                                        <p className="font-medium text-gray-800">{orderById.selectedBrand} {orderById.selectedModel}</p>
                                        <p className="text-xs text-gray-500">{orderById.cc}cc • {orderById.bs}</p>
                                    </div>
                                </div>

                                <div className={canManage ? '' : 'hidden'}>
                                    <h3 className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-3">Quick Actions</h3>
                                    <div className="space-y-2">
                                        <button onClick={handleMechanicDialogOpen} className="w-full flex items-center justify-center gap-2 bg-white border border-gray-200 hover:border-amber-300 rounded-lg px-4 py-2 text-sm font-medium text-gray-700 transition">
                                            <Wrench size={16} /> {orderById.assignedMechanics?.length ? 'Change Mechanics' : 'Assign Mechanics'}
                                        </button>
                                        <button onClick={handleVendorDialogOpen} className="w-full flex items-center justify-center gap-2 bg-white border border-gray-200 hover:border-amber-300 rounded-lg px-4 py-2 text-sm font-medium text-gray-700 transition">
                                            <Store size={16} /> {orderById.assignedVendor ? 'Change Vendor' : 'Assign Vendor'}
                                        </button>
                                        <button onClick={handleDeliveryDialogOpen} className="w-full flex items-center justify-center gap-2 bg-white border border-gray-200 hover:border-amber-300 rounded-lg px-4 py-2 text-sm font-medium text-gray-700 transition">
                                            <Truck size={16} /> {orderById.assignedDelivery ? 'Change Delivery' : 'Assign Delivery'}
                                        </button>
                                        <button onClick={() => setActiveSection('vendor')} className="w-full flex items-center justify-center gap-2 bg-white border border-gray-200 hover:border-amber-300 rounded-lg px-4 py-2 text-sm font-medium text-gray-700 transition">
                                            <ClipboardList size={16} /> Assign Other Job
                                        </button>
                                    </div>
                                </div>
                            </div>

                            {/* Main Content */}
                            <div className="flex-1 p-6">
                                {/* Section Tabs */}
                                <div className="flex border-b border-gray-200 mb-6 overflow-x-auto">
                                    {sections.map(section => {
                                        const Icon = section.icon;
                                        return (
                                            <button
                                                key={section.id}
                                                onClick={() => setActiveSection(section.id)}
                                                className={`flex items-center gap-2 px-5 py-3 text-sm font-medium transition-all duration-200 border-b-2 whitespace-nowrap ${activeSection === section.id
                                                    ? 'border-amber-500 text-amber-600'
                                                    : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'
                                                    }`}
                                            >
                                                <Icon size={18} />
                                                {section.label}
                                            </button>
                                        );
                                    })}
                                </div>

                                {/* Customer Section */}
                                {activeSection === 'customer' && (
                                    <div className="space-y-6">
                                        <div className="grid md:grid-cols-2 gap-6">
                                            <div className="bg-gray-50 rounded-xl p-5">
                                                <h3 className="text-sm font-semibold text-gray-700 flex items-center gap-2 mb-4"><User size={18} /> Personal Details</h3>
                                                <div className="space-y-3">
                                                    <div><span className="text-gray-500 text-sm">Full Name</span><p className="font-medium">{getCustomerName()}</p></div>
                                                    <div><span className="text-gray-500 text-sm">Phone Number</span><p className="font-medium flex items-center gap-2"><Phone size={14} /> {getCustomerPhone()}</p></div>
                                                    <div><span className="text-gray-500 text-sm">Email Address</span><p className="font-medium flex items-center gap-2"><Mail size={14} /> {getCustomerEmail()}</p></div>
                                                </div>
                                            </div>
                                            <div className="bg-gray-50 rounded-xl p-5">
                                                <h3 className="text-sm font-semibold text-gray-700 flex items-center gap-2 mb-4"><MapPin size={18} /> Address Details</h3>
                                                <div className="space-y-3">
                                                    <div><span className="text-gray-500 text-sm">City</span><p className="font-medium">{orderById.city || 'N/A'}</p></div>
                                                    <div><span className="text-gray-500 text-sm">Full Address</span><p className="text-gray-700">{orderById.address || 'N/A'}</p></div>
                                                </div>
                                            </div>
                                        </div>
                                    </div>
                                )}

                                {/* Bike & Service Section */}
                                {activeSection === 'bike' && (
                                    <div className="space-y-6">
                                        <div className="grid md:grid-cols-2 gap-6">
                                            <div className="bg-gray-50 rounded-xl p-5">
                                                <h3 className="text-sm font-semibold text-gray-700 flex items-center gap-2 mb-4"><Bike size={18} /> Bike Specifications</h3>
                                                <div className="space-y-3">
                                                    <div className="flex justify-between"><span className="text-gray-500">Brand</span><span className="font-medium">{orderById.selectedBrand || 'N/A'}</span></div>
                                                    <div className="flex justify-between"><span className="text-gray-500">Model</span><span className="font-medium">{orderById.selectedModel === "other" ? orderById.modelName : orderById.selectedModel || 'N/A'}</span></div>
                                                    <div className="flex justify-between"><span className="text-gray-500">CC</span><span className="font-medium">{orderById.cc || 'N/A'}</span></div>
                                                    <div className="flex justify-between"><span className="text-gray-500">BS Standard</span><span className="font-medium">{orderById.bs || 'N/A'}</span></div>
                                                </div>
                                            </div>
                                            <div className="bg-gray-50 rounded-xl p-5">
                                                <h3 className="text-sm font-semibold text-gray-700 flex items-center gap-2 mb-4"><Wrench size={18} /> Service Requirements</h3>
                                                <div className="space-y-3">
                                                    <div><span className="text-gray-500">Services</span><div className="flex flex-wrap gap-2 mt-1">{orderById.services?.map((s, i) => <span key={i} className="bg-amber-100 text-amber-800 text-xs px-2 py-1 rounded-full">{s}</span>) || <span className="text-gray-400">None</span>}</div></div>
                                                    <div><span className="text-gray-500">Service Type</span><p className="font-medium">{orderById.serviceType || 'N/A'}</p></div>
                                                    <div><span className="text-gray-500">Issues Reported</span><p className="text-gray-700">{orderById.issues || 'No issues reported'}</p></div>
                                                </div>
                                            </div>
                                        </div>
                                        <div className="bg-amber-50 rounded-xl p-5 border border-amber-100">
                                            <div className="flex flex-wrap justify-between items-center gap-4">
                                                <div>
                                                    <h3 className="font-semibold text-gray-800">Assigned Mechanics</h3>
                                                    {orderById.assignedMechanics?.length > 0 ? (
                                                        <ul className="text-amber-700 list-disc list-inside">
                                                            {orderById.assignedMechanics.map((m, idx) => (
                                                                <li key={idx}>{typeof m === 'object' ? `${m.firstName} ${m.lastName}` : m}</li>
                                                            ))}
                                                        </ul>
                                                    ) : (
                                                        <p className="text-amber-700">Not assigned yet</p>
                                                    )}
                                                </div>
                                                <button onClick={handleMechanicDialogOpen} className={`px-5 py-2 bg-amber-500 hover:bg-amber-600 text-white rounded-lg text-sm font-medium transition items-center gap-2 ${canManage ? 'flex' : 'hidden'}`}>
                                                    <RefreshCw size={16} /> {orderById.assignedMechanics?.length ? 'Change' : 'Assign'} Mechanics
                                                </button>
                                            </div>
                                        </div>
                                    </div>
                                )}

                                {/* Vendor & Parts Section */}
                                {activeSection === 'vendor' && (
                                    <div className="space-y-6">
                                        <div className="grid md:grid-cols-2 gap-6">
                                            <div className="bg-gray-50 rounded-xl p-5">
                                                <h3 className="text-sm font-semibold text-gray-700 flex items-center gap-2 mb-4"><Package size={18} /> Parts Used</h3>
                                                {orderById.partsUsed?.length > 0 ? (
                                                    <div className="space-y-2">
                                                        {orderById.partsUsed.map((part, idx) => (
                                                            <div key={idx} className="flex justify-between items-center p-2 bg-white rounded-lg border">
                                                                <span className="font-medium">{part.partName}</span>
                                                                <div className="flex gap-2 text-sm"><span className="text-blue-600">Qty: {part.quantity}</span><span className="text-green-600">₹{part.price}</span></div>
                                                            </div>
                                                        ))}
                                                    </div>
                                                ) : <p className="text-gray-400 text-center py-4">No parts recorded</p>}
                                            </div>
                                            <div className="space-y-6">
                                                <div className="bg-amber-50 rounded-xl p-5 border border-amber-100">
                                                    <h3 className="font-semibold text-gray-800 flex items-center gap-2"><Store size={18} /> Vendor</h3>
                                                    <p className="mt-2 text-amber-700">{orderById.assignedVendor || 'Not assigned'}</p>
                                                    {canManage && <button onClick={handleVendorDialogOpen} className="mt-3 px-4 py-2 bg-amber-500 hover:bg-amber-600 text-white rounded-lg text-sm transition flex items-center gap-2"><RefreshCw size={16} /> {orderById.assignedVendor ? 'Change' : 'Assign'} Vendor</button>}
                                                </div>
                                                <div className="bg-amber-50 rounded-xl p-5 border border-amber-100">
                                                    <h3 className="font-semibold text-gray-800 flex items-center gap-2"><Truck size={18} /> Delivery Partner</h3>
                                                    <p className="mt-2 text-amber-700">{orderById.assignedDelivery || 'Not assigned'}</p>
                                                    {canManage && <button onClick={handleDeliveryDialogOpen} className="mt-3 px-4 py-2 bg-amber-500 hover:bg-amber-600 text-white rounded-lg text-sm transition flex items-center gap-2"><RefreshCw size={16} /> {orderById.assignedDelivery ? 'Change' : 'Assign'} Delivery</button>}
                                                </div>
                                                <OrderJobs order={orderById} canManage={canManage} />
                                            </div>
                                        </div>
                                    </div>
                                )}

                                {/* Schedule & Status Section */}
                                {activeSection === 'schedule' && (
                                    <div className="space-y-6">
                                        <div className="grid md:grid-cols-2 gap-6">
                                            <div className="bg-gray-50 rounded-xl p-5">
                                                <h3 className="text-sm font-semibold text-gray-700 flex items-center gap-2 mb-4"><Calendar size={18} /> Preferred Schedule</h3>
                                                <div className="space-y-3">
                                                    <div className="flex items-center gap-3"><Clock size={16} className="text-gray-400" /><div><p className="text-sm text-gray-500">Date</p><p className="font-medium">{formatDate(orderById.preferredDate) || 'N/A'}</p></div></div>
                                                    <div className="flex items-center gap-3"><Clock size={16} className="text-gray-400" /><div><p className="text-sm text-gray-500">Time</p><p className="font-medium">{orderById.preferredTime || 'N/A'}</p></div></div>
                                                </div>
                                            </div>
                                            <div className="bg-gray-50 rounded-xl p-5">
                                                <h3 className="text-sm font-semibold text-gray-700 flex items-center gap-2 mb-4"><CreditCard size={18} /> Payment Summary</h3>
                                                <div className="space-y-2">
                                                    <div className="flex justify-between">
                                                        <span className="text-gray-500">Status</span>
                                                        <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${getPaymentBadgeClasses(orderById.paymentStatus)}`}>
                                                            {orderById.paymentStatus === 'paid' ? 'Paid' : orderById.paymentStatus === 'unpaid' ? 'Unpaid' : 'N/A'}
                                                        </span>
                                                    </div>
                                                    <div className="flex justify-between"><span className="text-gray-500">Amount Paid</span><span className="font-medium">₹{orderById.amountPaid || 0}</span></div>
                                                    <div className="flex justify-between"><span className="text-gray-500">Balance Due</span><span className="font-medium">₹{orderById.balanceDue || 0}</span></div>
                                                    {orderById.total?.finalPayable > 0 && <div className="flex justify-between pt-2 border-t"><span className="font-semibold">Total Amount</span><span className="font-bold text-amber-600">₹{orderById.total.finalPayable}</span></div>}
                                                </div>
                                            </div>
                                        </div>

                                        {/* Status & Payment Update Cards */}
                                        <div className={canManage ? 'grid md:grid-cols-2 gap-6' : 'hidden'}>
                                            <div className="bg-white border border-gray-200 rounded-xl p-5 shadow-sm">
                                                <h3 className="text-sm font-semibold text-gray-700 mb-4">Update Order Status</h3>
                                                <div className="flex flex-col gap-3">
                                                    <select
                                                        value={orderById.status || 'Pending'}
                                                        onChange={(e) => setOrderById(prev => ({ ...prev, status: e.target.value }))}
                                                        className="px-4 py-2 border border-gray-300 rounded-lg focus:ring-amber-500 focus:border-amber-500"
                                                    >
                                                        <option value="Pending">Pending</option>
                                                        <option value="Mechanic Assigned">Mechanic Assigned</option>
                                                        <option value="Mechanic Arrived">Mechanic Arrived</option>
                                                        <option value="In Progress">In Progress</option>
                                                        <option value="Completion Requested">Completion Requested</option>
                                                        <option value="Work Completed">Work Completed</option>
                                                        <option value="Invoice Generated">Invoice Generated</option>
                                                        <option value="Completed">Completed</option>
                                                        <option value="Cancelled">Cancelled</option>
                                                    </select>
                                                    <button
                                                        onClick={updateOrderStatus}
                                                        disabled={loading}
                                                        className="px-6 py-2 bg-amber-500 hover:bg-amber-600 text-white rounded-lg font-medium transition flex items-center justify-center gap-2"
                                                    >
                                                        {loading ? <CircularLoading size={20} color="white" /> : <><RefreshCw size={16} /> Update Status</>}
                                                    </button>
                                                </div>
                                                <div className="mt-4 w-full bg-gray-200 rounded-full h-2">
                                                    <div className="h-2 rounded-full bg-amber-500 transition-all" style={{ width: getProgressWidth() }}></div>
                                                </div>
                                            </div>

                                            <div className="bg-white border border-gray-200 rounded-xl p-5 shadow-sm">
                                                <h3 className="text-sm font-semibold text-gray-700 mb-4">Payment Controls</h3>
                                                <div className="space-y-4">
                                                    <div>
                                                        <label className="block text-sm text-gray-500 mb-1">Payment Status</label>
                                                        <div className="flex gap-2">
                                                            <select
                                                                value={orderById.paymentStatus || 'unpaid'}
                                                                onChange={(e) => setOrderById(prev => ({ ...prev, paymentStatus: e.target.value }))}
                                                                className="flex-1 px-4 py-2 border border-gray-300 rounded-lg focus:ring-amber-500 focus:border-amber-500"
                                                            >
                                                                <option value="unpaid">Unpaid</option>
                                                                <option value="partial">Partially Paid</option>
                                                                <option value="paid">Paid</option>
                                                            </select>
                                                            <button
                                                                onClick={updatePaymentStatus}
                                                                disabled={paymentStatusLoading}
                                                                className="px-4 py-2 bg-blue-500 hover:bg-blue-600 text-white rounded-lg font-medium transition"
                                                            >
                                                                {paymentStatusLoading ? <CircularLoading size={16} color="white" /> : 'Update'}
                                                            </button>
                                                        </div>
                                                    </div>
                                                    {orderById.status === 'Invoice Generated' && orderById.paymentStatus !== 'paid' && (
                                                        <button
                                                            onClick={handleMarkPaidCod}
                                                            disabled={codLoading}
                                                            className="w-full px-4 py-2 bg-green-600 hover:bg-green-700 text-white rounded-lg font-medium transition flex items-center justify-center gap-2"
                                                        >
                                                            {codLoading ? <CircularLoading size={16} color="white" /> : <><IndianRupee size={16} /> Mark Paid (Cash)</>}
                                                        </button>
                                                    )}
                                                    {orderById.paymentStatus === 'paid' && (
                                                        <p className="text-xs text-green-600 flex items-center gap-1"><CheckCircle size={14} /> Payment completed</p>
                                                    )}
                                                </div>
                                            </div>
                                        </div>

                                        {/* Timeline */}
                                        <div className="bg-gray-50 rounded-xl p-5">
                                            <h3 className="text-sm font-semibold text-gray-700 mb-4">Order Timeline</h3>
                                            <div className="relative pl-6 space-y-6 before:absolute before:left-2 before:top-2 before:h-[calc(100%-16px)] before:w-0.5 before:bg-gray-300">
                                                {[
                                                    { label: 'Order Placed', time: orderById.createdAt, completed: !!orderById.createdAt },
                                                    { label: 'Mechanic Assigned', time: orderById.assignedMechanics?.length > 0 ? 'Assigned' : null, completed: orderById.assignedMechanics?.length > 0 },
                                                    { label: 'Mechanic Arrived', time: orderById.arrivedAt, completed: !!orderById.arrivedAt },
                                                    { label: 'Work In Progress', time: orderById.workStartedAt, completed: !!orderById.workStartedAt },
                                                    { label: 'Work Completed', time: orderById.workCompletedAt, completed: !!orderById.workCompletedAt },
                                                    { label: 'Invoice Generated', time: orderById.invoiceDate, completed: orderById.status === 'Invoice Generated' || orderById.status === 'Completed' },
                                                    { label: 'Payment Completed', time: orderById.paymentDate, completed: orderById.paymentStatus === 'paid' },
                                                ].map((item, idx) => (
                                                    <div key={idx} className="relative">
                                                        <div className={`absolute -left-6 w-4 h-4 rounded-full border-2 border-white ${item.completed ? 'bg-green-500' : 'bg-gray-300'}`}></div>
                                                        <p className="font-medium text-gray-800">{item.label}</p>
                                                        <p className="text-xs text-gray-500">
                                                            {item.time instanceof Date ? item.time.toLocaleString() : (item.time || (item.completed ? 'Completed' : 'Pending'))}
                                                        </p>
                                                    </div>
                                                ))}
                                            </div>
                                        </div>
                                    </div>
                                )}

                                {/* Action Buttons */}
                                <div className="mt-8 flex justify-end gap-4 pt-4 border-t border-gray-200">
                                    {(canManage || can('invoices.manage')) && <Link
                                        to={orderById.status === 'Work Completed' ? `${invoicePath}/${orderById._id}` : '#'}
                                        onClick={(e) => {
                                            if (loading || orderById.status !== 'Work Completed') e.preventDefault();
                                        }}
                                        title={orderById.status !== 'Work Completed' ? 'Available once the order reaches Work Completed' : ''}
                                        className={`px-6 py-2 rounded-lg font-medium transition flex items-center gap-2 ${orderById.status === 'Work Completed' && !loading
                                            ? 'bg-amber-500 hover:bg-amber-600 text-white'
                                            : 'bg-gray-200 text-gray-400 cursor-not-allowed'
                                            }`}
                                    >
                                        <FileText size={18} /> Generate Invoice
                                    </Link>}

                                    {/* View Invoice button - active if invoice exists */}
                                    <Link
                                        to={orderById.status === 'Invoice Generated' || orderById.status === 'Completed' ? `/order/invoice/${orderById._id}` : '#'}
                                        onClick={(e) => {
                                            if (!(orderById.status === 'Invoice Generated' || orderById.status === 'Completed')) {
                                                e.preventDefault();
                                            }
                                        }}
                                        className={`px-6 py-2 rounded-lg font-medium transition flex items-center gap-2 border-2 ${orderById.status === 'Invoice Generated' || orderById.status === 'Completed'
                                            ? 'border-purple-500 text-purple-700 bg-purple-50 hover:bg-purple-100'
                                            : 'border-gray-200 text-gray-400 bg-gray-50 cursor-not-allowed opacity-60'
                                            }`}
                                    >
                                        View Invoice
                                    </Link>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* Cancellation reason dialog */}
            <Dialog open={cancelDialogOpen} onClose={closeCancelDialog} maxWidth="xs" fullWidth>
                <DialogTitle>Cancel Order</DialogTitle>
                <DialogContent>
                    <TextField
                        autoFocus
                        margin="dense"
                        label="Reason for cancellation"
                        fullWidth
                        multiline
                        rows={3}
                        value={cancelReason}
                        onChange={(e) => {
                            setCancelReason(e.target.value);
                            if (cancelReasonError) setCancelReasonError('');
                        }}
                        placeholder="Why is this order being cancelled?"
                        error={Boolean(cancelReasonError)}
                        helperText={cancelReasonError || `${cancelReason.trim().length}/${MAX_CANCEL_REASON}`}
                        slotProps={{ htmlInput: { maxLength: MAX_CANCEL_REASON } }}
                        disabled={loading}
                    />
                </DialogContent>
                <DialogActions>
                    <Button onClick={closeCancelDialog} disabled={loading}>
                        Back
                    </Button>
                    <Button
                        onClick={confirmCancel}
                        variant="contained"
                        color="error"
                        disabled={loading}
                    >
                        {loading ? 'Cancelling...' : 'Confirm Cancellation'}
                    </Button>
                </DialogActions>
            </Dialog>
        </>
    );
}