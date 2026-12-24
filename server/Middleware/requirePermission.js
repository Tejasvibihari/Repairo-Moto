import { can } from '../services/roleService.js';

const deny = (res) => res.status(403).json({
    success: false,
    code: 'NO_PERMISSION',
    message: 'Your role does not have access to this. Please ask the admin.',
});

/** Use AFTER authAdmin. Admins pass; staff need at least one of the listed permissions. */
export const requirePermission = (...permissions) => (req, res, next) =>
    (permissions.some((p) => can(req.user, p)) ? next() : deny(res));

/** Use AFTER authGeneric on routes shared with customers / vendors: only staff are checked here. */
export const staffNeeds = (...permissions) => (req, res, next) =>
    (req.user?.model !== 'Employee' || permissions.some((p) => can(req.user, p)) ? next() : deny(res));

/** Use AFTER authGeneric: admins and staff only, not vendors or customers. */
export const staffOnly = (req, res, next) => (['Admin', 'Employee'].includes(req.user?.model) ? next() : deny(res));

/** Use AFTER authGeneric: admins, staff and vendors, but not customers. */
export const notCustomer = (req, res, next) => (req.user?.model === 'User' ? deny(res) : next());
