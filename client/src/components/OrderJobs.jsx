import React, { useEffect, useState } from 'react';
import { ClipboardList, Trash2 } from 'lucide-react';
import { jobsApi } from '../service/rolesApi';
import { apiError } from '../service/adminOperationsApi';

const STATUS = { assigned: 'Assigned', in_progress: 'Started', done: 'Done' };

/** Tasks on an order for staff other than mechanics and delivery (washer, detailer…). */
export default function OrderJobs({ order, canManage }) {
    const [jobs, setJobs] = useState(order.jobs || []);
    const [staff, setStaff] = useState([]);
    const [employeeId, setEmployeeId] = useState('');
    const [task, setTask] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const open = canManage && !['Completed', 'Cancelled'].includes(order.status);

    useEffect(() => { setJobs(order.jobs || []); }, [order.jobs]);
    useEffect(() => {
        if (open) jobsApi.staff().then(setStaff).catch((err) => setError(apiError(err, 'Could not load staff.')));
    }, [open]);

    const run = async (action) => {
        setBusy(true); setError('');
        try { setJobs(await action()); return true; }
        catch (err) { setError(apiError(err, 'Could not save the job.')); return false; }
        finally { setBusy(false); }
    };
    const add = async (e) => {
        e.preventDefault();
        if (await run(() => jobsApi.assign(order._id, employeeId, task))) { setTask(''); setEmployeeId(''); }
    };

    return (
        <div className="bg-amber-50 rounded-xl p-5 border border-amber-100">
            <h3 className="font-semibold text-gray-800 flex items-center gap-2"><ClipboardList size={18} /> Other jobs (washing, polishing…)</h3>
            {error && <p role="alert" className="mt-2 text-sm text-red-700">{error}</p>}
            {jobs.length ? (
                <ul className="mt-3 divide-y divide-amber-100">
                    {jobs.map((j) => (
                        <li key={j._id} className="flex items-center justify-between gap-3 py-2 text-sm">
                            <div><p className="font-semibold text-gray-800">{j.task}</p><p className="text-gray-600">{j.name} ({j.role}), {STATUS[j.status]}{j.note ? `: ${j.note}` : ''}</p></div>
                            {open && j.status !== 'done' && <button type="button" disabled={busy} onClick={() => run(() => jobsApi.remove(order._id, j._id))} aria-label={`Remove ${j.task}`} className="p-2 text-red-600 hover:bg-red-50 rounded-lg"><Trash2 size={16} /></button>}
                        </li>
                    ))}
                </ul>
            ) : <p className="mt-2 text-sm text-gray-600">No other jobs on this order.</p>}
            {open && (staff.length ? (
                <form onSubmit={add} className="mt-4 flex flex-wrap gap-2">
                    <input value={task} onChange={(e) => setTask(e.target.value)} required minLength={2} maxLength={200} aria-label="Job" placeholder="Job, for example full wash" className="min-w-48 flex-1 rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm" />
                    <select value={employeeId} onChange={(e) => setEmployeeId(e.target.value)} required aria-label="Staff member" className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm">
                        <option value="" disabled>Choose staff</option>
                        {staff.map((s) => <option key={s._id} value={s._id}>{s.name} ({s.role})</option>)}
                    </select>
                    <button disabled={busy} className="rounded-lg bg-amber-500 px-4 py-2 text-sm font-medium text-white hover:bg-amber-600 disabled:opacity-60">Assign job</button>
                </form>
            ) : <p className="mt-3 text-sm text-gray-500">To assign jobs here, give a staff member a role with “My Jobs”.</p>)}
        </div>
    );
}
