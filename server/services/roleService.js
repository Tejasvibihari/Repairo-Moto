import Role from '../Models/roleModel.js';
import { ALL_PERMISSIONS, BUILT_IN_KEYS, BUILT_IN_ROLES, cleanPermissions, normalizeRoleKey } from '../Utils/permissions.js';

const TTL_MS = 10 * 1000;   // other server processes see a role change within this time
let cache = null;
let cachedAt = 0;

export const clearRoleCache = () => { cache = null; };

/** Built-in roles (with the admin's edits) followed by the roles the admin created. */
export async function listRoles() {
    if (cache && Date.now() - cachedAt < TTL_MS) return cache;
    const docs = await Role.find({}).sort({ createdAt: 1 }).lean();
    const byKey = new Map(docs.map((d) => [d.key, d]));
    const shape = (r, builtIn) => ({
        key: r.key, name: r.name, description: r.description || '',
        permissions: cleanPermissions(r.permissions, r.key), builtIn,
    });
    cache = [
        ...BUILT_IN_ROLES.map((r) => shape(byKey.get(r.key) || r, true)),
        ...docs.filter((d) => !BUILT_IN_KEYS.has(d.key)).map((d) => shape(d, false)),
    ];
    cachedAt = Date.now();
    return cache;
}

export const findRole = async (position) => {
    const key = normalizeRoleKey(position) || 'employee';
    return (await listRoles()).find((r) => r.key === key) || null;
};

/** What the clients receive with the employee: role name + permissions. Unknown role → no permissions. */
export async function accessFor(employee) {
    const role = await findRole(employee?.position);
    return {
        role: role ? { key: role.key, name: role.name, builtIn: role.builtIn } : { key: '', name: employee?.position || 'Staff', builtIn: false },
        permissions: role?.permissions || [],
    };
}

/** Works on req.user from any auth middleware. Admins may do everything. */
export const can = (user, permission) =>
    user?.model === 'Admin' || !!user?.access?.permissions?.includes(permission);

/** Role keys that hold a permission, for "notify everyone who…" and "list staff who…" queries. */
export const roleKeysWith = async (permission) =>
    (await listRoles()).filter((r) => r.permissions.includes(permission)).map((r) => r.key);

export { ALL_PERMISSIONS };
