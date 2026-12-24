import { useSelector } from 'react-redux';

const NONE = [];

/** What the signed-in person may do. Admins may do everything; staff follow their role. */
export default function useAccess() {
    const isEmployee = useSelector((s) => s.employeeAuth?.isAuthenticated);
    const employee = useSelector((s) => s.employeeAuth?.employee);
    const permissions = (isEmployee && employee?.access?.permissions) || NONE;
    return {
        permissions,
        roleName: employee?.access?.role?.name || employee?.position || 'Staff',
        can: (permission) => !isEmployee || permissions.includes(permission),
    };
}
