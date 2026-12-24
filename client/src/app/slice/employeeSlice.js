import { createSlice } from '@reduxjs/toolkit';

const initialState = {
    employee: [],
    loading: false,
    error: null,
};

export const employeeSlice = createSlice({
    name: "employee",
    initialState,
    reducers: {
        setEmployee: (state, action) => {
            state.employee = action.payload;
        },
        addEmployee: (state, action) => {
            state.employee.push(action.payload);
        },
        updateEmployee: (state, action) => {
            state.employee = state.employee.map((e) => (e._id === action.payload._id ? action.payload : e));
        },
        setLoading: (state, action) => {
            state.loading = action.payload;
        },
        setError: (state, action) => {
            state.error = action.payload;
        },
        setEmployeeSignOut: (state) => {

            state.employee = []; // Clear employee data on sign out
            state.error = null; // Reset error when loading state changes
            localStorage.removeItem("employee"); // Clear employee data from localStorage

        }
    },
});

export const { setEmployee, setLoading, addEmployee, updateEmployee, setError, setEmployeeSignOut } = employeeSlice.actions;
export default employeeSlice.reducer; // Corrected export