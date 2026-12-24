import { useEffect } from "react";
import { useSelector } from "react-redux";
import { Navigate, useLocation } from "react-router-dom";
import axiosClient from "../../service/axiosClient";
import { clearWebSession } from "../../utils/clearWebSession";

const CHECK_AFTER_MS = 60 * 1000;
let lastCheck = 0;

/** Signed-in area of the admin or a vendor. An expired sign-in sends them to the sign-in page. */
export default function RoleRoute({ signedIn, checkUrl, signInPath, children }) {
    const isAuthenticated = useSelector(signedIn);
    const { pathname } = useLocation();

    useEffect(() => {
        if (!isAuthenticated) return undefined;
        const check = async () => {
            if (Date.now() - lastCheck < CHECK_AFTER_MS) return;
            lastCheck = Date.now();
            try {
                await axiosClient.get(checkUrl);
            } catch (error) {
                lastCheck = 0;
                if (error.response?.status === 401) clearWebSession();
            }
        };
        check();
        window.addEventListener("focus", check);
        return () => window.removeEventListener("focus", check);
    }, [isAuthenticated, checkUrl, pathname]);

    return isAuthenticated ? children : <Navigate to={signInPath} replace />;
}
