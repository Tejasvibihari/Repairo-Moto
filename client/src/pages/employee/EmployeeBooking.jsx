import React, { useState, useEffect } from 'react'
import AllBookingCard from '../../components/empolyee/AllBookingCard'
import axiosClient from '../../service/axiosClient';
import { useSelector } from 'react-redux';
import CircularLoading from '../../components/ui/CircularLoading';
import Heading from '../../components/ui/Heading';
import DeliveryOrderCard from '../../components/empolyee/DeliveryOrderCard';
import BookingFilters from '../../components/ui/BookingFilters';
import { errorMessage } from '../../utils/errorMessage';

const PAGE = 100;
const loadAll = async (employeeId) => {
    const orders = [];
    for (let page = 1, pages = 1; page <= pages; page += 1) {
        const { data } = await axiosClient.get(`/api/admin/order/getorder/${employeeId}?page=${page}&limit=${PAGE}`);
        orders.push(...data.data);
        pages = data.pagination?.totalPages || 1;
    }
    return orders;
};

export default function EmployeeBooking() {
    const employee = useSelector((state) => state.employeeAuth.employee)
    const [loading, setLoading] = useState(true)
    const [bookings, setBookings] = useState([])
    const [filteredBookings, setFilteredBookings] = useState([])
    const [vendors, setVendors] = useState([])
    const [error, setError] = useState('')

    // The card has already saved the parts; show the saved list everywhere
    const handleSaveParts = (bookingId, partsUsed) => {
        const update = (list) => list.map((b) => (b._id === bookingId ? { ...b, partsUsed } : b));
        setBookings(update);
        setFilteredBookings(update);
    };

    useEffect(() => {
        const getAllBookingByEmpId = async () => {
            try {
                setLoading(true);
                setError('');
                const [vendorResponse, orders] = await Promise.all([
                    axiosClient.get('/api/vendor/getallvendor').catch(() => null),
                    loadAll(employee._id),
                ]);
                setBookings(orders);
                setFilteredBookings(orders);
                setVendors(vendorResponse?.data.vendors || []);
            } catch (error) {
                setError(errorMessage(error, 'Your orders could not be loaded.'));
            } finally {
                setLoading(false); // Set loading state to false
            }
        };
        getAllBookingByEmpId()
    }, [employee]); // Dependency array ensures this runs when the employee changes

    const handleFilterChange = (filters) => {
        let results = [...bookings];

        // Filter by search term (name or order number)
        if (filters.searchTerm) {
            const searchLower = filters.searchTerm.toLowerCase();
            results = results.filter(booking =>
                (booking.name && booking.name.toLowerCase().includes(searchLower)) ||
                (booking.orderId && booking.orderId.toLowerCase().includes(searchLower))
            );
        }

        // Filter by status
        if (filters.status) {
            results = results.filter(booking => booking.status === filters.status);
        }

        // Filter by date range
        if (filters.startDate) {
            const startDate = new Date(filters.startDate);
            startDate.setHours(0, 0, 0, 0);
            results = results.filter(booking => {
                const bookingDate = new Date(booking.createdAt);
                return bookingDate >= startDate;
            });
        }

        if (filters.endDate) {
            const endDate = new Date(filters.endDate);
            endDate.setHours(23, 59, 59, 999);
            results = results.filter(booking => {
                const bookingDate = new Date(booking.createdAt);
                return bookingDate <= endDate;
            });
        }

        setFilteredBookings(results);
    };

    // Group bookings by date
    const groupBookingsByDate = (bookings) => {
        const today = new Date();
        today.setHours(0, 0, 0, 0);

        // Create groups
        const todayBookings = [];
        const previousBookings = [];

        // Group bookings by date
        bookings.forEach(booking => {
            const bookingDate = new Date(booking.createdAt);
            bookingDate.setHours(0, 0, 0, 0);

            if (bookingDate.getTime() === today.getTime()) {
                todayBookings.push(booking);
            } else {
                previousBookings.push(booking);
            }
        });

        // Sort previous bookings by date (newest first)
        previousBookings.sort((a, b) => {
            const dateA = new Date(a.createdAt);
            const dateB = new Date(b.createdAt);
            return dateB - dateA;
        });

        return { todayBookings, previousBookings };
    };

    // Group bookings by specific date for previous bookings
    const groupPreviousByDate = (bookings) => {
        const groupedBookings = {};

        bookings.forEach(booking => {
            const date = new Date(booking.createdAt);
            const dateStr = date.toLocaleDateString('en-US', {
                year: 'numeric',
                month: 'long',
                day: 'numeric'
            });

            if (!groupedBookings[dateStr]) {
                groupedBookings[dateStr] = [];
            }

            groupedBookings[dateStr].push(booking);
        });

        // Sort dates in descending order (most recent first)
        const sortedDates = Object.keys(groupedBookings).sort((a, b) => {
            const dateA = new Date(a);
            const dateB = new Date(b);
            return dateB - dateA;
        });

        return { groupedBookings, sortedDates };
    };

    // Render booking card based on employee position
    const renderBookingCard = (booking) => {
        const assignedVendor = vendors.find(v => v._id === booking.vendorId);

        if (employee.position === 'mechanic') {
            return (
                <AllBookingCard
                    booking={booking}
                    onSaveParts={handleSaveParts}
                />
            );
        } else if (employee.position === 'delivery') {
            return (
                <DeliveryOrderCard
                    order={booking}
                    vendor={assignedVendor}
                />
            );
        }

        return null;
    };

    if (loading) {
        return <div className='flex items-center h-screen w-full justify-center'><CircularLoading size={50} /> </div>
    }

    // Group the filtered bookings
    const { todayBookings, previousBookings } = groupBookingsByDate(filteredBookings);
    const { groupedBookings, sortedDates } = groupPreviousByDate(previousBookings);

    return (
        <div className="container mx-auto px-4 py-8">
            <div className='mb-4'>
                <Heading heading="Recent Orders" />
            </div>

            {/* Filter section */}
            <BookingFilters onFilterChange={handleFilterChange} />

            {error && <p role="alert" className="py-6 text-center text-red-600">{error}</p>}

            {/* No bookings state */}
            {!error && filteredBookings.length === 0 && (
                <div className="text-center py-12">
                    <p className="text-gray-500">No bookings found</p>
                </div>
            )}

            {/* Today's bookings section */}
            {todayBookings.length > 0 && (
                <div className="mt-8">
                    <div className="flex items-center mb-4">
                        <h2 className="text-xl font-bold text-amber-600">Today's Orders</h2>
                        <div className="ml-3 px-3 py-1 bg-amber-100 text-amber-800 rounded-full text-sm">
                            {todayBookings.length}
                        </div>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-2 gap-6">
                        {todayBookings.map((booking) => (
                            <div key={booking._id} className="w-full">
                                {renderBookingCard(booking)}
                            </div>
                        ))}
                    </div>
                </div>
            )}

            {/* Previous bookings section */}
            {previousBookings.length > 0 && (
                <div className="mt-8">
                    <div className="flex items-center mb-4">
                        <h2 className="text-xl font-bold text-gray-600">Previous Orders</h2>
                        <div className="ml-3 px-3 py-1 bg-gray-100 text-gray-800 rounded-full text-sm">
                            {previousBookings.length}
                        </div>
                    </div>

                    {sortedDates.map(dateStr => (
                        <div key={dateStr} className="mb-6">
                            <h3 className="text-lg font-semibold text-gray-500 mb-3">{dateStr}</h3>
                            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-2 gap-6">
                                {groupedBookings[dateStr].map((booking) => (
                                    <div key={booking._id} className="w-full">
                                        {renderBookingCard(booking)}
                                    </div>
                                ))}
                            </div>
                        </div>
                    ))}
                </div>
            )}
        </div>
    )
}