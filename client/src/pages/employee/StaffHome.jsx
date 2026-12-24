import React, { useEffect, useState } from 'react';
import { useSelector } from 'react-redux';
import { Link } from 'react-router-dom';
import { ArrowRight, CalendarDays, CheckCircle2, ClipboardList, Clock3 } from 'lucide-react';
import axiosClient from '../../service/axiosClient';
import useAccess from '../../hooks/useAccess';
import { jobsApi } from '../../service/rolesApi';
import { apiError } from '../../service/adminOperationsApi';
import { menuFor } from '../../config/staffMenu';

const STATE = { not_marked: 'Not marked', checked_in: 'Signed in', on_break: 'On break', checked_out: 'Signed out' };
const hours = (m) => `${Math.floor((m || 0) / 60)}h ${String((m || 0) % 60).padStart(2, '0')}m`;

/** Home for every role without a dashboard of its own (washer, helper, accountant…). */
export default function StaffHome() {
    const employee = useSelector((s) => s.employeeAuth.employee);
    const { permissions, roleName, can } = useAccess();
    const hasJobs = can('jobs.work');
    const [data, setData] = useState(null);
    const [jobs, setJobs] = useState(null);
    const [error, setError] = useState('');

    useEffect(() => {
        axiosClient.get('/api/employee/dashboard/overview').then((r) => setData(r.data?.data)).catch((err) => setError(apiError(err, 'Could not load your day.')));
        if (hasJobs) jobsApi.mine('open').then(setJobs).catch((err) => setError(apiError(err, 'Could not load your jobs.')));
    }, [hasJobs]);

    const att = data?.attendance;
    const cards = [
        { label: 'Attendance today', value: att ? STATE[att.today.state] : '…', icon: CalendarDays },
        { label: 'Worked today', value: att ? hours(att.today.workedMinutes) : '…', icon: Clock3 },
        { label: 'Days present this month', value: att ? att.month.presentDays : '…', icon: CheckCircle2 },
        ...(hasJobs ? [{ label: 'Jobs to do', value: jobs ? jobs.length : '…', icon: ClipboardList }] : []),
    ];
    const shortcuts = menuFor(permissions).flatMap((e) => (e.group ? e.items : [e])).filter((i) => i.id !== 'dashboard');

    return (
        <div className="space-y-6">
            <section className="rounded-2xl bg-secondary p-6 text-white">
                <p className="text-sm font-bold text-primary">{roleName}</p>
                <h1 className="mt-1 text-3xl font-extrabold">Hello, {employee?.firstName}</h1>
                {hasJobs && <p className="mt-2 text-sm text-gray-300">{jobs?.length ? `You have ${jobs.length} ${jobs.length === 1 ? 'job' : 'jobs'} to do.` : jobs ? 'No jobs waiting for you.' : ''}</p>}
            </section>
            {error && <div role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-700">{error}</div>}
            <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                {cards.map(({ label, value, icon: Icon }) => (
                    <div key={label} className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
                        <Icon size={20} className="text-primary" />
                        <p className="mt-3 text-2xl font-extrabold text-secondary">{value}</p>
                        <p className="text-sm text-gray-500">{label}</p>
                    </div>
                ))}
            </section>
            {jobs?.length > 0 && (
                <section className="rounded-2xl border border-gray-200 bg-white shadow-sm">
                    <div className="flex items-center justify-between p-5 pb-3"><h2 className="font-extrabold text-secondary">Next jobs</h2><Link to="/employee/my-jobs" className="text-sm font-bold text-secondary underline decoration-primary decoration-2 underline-offset-4">All jobs</Link></div>
                    <ul className="divide-y divide-gray-100">
                        {jobs.slice(0, 4).map((j) => <li key={j._id} className="flex flex-wrap justify-between gap-2 px-5 py-3 text-sm"><span className="font-bold text-secondary">{j.task}</span><span className="text-gray-500">{j.order.selectedBrand} {j.order.modelName || j.order.selectedModel}, {j.order.preferredTime}</span></li>)}
                    </ul>
                </section>
            )}
            <section>
                <h2 className="mb-3 font-extrabold text-secondary">Your work</h2>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {shortcuts.map(({ id, path, label, icon: Icon }) => (
                        <Link key={id} to={path} className="flex items-center gap-3 rounded-2xl border border-gray-200 bg-white p-4 font-bold text-secondary shadow-sm transition-colors hover:border-primary">
                            <Icon size={20} className="text-primary" />{label}<ArrowRight size={16} className="ml-auto text-gray-400" />
                        </Link>
                    ))}
                </div>
            </section>
        </div>
    );
}
