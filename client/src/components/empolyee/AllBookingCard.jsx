import React, { useState, useEffect } from 'react';
import { Phone, Edit, Plus, X, MapPin, CreditCard } from 'lucide-react';
import axiosClient from '../../service/axiosClient';
import { Link } from 'react-router-dom';
import { customerMapUrl } from '../../utils/orderHelpers';
import { errorMessage } from '../../utils/errorMessage';
import PartNameInput from '../inventory/PartNameInput';

const BILLED = ['Invoice Generated', 'Completed'];

export default function AllBookingCard({ booking, onSaveParts }) {
    const [isDialogOpen, setIsDialogOpen] = useState(false);
    const [parts, setParts] = useState([]);
    const [user, setUser] = useState(null);
    const [saving, setSaving] = useState(false);
    const [saveError, setSaveError] = useState('');
    const [partsUsedState, setPartsUsedState] = useState(booking.partsUsed || []);

    useEffect(() => {
        if (!booking.userId) return;   // booked by the office: there is no customer account
        const searchUserByUserId = async () => {
            try {
                const response = await axiosClient.get(`/api/user/get-user-by-id/${booking.userId}`);
                if (response.status === 200) {
                    setUser(response.data.user);
                } else {
                    console.error("Failed to fetch booking:", response.data.message);
                }
            } catch (error) {
                console.error("Error fetching booking:", error.response?.data?.message || error.message);
            }
        }
        searchUserByUserId();
    }, [])
    useEffect(() => {
        setPartsUsedState(booking.partsUsed || []);
    }, [booking]);

    const handleCall = () => {
        window.location.href = `tel:${booking.contactNo.replace(/\s+/g, '')}`;
    };

    const openPartsDialog = () => {
        const initialParts = (booking.partsUsed && booking.partsUsed.length > 0)
            ? booking.partsUsed.map(part => ({
                partName: part.partName || part.name || '',
                partId: part.partId || null,
                quantity: parseInt(part.quantity) || 1
            }))
            : [{ partName: '', partId: null, quantity: 1 }];

        setParts(initialParts);
        setSaveError('');
        setIsDialogOpen(true);
    };

    const updatePartInput = (index, field, value) => {
        const updatedParts = [...parts];
        updatedParts[index][field] = field === 'quantity' ? parseInt(value) || 1 : value;
        setParts(updatedParts);
    };

    const patchPart = (index, change) => setParts((list) => list.map((p, i) => (i === index ? { ...p, ...change } : p)));

    const addPartInput = () => {
        setParts([...parts, { partName: '', partId: null, quantity: 1 }]);
    };

    const removePartInput = (index) => {
        const updatedParts = parts.filter((_, i) => i !== index);
        setParts(updatedParts);
    };

    const saveParts = async () => {
        const partsUsed = parts.map((p) => ({ ...p, partName: p.partName.trim() })).filter((p) => p.partName);
        setSaving(true);
        setSaveError('');
        try {
            // Names and quantities only: prices set by the vendor or the office stay as they are
            const { data } = await axiosClient.put(`/api/admin/order/bookings/${booking._id}/update-parts`, { partsUsed });
            onSaveParts?.(booking._id, data.order?.partsUsed || partsUsed);
            setIsDialogOpen(false);
        } catch (error) {
            setSaveError(errorMessage(error, 'The parts could not be saved.'));
        } finally {
            setSaving(false);
        }
    };

    const getStatusStyle = () => {
        switch (booking.status) {
            case "Pending": return "bg-yellow-100 text-yellow-800";
            case "In Progress": return "bg-amber-100 text-amber-800";
            case "Mechanic Assigned": return "bg-amber-50 text-amber-700";
            case "Invoice Generated": return "bg-amber-50 text-amber-700";
            case "Completed": return "bg-green-100 text-green-800";
            case "Cancelled": return "bg-red-100 text-red-800";
            default: return "bg-gray-100 text-gray-800";
        }
    };

    if (!booking) {
        return <div>Loading booking data...</div>;
    }

    return (
        <>
            <div className="w-full bg-white/70 backdrop-blur-md rounded-2xl shadow-xl overflow-hidden border border-gray-300 relative transition-all duration-300 hover:shadow-2xl">
                <div className="absolute top-3 right-3">
                    <div className={`px-4 py-1.5 rounded-full text-xs font-semibold ${getStatusStyle()} shadow`}>
                        {booking.status}
                    </div>
                </div>

                <div className="flex flex-col md:flex-row">
                    <div className="w-full md:w-1/4 p-6 flex justify-center items-start bg-gradient-to-br from-amber-50 to-amber-100">
                        <img
                            src={user?.profileImage ? `${import.meta.env.VITE_API_URL}${user?.profileImage}` : '/profileplaceholder.png'}
                            alt={`${booking.name}'s bike`}
                            className="rounded-xl w-36 h-36 object-cover border-4 border-white shadow-lg"
                        />
                    </div>

                    <div className="w-full md:w-3/4 p-6 space-y-6">
                        <div className="flex flex-col md:flex-row md:justify-between md:items-start">
                            <div className="space-y-1">
                                <p className="text-sm text-gray-500">Order ID: <span className="font-semibold">{booking.orderId}</span></p>
                                <h2 className="text-2xl font-extrabold text-gray-800">{booking.name}</h2>
                                <p className="text-gray-600 text-sm">{booking.city}</p>
                                <div className="flex items-center gap-3 mt-2">
                                    <p className="text-gray-600 text-sm">📞 {booking.contactNo}</p>
                                    <button
                                        onClick={handleCall}
                                        className="bg-emerald-500 hover:bg-emerald-600 text-white p-2 rounded-full shadow-md transition-all"
                                        aria-label="Call customer"
                                    >
                                        <Phone size={16} />
                                    </button>
                                </div>
                                <div className="mt-3">
                                    <button
                                        onClick={() => window.open(customerMapUrl(booking), '_blank', 'noopener')}
                                        className="text-amber-600 hover:underline flex items-center gap-1 text-sm"
                                        aria-label="View customer location"
                                    >
                                        <MapPin size={16} />
                                        View Location
                                    </button>
                                </div>
                            </div>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                            <InfoCard title="Bike Brand" value={booking.selectedBrand} />
                            <InfoCard
                                title="Bike Model"
                                value={booking.selectedModel === "Other" ? booking.modelName : booking.selectedModel}
                            />
                            <InfoCard title="Engine CC" value={`${booking.cc} CC`} />
                            <InfoCard title="BS" value={booking.bs || 'N/A'} />
                            <InfoCard title="Issue" value={booking?.issues ? booking?.issues : "N/A"} wide />
                        </div>

                        <div>
                            <div className="flex justify-between items-center mb-2">
                                <h3 className="text-sm font-semibold text-gray-700">Parts Used:</h3>
                                <button
                                    onClick={openPartsDialog}
                                    disabled={[...BILLED, 'Cancelled'].includes(booking.status)}
                                    className="bg-amber-500 text-white p-2 rounded-md hover:bg-amber-600 disabled:cursor-not-allowed disabled:opacity-40 transition-all flex items-center gap-1 text-xs"
                                    aria-label="Edit parts"
                                >
                                    <Edit size={14} />
                                    Edit Parts
                                </button>
                            </div>
                            <div className="flex flex-wrap gap-2">
                                {partsUsedState && partsUsedState.length > 0 ? partsUsedState.map((part, i) => (
                                    <span key={i} className="bg-amber-100 text-amber-800 px-3 py-1 rounded-full text-xs font-medium shadow-sm">
                                        {part.partName || part.name} x{part.quantity}
                                    </span>
                                )) : (
                                    <span className="text-gray-400 text-xs">No parts added</span>
                                )}
                            </div>
                        </div>

                        <div className="flex justify-end">
                            <Link
                                to={BILLED.includes(booking.status) ? `/order/invoice/${booking._id}` : "#"}
                                className={`flex items-center gap-2 justify-center w-1/2 px-5 py-2 rounded-lg text-sm font-semibold text-white transition-all 
                        ${BILLED.includes(booking.status) ? "bg-gradient-to-r from-green-500 to-green-700 hover:from-green-600" : "bg-gray-400 cursor-not-allowed"}
                    `}
                            >
                                <CreditCard size={16} />
                                Get Invoice
                            </Link>
                        </div>
                    </div>
                </div>
            </div>


            {/* Dialog */}
            {isDialogOpen && (
                <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
                    <div className="bg-white rounded-lg p-6 w-full max-w-md">
                        <div className="flex justify-between items-center mb-4">
                            <h3 className="text-lg font-medium">Edit Parts Used</h3>
                            <button
                                onClick={() => setIsDialogOpen(false)}
                                className="text-gray-500 hover:text-gray-700"
                            >
                                <X size={20} />
                            </button>
                        </div>

                        <div className="space-y-3 mb-4">
                            {parts.map((part, index) => (
                                <div key={`part-${index}`} className="flex items-center gap-2">
                                    <PartNameInput
                                        value={part.partName}
                                        partId={part.partId}
                                        bike={{ brand: booking.selectedBrand, model: /^other$/i.test(booking.selectedModel || '') ? booking.modelName : booking.selectedModel }}
                                        onChange={(partName) => patchPart(index, { partName, partId: null })}
                                        onPick={(p) => patchPart(index, { partName: p.name, partId: p._id })}
                                        className="w-full border border-gray-300 rounded px-3 py-2 focus:outline-none focus:ring-2 focus:ring-amber-500"
                                    />
                                    <input
                                        type="number"
                                        min="1"
                                        value={part.quantity}
                                        onChange={(e) => updatePartInput(index, 'quantity', e.target.value)}
                                        className="w-20 border border-gray-300 rounded px-3 py-2 focus:outline-none focus:ring-2 focus:ring-amber-500"
                                    />
                                    <button
                                        onClick={() => removePartInput(index)}
                                        className="p-2 text-red-500 hover:bg-red-100 rounded"
                                        aria-label="Remove part"
                                    >
                                        <X size={16} />
                                    </button>
                                </div>
                            ))}
                        </div>

                        <button
                            onClick={addPartInput}
                            className="flex items-center text-amber-500 hover:text-amber-700 mb-4"
                        >
                            <Plus size={16} className="mr-1" />
                            Add Another Part
                        </button>

                        {saveError && <p role="alert" className="mb-3 text-sm text-red-600">{saveError}</p>}
                        <div className="flex justify-end gap-2">
                            <button
                                onClick={() => setIsDialogOpen(false)}
                                className="px-4 py-2 border border-gray-300 rounded text-gray-700 hover:bg-gray-100"
                            >
                                Cancel
                            </button>
                            <button
                                onClick={saveParts}
                                disabled={saving}
                                className="px-4 py-2 bg-primary text-white rounded hover:bg-secondary cursor-pointer"
                            >
                                {saving ? 'Saving…' : 'Save Changes'}
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </>
    );
}

const InfoCard = ({ title, value, wide = false }) => (
    <div className={`bg-gradient-to-br from-gray-100 to-gray-200 p-3 rounded-lg shadow-inner ${wide ? 'md:col-span-2' : ''}`}>
        <span className="text-xs text-gray-500">{title}</span>
        <p className="font-medium text-sm mt-1">{value}</p>
    </div>
);