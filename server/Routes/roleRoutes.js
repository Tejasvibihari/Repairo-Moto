import express from 'express';
import authAdmin from '../Middleware/authAdmin.js';
import requireAdminRole from '../Middleware/requireAdminRole.js';
import { createRole, deleteRole, getRoles, updateRole } from '../Controllers/roleController.js';

const router = express.Router();
router.use(authAdmin, requireAdminRole);   // only real admins decide who can access what

router.get('/', getRoles);
router.post('/', createRole);
router.put('/:key', updateRole);
router.delete('/:key', deleteRole);

export default router;
