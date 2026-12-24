import RoleRoute from "./RoleRoute";

const signedIn = (state) => state.vendorAuth.isAuthenticated;

export default function VendorPrivateRoute({ children }) {
    return <RoleRoute signedIn={signedIn} checkUrl="/api/vendor/auth/me" signInPath="/vendor/sign-in">{children}</RoleRoute>;
}
