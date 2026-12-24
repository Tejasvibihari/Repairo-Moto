import React, { useCallback, useEffect, useState } from 'react';
import { Bike, CalendarDays, CheckCircle2, LoaderCircle, MapPin, Phone, Play, RefreshCw } from 'lucide-react';
import { jobsApi } from '../../service/rolesApi';
import { apiError } from '../../service/adminOperationsApi';

const TABS = [{ id: 'open', label: 'To do' }, { id: 'done', label: 'Done' }];
const day = (value) => (value ? new Date(value).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '');
const mapLink = (order) => {
    const [lng, lat] = order.userLocation?.coordinates || [];
    const target = lat && lng ? `${lat},${lng}` : [order.address, order.city].filter(Boolean).join(', ');
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(target)}`;
};

function JobCard({ job, busy, onUpdate }) {
    const [note, setNote] = useState('');
    const { order } = job;
    const done = job.status === 'done';
    return (
        <article className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
            <div className="flex items-start justify-between gap-3">
                <div>
                    <h2 className="text-lg font-extrabold text-secondary">{job.task}</h2>
                    <p className="text-sm text-gray-500">Order #{order.orderId}</p>
                </div>
                <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-bold ${done ? 'bg-green-50 text-green-700' : job.status === 'in_progress' ? 'bg-blue-50 text-blue-700' : 'bg-amber-50 text-amber-700'}`}>
                    {done ? 'Done' : job.status === 'in_progress' ? 'Started' : 'New'}
                </span>
            </div>
            <ul className="mt-4 space-y-2 text-sm text-gray-700">
                <li className="flex gap-2"><Bike size={16} className="mt-0.5 shrink-0 text-primary" />{order.selectedBrand} {order.modelName || order.selectedModel}</li>
                <li className="flex gap-2"><CalendarDays size={16} className="mt-0.5 shrink-0 text-primary" />{done ? `Finished ${day(job.doneAt)}` : `${day(order.preferredDate)}, ${order.preferredTime}`}</li>
                {!done && <li className="flex gap-2"><MapPin size={16} className="mt-0.5 shrink-0 text-primary" /><a href={mapLink(order)} target="_blank" rel="noreferrer" className="underline decoration-gray-300 underline-offset-2">{order.address}, {order.city}</a></li>}
                {!done && <li className="flex gap-2"><Phone size={16} className="mt-0.5 shrink-0 text-primary" /><a href={`tel:${order.contactNo}`} className="underline decoration-gray-300 underline-offset-2">{order.name}, {order.contactNo}</a></li>}
            </ul>
            {done && job.note && <p className="mt-3 rounded-xl bg-gray-50 p-3 text-sm text-gray-600">{job.note}</p>}
            {job.status === 'assigned' && (
                <button type="button" disabled={busy} onClick={() => onUpdate(job, 'start')} className="mt-5 flex w-full items-center justify-center gap-2 rounded-xl bg-primary py-2.5 text-sm font-bold text-secondary disabled:opacity-60"><Play size={16} />Start job</button>
            )}
            {job.status === 'in_progress' && (
                <div className="mt-5 space-y-2">
                    <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} aria-label="Note" placeholder="Note for the office (optional)" className="w-full rounded-xl border border-gray-200 px-3 py-2.5 text-sm" />
                    <button type="button" disabled={busy} onClick={() => onUpdate(job, 'done', note)} className="flex w-full items-center justify-center gap-2 rounded-xl bg-secondary py-2.5 text-sm font-bold text-white disabled:opacity-60"><CheckCircle2 size={16} />Mark as done</button>
                </div>
            )}
        </article>
    );
}

export default function MyJobs() {
    const [view, setView] = useState('open');
    const [jobs, setJobs] = useState([]);
    const [loading, setLoading] = useState(true);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');

    const load = useCallback(async () => {
        setLoading(true);
        try { setJobs(await jobsApi.mine(view)); setError(''); }
        catch (err) { setError(apiError(err, 'Could not load your jobs.')); }
        finally { setLoading(false); }
    }, [view]);
    useEffect(() => { load(); }, [load]);

    const update = async (job, action, note) => {
        setBusy(true);
        let problem = '';
        try { await jobsApi.update(job._id, action, note); }
        catch (err) { problem = apiError(err, 'Could not update the job.'); }
        await load();
        if (problem) setError(problem);
        setBusy(false);
    };

    return (
        <div className="space-y-5">
            <div className="flex flex-wrap items-end justify-between gap-4">
                <div><h1 className="text-3xl font-extrabold text-secondary">My jobs</h1><p className="mt-1 text-sm text-gray-500">Work given to you on customer orders.</p></div>
                <button type="button" onClick={load} aria-label="Refresh" className="rounded-xl border border-gray-200 bg-white p-2.5"><RefreshCw size={17} /></button>
            </div>
            <div className="inline-flex rounded-xl border border-gray-200 bg-white p-1">
                {TABS.map((t) => <button key={t.id} type="button" aria-pressed={view === t.id} onClick={() => setView(t.id)} className={`rounded-lg px-4 py-1.5 text-sm font-bold ${view === t.id ? 'bg-primary text-secondary' : 'text-gray-500'}`}>{t.label}</button>)}
            </div>
            {error && <div role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-700">{error}</div>}
            {loading ? <div className="flex justify-center py-20"><LoaderCircle className="animate-spin text-primary" /></div>
                : jobs.length ? <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{jobs.map((job) => <JobCard key={job._id} job={job} busy={busy} onUpdate={update} />)}</div>
                    : !error && <div className="rounded-2xl border border-gray-200 bg-white p-12 text-center text-sm text-gray-500">{view === 'open' ? 'No jobs right now. New ones appear here when the office assigns them.' : 'Finished jobs will appear here.'}</div>}
        </div>
    );
}
