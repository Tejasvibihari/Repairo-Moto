import express from 'express';
import { authenticateEmployee } from '../Middleware/employeeAuth.js';
import { requirePermission } from '../Middleware/requirePermission.js';
import { getMyJobs, updateMyJob } from '../Controllers/jobController.js';

const router = express.Router();
router.use(authenticateEmployee, requirePermission('jobs.work'));

router.get('/', getMyJobs);
router.patch('/:jobId', updateMyJob);

export default router;
