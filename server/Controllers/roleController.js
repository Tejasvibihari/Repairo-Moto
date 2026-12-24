import Role from '../Models/roleModel.js';
import Employee from '../Models/employeeModel.js';
import { BUILT_IN_KEYS, PERMISSION_GROUPS, RESERVED_KEYS, cleanPermissions, normalizeRoleKey } from '../Utils/permissions.js';
import { clearRoleCache, listRoles } from '../services/roleService.js';

const fail = (res, status, message) => res.status(status).json({ success: false, message });

const readBody = (body, key) => {
    const name = String(body?.name || '').trim();
    const description = String(body?.description || '').trim();
    if (name.length < 2 || name.length > 40) return { error: 'Role name must be 2 to 40 characters.' };
    if (description.length > 200) return { error: 'Description can be up to 200 characters.' };
    return { data: { name, description, permissions: cleanPermissions(body?.permissions, key) } };
};

const nameTaken = async (name, exceptKey) =>
    (await listRoles()).some((r) => r.key !== exceptKey && r.name.toLowerCase() === name.toLowerCase());

// GET /api/admin/roles
export const getRoles = async (req, res) => {
    try {
        const [roles, counts] = await Promise.all([
            listRoles(),
            Employee.aggregate([{ $group: { _id: '$position', n: { $sum: 1 } } }]),
        ]);
        const staff = {};
        for (const c of counts) {
            const key = normalizeRoleKey(c._id) || 'employee';
            staff[key] = (staff[key] || 0) + c.n;
        }
        res.json({
            success: true,
            roles: roles.map((r) => ({ ...r, staffCount: staff[r.key] || 0 })),
            permissionGroups: PERMISSION_GROUPS,
        });
    } catch (err) {
        console.error('[roles] list:', err);
        fail(res, 500, 'Could not load roles.');
    }
};

// POST /api/admin/roles   { name, description?, permissions[] }
export const createRole = async (req, res) => {
    try {
        const key = normalizeRoleKey(req.body?.name);
        const { data, error } = readBody(req.body, key);
        if (error) return fail(res, 400, error);
        if (!key) return fail(res, 400, 'Role name needs at least one letter.');
        if (RESERVED_KEYS.has(key)) return fail(res, 400, `"${data.name}" cannot be used as a role name.`);
        clearRoleCache();
        if (await nameTaken(data.name) || (await listRoles()).some((r) => r.key === key)) {
            return fail(res, 409, 'A role with this name already exists.');
        }
        await Role.create({ key, ...data });
        clearRoleCache();
        res.status(201).json({ success: true, message: 'Role created', role: { key, ...data, builtIn: false, staffCount: 0 } });
    } catch (err) {
        if (err?.code === 11000) return fail(res, 409, 'A role with this name already exists.');
        console.error('[roles] create:', err);
        fail(res, 500, 'Could not create the role.');
    }
};

// PUT /api/admin/roles/:key   (built-in roles can be edited too; the key never changes)
export const updateRole = async (req, res) => {
    try {
        const key = req.params.key;
        clearRoleCache();
        if (!(await listRoles()).some((r) => r.key === key)) return fail(res, 404, 'Role not found.');
        const { data, error } = readBody(req.body, key);
        if (error) return fail(res, 400, error);
        if (await nameTaken(data.name, key)) return fail(res, 409, 'A role with this name already exists.');
        await Role.updateOne({ key }, { $set: data, $setOnInsert: { key } }, { upsert: true });
        clearRoleCache();
        res.json({ success: true, message: 'Role updated', role: { key, ...data, builtIn: BUILT_IN_KEYS.has(key) } });
    } catch (err) {
        console.error('[roles] update:', err);
        fail(res, 500, 'Could not update the role.');
    }
};

// DELETE /api/admin/roles/:key
export const deleteRole = async (req, res) => {
    try {
        const key = req.params.key;
        if (BUILT_IN_KEYS.has(key)) return fail(res, 400, 'Built-in roles cannot be deleted. You can change what they can access.');
        const inUse = await Employee.countDocuments({ position: key });
        if (inUse) return fail(res, 409, `${inUse} staff ${inUse === 1 ? 'member has' : 'members have'} this role. Give them another role first.`);
        const { deletedCount } = await Role.deleteOne({ key });
        clearRoleCache();
        if (!deletedCount) return fail(res, 404, 'Role not found.');
        res.json({ success: true, message: 'Role deleted' });
    } catch (err) {
        console.error('[roles] delete:', err);
        fail(res, 500, 'Could not delete the role.');
    }
};
