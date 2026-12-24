import RoleRoute from "./RoleRoute";

const signedIn = (state) => state.admin.isAuthenticated;

export default function PrivateRoute({ children }) {
    return <RoleRoute signedIn={signedIn} checkUrl="/api/admin/me" signInPath="/admin-sign-in">{children}</RoleRoute>;
}
