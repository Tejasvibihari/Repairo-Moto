import { useEffect, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { Link, Navigate, useLocation } from "react-router-dom";
import { LoaderCircle, Lock } from "lucide-react";
import axiosClient from "../../service/axiosClient";
import { setEmployeeSignIn } from "../../app/slice/employeeAuth";
import { clearWebSession } from "../../utils/clearWebSession";
import { canOpen } from "../../config/staffMenu";
import EmployeeSidebar from "../ui/EmployeeSidebar";

const REFRESH_AFTER_MS = 60 * 1000;
let lastCheck = 0;

/** Signed in + allowed to open this page. Role changes made by the admin are picked up here. */
const EmployeePrivateRoute = ({ children }) => {
    const dispatch = useDispatch();
    const { pathname } = useLocation();
    const isAuthenticated = useSelector((state) => state.employeeAuth.isAuthenticated);
    const access = useSelector((state) => state.employeeAuth.employee?.access);
    const [failed, setFailed] = useState(false);
    const [attempt, setAttempt] = useState(0);
    const hasAccess = !!access;

    useEffect(() => {
        if (!isAuthenticated) return undefined;
        const refresh = async (force) => {
            if (!force && Date.now() - lastCheck < REFRESH_AFTER_MS) return;
            lastCheck = Date.now();
            try {
                const { data } = await axiosClient.get("/api/employee/auth/me");
                if (data?.employee?.access) dispatch(setEmployeeSignIn(data.employee));
                setFailed(false);
            } catch (err) {
                lastCheck = 0;
                if (err.response?.status === 401) clearWebSession();   // login expired or account removed
                else setFailed(true);
            }
        };
        refresh(!hasAccess);
        const onFocus = () => refresh(false);
        window.addEventListener("focus", onFocus);
        return () => window.removeEventListener("focus", onFocus);
    }, [isAuthenticated, hasAccess, pathname, attempt, dispatch]);

    if (!isAuthenticated) return <Navigate to="/employee/sign-in" replace />;

    if (!hasAccess) {
        return (
            <div className="flex h-screen flex-col items-center justify-center gap-4 bg-gray-100 text-gray-600">
                {failed ? (
                    <>
                        <p>Could not load your account. Please check your internet connection.</p>
                        <button type="button" onClick={() => setAttempt((n) => n + 1)} className="rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-secondary">Try again</button>
                    </>
                ) : <LoaderCircle className="animate-spin text-primary" aria-label="Loading" />}
            </div>
        );
    }

    if (!canOpen(pathname, access.permissions)) {
        return (
            <EmployeeSidebar>
                <div className="mx-auto mt-16 max-w-md rounded-2xl border border-gray-200 bg-white p-8 text-center shadow-sm">
                    <Lock className="mx-auto text-primary" size={28} />
                    <h1 className="mt-4 text-xl font-extrabold text-secondary">You don’t have access to this page</h1>
                    <p className="mt-2 text-sm text-gray-500">Your role ({access.role?.name}) does not include it. Ask the admin if you need it.</p>
                    <Link to="/employee/dashboard" className="mt-5 inline-block rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-secondary">Go to dashboard</Link>
                </div>
            </EmployeeSidebar>
        );
    }

    return children;
};

export default EmployeePrivateRoute;
