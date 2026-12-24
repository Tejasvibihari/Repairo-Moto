import React, { useState } from 'react';
import Heading from './ui/Heading';
import CircularLoading from './ui/CircularLoading';
import { UserRoundPlus } from 'lucide-react';
import axiosClient from '../service/axiosClient';
import AlertSnackBar from './ui/AlertSnackBar';
import RoleOptions from './RoleOptions';
import NewPasswordDialog from './NewPasswordDialog';
import { errorMessage } from '../utils/errorMessage';

// Only these roles ride a bike for the job, so only they must give a driving licence
const NEEDS_LICENCE = ['mechanic', 'delivery'];
import { useDispatch } from 'react-redux';
import { addEmployee } from '../app/slice/employeeSlice';

export default function AddEmployeeForm() {
    const [loading, setLoading] = useState(false);
    const [newAccount, setNewAccount] = useState(null);
    const [snackBarOpen, setSnackBarOpen] = useState(false); // State to control Snackbar visibility
    const [snackBarMessage, setSnackBarMessage] = useState(''); // State to store Snackbar message
    const [snackBarSeverity, setSnackBarSeverity] = useState('success'); // State to store Snackbar severity
    const dispatch = useDispatch();
    const [formData, setFormData] = useState({
        firstName: '',
        lastName: '',
        phone: '',
        email: '',
        position: '',
        address: '',
        city: '',
        state: '',
        pinCode: '',
        aadhar: '',
        dl: '',
        profileImage: null,
        aadharFront: null,
        aadharBack: null,
        dlImage: null
    });

    const handleChange = (e) => {
        const { name, value } = e.target;
        setFormData((prev) => ({
            ...prev,
            [name]: value,
        }));
    };

    const handleFileChange = (e) => {
        const { name, files } = e.target;
        setFormData((prev) => ({
            ...prev,
            [name]: files[0],
        }));
    };


    const handleSubmit = async (e) => {
        e.preventDefault();
        const form = e.currentTarget;
        setLoading(true);
        const data = new FormData();
        Object.keys(formData).forEach((key) => {
            if (formData[key]) {
                data.append(key, formData[key]);
            }
        });


        try {
            const res = await axiosClient.post('/api/admin/employee/addemployee', data,
                {
                    headers: {
                        'Content-Type': 'multipart/form-data', // Ensure correct content type
                    },
                }
            );
            dispatch(addEmployee(res.data.employee));
            setNewAccount({ name: `${formData.firstName} ${formData.lastName}`, email: formData.email, password: res.data.generatedPassword });
            form.reset();   // the picture fields
            setFormData({
                firstName: '',
                lastName: '',
                phone: '',
                email: '',
                position: '',
                address: '',
                city: '',
                state: '',
                pinCode: '',
                aadhar: '',
                dl: '',
                profileImage: null,
                aadharFront: null,
                aadharBack: null,
                dlImage: null
            });
        } catch (err) {
            setSnackBarMessage(errorMessage(err, 'The employee could not be added.'));
            setSnackBarSeverity('error'); // Set severity to error
            setSnackBarOpen(true); // Open the Snackbar
            setLoading(false);

        }

        setLoading(false);
    };

    const handleCloseSnackBar = (event, reason) => {
        if (reason === 'clickaway') {
            return;
        }

        setSnackBarOpen(false);
    }

    const licenceRequired = NEEDS_LICENCE.includes(formData.position);

    return (
        <div>
            <NewPasswordDialog account={newAccount} onClose={() => setNewAccount(null)} />
            <AlertSnackBar
                open={snackBarOpen}
                message={snackBarMessage}
                severity={snackBarSeverity}
                onClose={handleCloseSnackBar} // Close function for the Snackbar
            />
            <Heading heading="Add Employee" />
            <form className='shadow-sm border border-gray-300 rounded p-4' onSubmit={handleSubmit}>
                <div className='grid grid-cols-1 md:grid-cols-4 gap-4 mt-6'>
                    <InputField label="First Name" name="firstName" value={formData.firstName} onChange={handleChange} />
                    <InputField label="Last Name" name="lastName" value={formData.lastName} onChange={handleChange} />
                    <InputField label="Phone Number" type='number' name="phone" value={formData.phone} onChange={handleChange} />
                    <InputField label="Email" name="email" value={formData.email} type="email" onChange={handleChange} />
                </div>
                <div className='grid grid-cols-1 md:grid-cols-3 gap-4 mt-6'>
                    <InputField label="Aadhar" name="aadhar" value={formData.aadhar} type="number" onChange={handleChange} />
                    <InputField label={licenceRequired ? 'Driving Licence' : 'Driving Licence (optional)'} name="dl" value={formData.dl} type="text" onChange={handleChange} required={licenceRequired} />
                    <div>
                        <label className='text-gray-700 font-semibold mb-2 block text-sm'>Role</label>
                        <select name="position" value={formData.position} onChange={handleChange} required className='border-2 border-gray-300 rounded-md p-2 w-full'>
                            <RoleOptions />
                        </select>
                    </div>
                </div >
                <div className='grid grid-cols-1 md:grid-cols-4 gap-4 mt-4'>
                    <InputField label="Address" name="address" value={formData.address} onChange={handleChange} />
                    <InputField label="City" name="city" value={formData.city} onChange={handleChange} />
                    <InputField label="State" name="state" value={formData.state} onChange={handleChange} />
                    <InputField label="Pincode" name="pinCode" value={formData.pinCode} onChange={handleChange} type="number" />
                </div>
                <div className='grid grid-cols-1 md:grid-cols-4 gap-4 mt-4'>
                    <div>
                        <label className='text-gray-700 font-semibold mb-2 block text-sm'>Profile Image</label>
                        <input
                            type='file'
                            accept='image/*'
                            name='profileImage'
                            onChange={handleFileChange}
                            required
                            className='border-2 border-gray-300 rounded-md p-2 w-full' />
                    </div>
                    <div>
                        <label className='text-gray-700 font-semibold mb-2 block text-sm'>Aadhar Front Image</label>
                        <input
                            type='file'
                            accept='image/*'
                            name='aadharFront'
                            onChange={handleFileChange}
                            required
                            className='border-2 border-gray-300 rounded-md p-2 w-full' />
                    </div>
                    <div>
                        <label className='text-gray-700 font-semibold mb-2 block text-sm'>Aadhar Back Image</label>
                        <input
                            type='file'
                            accept='image/*'
                            name='aadharBack'
                            onChange={handleFileChange}
                            required
                            className='border-2 border-gray-300 rounded-md p-2 w-full' />
                    </div>
                    <div>
                        <label className='text-gray-700 font-semibold mb-2 block text-sm'>{licenceRequired ? 'Driving License Image' : 'Driving License Image (optional)'}</label>
                        <input
                            type='file'
                            accept='image/*'
                            name='dlImage'
                            onChange={handleFileChange}
                            required={licenceRequired}
                            className='border-2 border-gray-300 rounded-md p-2 w-full' />
                    </div>
                </div>
                <button
                    type="submit"
                    className="bg-primary mt-4 font-semibold hover:bg-transparent hover:text-primary border-primary border text-white px-4 py-2 rounded cursor-pointer"
                >
                    {loading ? (
                        <div className='flex items-center justify-center'>
                            <CircularLoading size={20} />
                        </div>
                    ) : (
                        <span className='flex flex-row items-center justify-center'><UserRoundPlus className='mr-2' /> Add Employee</span>
                    )}
                </button>
            </form >
        </div >
    );
}

function InputField({ label, name, value, onChange, type = "text", required = true }) {
    return (
        <div>
            <label className='text-gray-700 font-semibold mb-2 block text-sm'>{label}</label>
            <input
                type={type}
                name={name}
                value={value}
                onChange={onChange}
                required={required}
                className='border-2 border-gray-300 rounded-md p-2 w-full'
                placeholder={label}
            />
        </div>
    );
}
