import React, { useState, useEffect } from 'react'
import TextField from '@mui/material/TextField';
import { Plus } from 'lucide-react';
import InputLabel from '@mui/material/InputLabel';
import MenuItem from '@mui/material/MenuItem';
import FormControl from '@mui/material/FormControl';
import Select from '@mui/material/Select';
import axiosClient from '../service/axiosClient';
import AlertSnackBar from './ui/AlertSnackBar'; // Import the Snackbar component
import CircularLoading from './ui/CircularLoading';
import { setBrands } from '../app/slice/brandSlice';
import { useDispatch, useSelector } from 'react-redux';
import { errorMessage } from '../utils/errorMessage';
import Heading from './ui/Heading';


export default function AddBikeModel() {
    const dispatch = useDispatch();
    const [loading, setLoading] = useState(false);
    const [model, setModel] = useState('');
    const brand = useSelector((state) => state.brand.brands);   // the same list as the page, so a new brand is here at once
    const [selectedBrand, setSelectedBrand] = useState(''); // State to store the selected brand
    const [snackBarOpen, setSnackBarOpen] = useState(false); // State to control Snackbar visibility
    const [snackBarMessage, setSnackBarMessage] = useState(''); // State to store Snackbar message
    const [snackBarSeverity, setSnackBarSeverity] = useState('success'); // State to store Snackbar severity

    useEffect(() => {
        const fetchBrands = async () => {
            try {
                const response = await axiosClient.get("/api/admin/brands/getbrands");
                dispatch(setBrands(response.data));
            } catch (error) {
                console.error("Error fetching brands:", error);
            }
        };
        fetchBrands();
    }, [dispatch])
    const addModel = async (e) => {
        e.preventDefault();
        try {
            setLoading(true);
            const response = await axiosClient.post("api/admin/brands/addmodel", { brandId: selectedBrand, modelName: model });
            dispatch(setBrands(response.data.brands)); // Update the brands in the Redux store
            setSnackBarMessage(response.data.message); // Set the message to display in the Snackbar
            setSnackBarSeverity('success'); // Set severity to success
            setSnackBarOpen(true); // Open the Snackbar
            setModel(''); // Clear the model input after submission
            setLoading(false);
        } catch (error) {
            setSnackBarMessage(errorMessage(error, 'The model could not be added.'));
            setSnackBarSeverity('error'); // Set severity to success
            setSnackBarOpen(true);
            setLoading(false); // Stop loading state
        }
    };
    const handleCloseSnackBar = (event, reason) => {
        if (reason === 'clickaway') {
            return;
        }

        setSnackBarOpen(false);
    };
    return (
        <>
            <AlertSnackBar
                open={snackBarOpen}
                message={snackBarMessage}
                severity={snackBarSeverity}
                onClose={handleCloseSnackBar} // Close function for the Snackbar
            />
            <div className='shadow-sm border border-gray-300 rounded p-4'>
                <Heading heading={"Add Bike Model"} />
                <form onSubmit={addModel} className='flex flex-col gap-4 items-end justify-center mt-6 p-4 border border-gray-300 rounded'>
                    <FormControl fullWidth>
                        <InputLabel id="demo-simple-select-label">Select Brand</InputLabel>
                        <Select
                            labelId="demo-simple-select-label"
                            id="demo-simple-select"
                            label="Select Brand"
                            sx={{ marginBottom: 2 }} // Adds margin below the Select component
                            value={selectedBrand} // Bind the state to the Select component
                            onChange={(e) => setSelectedBrand(e.target.value)} // Update state on change
                        >
                            {brand && brand.map((b) => (
                                <MenuItem key={b._id} value={b._id}>
                                    {b.brandName}
                                </MenuItem>
                            ))}
                        </Select>
                        <TextField
                            onChange={(e) => setModel(e.target.value)}
                            value={model}
                            fullWidth id="outlined-basic" label="Bike Model" variant="outlined" />
                    </FormControl>
                    <button type="submit" className="flex flex-row items-center justify-center space-x-2 font-inter text-bold border py-2 rounded-sm border-primary cursor-pointer hover:bg-primary text-primary hover:text-white px-6 w-full">
                        {loading ? <div className='flex items-center justify-center'> <CircularLoading size={20} /></div> : <div className='flex flex-row space-x-2'><span><Plus /></span><span>Add Model</span></div>}
                    </button>
                </form>

            </div>
        </>
    )
}
