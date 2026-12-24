// Controllers/jobController.js
//
// "My Jobs": a task on an order given to any staff member whose role has `jobs.work` (washer, detailer,
// polisher…). Separate from mechanicIds / deliveryId, whose travel + OTP flow it does not touch.
// Every write is one atomic update, so it can never overwrite a mechanic working on the same order.
import mongoose from 'mongoose';
import Order from '../Models/orderModel.js';
import Employee from '../Models/employeeModel.js';
import { accessFor, findRole, roleKeysWith } from '../services/roleService.js';
import { actorFromReq, createNotification, getAdminRecipients, getEmployeeRecipient, getManagerRecipients } from '../services/notificationService.js';

const CLOSED = ['Completed', 'Cancelled'];
const fail = (res, status, message) => res.status(status).json({ success: false, message });
const oops = (res, err, tag) => { console.error(`[jobs] ${tag}:`, err); return fail(res, 500, 'Something went wrong. Please try again.'); };
const validId = (id) => mongoose.Types.ObjectId.isValid(id);
const nameOf = (e) => [e.firstName, e.lastName].filter(Boolean).join(' ').trim() || e.email;

const notify = (order, recipients, title, body, actor) => (recipients.length
    ? createNotification({
        type: 'order_update', title, body, recipients, orderId: order._id,
        data: { orderId: String(order._id), screenOrderId: order.orderId, job: true },
        triggeredBy: { userId: actor.userId, userModel: actor.userModel },
    }).catch((e) => console.error('[jobs] notify failed:', e.message))
    : null);

// ── Admin / managers ─────────────────────────────────────────────────────────

// GET /api/admin/order/job-staff → who can be given a job
export const getJobStaff = async (req, res) => {
    try {
        const keys = await roleKeysWith('jobs.work');
        const staff = await Employee.find({ position: { $in: keys } }).select('firstName lastName email phone position').sort({ firstName: 1 }).lean();
        const rows = await Promise.all(staff.map(async (e) => ({
            _id: e._id, name: nameOf(e), phone: e.phone || '', role: (await accessFor(e)).role.name,
        })));
        res.json({ success: true, staff: rows });
    } catch (err) { oops(res, err, 'staff'); }
};

// POST /api/admin/order/:id/jobs   { employeeId, task }
export const addJob = async (req, res) => {
    try {
        const { employeeId } = req.body || {};
        const task = String(req.body?.task || '').trim();
        if (!validId(req.params.id) || !validId(employeeId)) return fail(res, 400, 'Choose a staff member.');
        if (task.length < 2 || task.length > 200) return fail(res, 400, 'Describe the job in 2 to 200 characters.');

        const employee = await Employee.findById(employeeId).select('firstName lastName email position').lean();
        if (!employee) return fail(res, 404, 'Staff member not found.');
        const role = await findRole(employee.position);
        if (!role?.permissions.includes('jobs.work')) return fail(res, 400, 'This staff member’s role cannot be given jobs.');

        const order = await Order.findOneAndUpdate(
            { _id: req.params.id, status: { $nin: CLOSED } },
            { $push: { jobs: { employeeId: employee._id, name: nameOf(employee), role: role.name, task } } },
            { new: true }
        );
        if (!order) return fail(res, 400, 'This order is closed or does not exist.');

        await notify(order, getEmployeeRecipient(employee._id), '🧰 New Job Assigned',
            `${task} · #${order.orderId} · ${order.selectedBrand} ${order.selectedModel}`, actorFromReq(req));
        res.status(201).json({ success: true, message: 'Job assigned', jobs: order.jobs });
    } catch (err) { oops(res, err, 'add'); }
};

// DELETE /api/admin/order/:id/jobs/:jobId
export const removeJob = async (req, res) => {
    try {
        const { id, jobId } = req.params;
        if (!validId(id) || !validId(jobId)) return fail(res, 400, 'Invalid job.');
        const before = await Order.findOneAndUpdate(
            { _id: id, jobs: { $elemMatch: { _id: jobId, status: { $ne: 'done' } } } },
            { $pull: { jobs: { _id: jobId } } }
        );
        if (!before) return fail(res, 400, 'This job is already done or does not exist.');
        const job = before.jobs.id(jobId);
        await notify(before, getEmployeeRecipient(job.employeeId), '📋 Job Removed',
            `You no longer need to do "${job.task}" on order #${before.orderId}.`, actorFromReq(req));
        res.json({ success: true, message: 'Job removed', jobs: before.jobs.filter((j) => String(j._id) !== String(jobId)) });
    } catch (err) { oops(res, err, 'remove'); }
};

// ── The staff member ─────────────────────────────────────────────────────────

// GET /api/employee/jobs?view=open|done
export const getMyJobs = async (req, res) => {
    try {
        const me = req.employee._id;
        const done = req.query.view === 'done';
        const orders = await Order.find({
            jobs: { $elemMatch: { employeeId: me, status: done ? 'done' : { $ne: 'done' } } },
            ...(done ? {} : { status: { $nin: CLOSED } }),
        })
            .select('orderId name contactNo address city userLocation selectedBrand selectedModel modelName preferredDate preferredTime status jobs')
            .sort(done ? { updatedAt: -1 } : { preferredDate: 1 })
            .limit(100)
            .lean();

        const jobs = orders.flatMap(({ jobs: list, ...order }) => list
            .filter((j) => String(j.employeeId) === String(me) && (j.status === 'done') === done)
            // finished work no longer needs the customer's phone and address
            .map((j) => ({ ...j, order: done ? { ...order, contactNo: undefined, address: undefined, userLocation: undefined } : order })));
        res.json({ success: true, jobs });
    } catch (err) { oops(res, err, 'mine'); }
};

// PATCH /api/employee/jobs/:jobId   { action: 'start' | 'done', note? }
export const updateMyJob = async (req, res) => {
    try {
        const { jobId } = req.params;
        const { action } = req.body || {};
        const note = String(req.body?.note || '').trim().slice(0, 300);
        if (!validId(jobId) || !['start', 'done'].includes(action)) return fail(res, 400, 'Invalid request.');

        const from = action === 'start' ? ['assigned'] : ['assigned', 'in_progress'];
        const set = action === 'start'
            ? { 'jobs.$.status': 'in_progress', 'jobs.$.startedAt': new Date() }
            : { 'jobs.$.status': 'done', 'jobs.$.doneAt': new Date(), 'jobs.$.note': note };
        const order = await Order.findOneAndUpdate(
            { status: { $nin: CLOSED }, jobs: { $elemMatch: { _id: jobId, employeeId: req.employee._id, status: { $in: from } } } },
            { $set: set },
            { new: true }
        );
        if (!order) return fail(res, 409, 'This job was already updated, removed, or the order is closed. Please refresh.');

        const job = order.jobs.id(jobId);
        if (action === 'done') {
            const bosses = [...await getAdminRecipients(), ...await getManagerRecipients()]
                .filter((r) => String(r.userId) !== String(req.employee._id));
            await notify(order, bosses, '✅ Job Done', `${job.name} finished "${job.task}" on order #${order.orderId}.`, actorFromReq(req));
        }
        res.json({ success: true, message: action === 'start' ? 'Job started' : 'Job done', job });
    } catch (err) { oops(res, err, 'update'); }
};
