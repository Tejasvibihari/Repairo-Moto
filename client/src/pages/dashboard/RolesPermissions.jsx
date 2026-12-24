import React, { useCallback, useEffect, useState } from 'react';
import { LoaderCircle, Pencil, Plus, ShieldCheck, Trash2 } from 'lucide-react';
import { rolesApi } from '../../service/rolesApi';
import { apiError } from '../../service/adminOperationsApi';

const BLANK = { key: null, name: '', description: '', permissions: [] };

function RoleEditor({ role, groups, onSaved, onCancel }) {
    const [form, setForm] = useState(role);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const isNew = !role.key;
    const items = groups.flatMap((g) => g.items);

    const toggle = (item) => setForm((f) => {
        const set = new Set(f.permissions);
        if (set.has(item.key)) {
            set.delete(item.key);
            // e.g. "Manage orders" cannot stay without "See all orders"
            items.filter((p) => p.implies?.includes(item.key)).forEach((p) => set.delete(p.key));
        } else {
            set.add(item.key);
            (item.implies || []).forEach((k) => set.add(k));
        }
        return { ...f, permissions: [...set] };
    });

    const save = async (e) => {
        e.preventDefault();
        setBusy(true); setError('');
        const body = { name: form.name, description: form.description, permissions: form.permissions };
        try { onSaved(isNew ? await rolesApi.create(body) : await rolesApi.update(role.key, body)); }
        catch (err) { setError(apiError(err, 'Could not save the role.')); setBusy(false); }
    };

    return (
        <form onSubmit={save} className="space-y-5">
            <div className="flex flex-wrap items-end justify-between gap-4">
                <h1 className="text-3xl font-extrabold text-secondary">{isNew ? 'New role' : `Edit ${role.name}`}</h1>
                <div className="flex gap-2">
                    <button type="button" onClick={onCancel} className="rounded-xl border border-gray-200 bg-white px-4 py-2.5 text-sm font-bold text-secondary">Cancel</button>
                    <button disabled={busy} className="rounded-xl bg-primary px-5 py-2.5 text-sm font-bold text-secondary disabled:opacity-60">{busy ? 'Saving…' : 'Save role'}</button>
                </div>
            </div>
            {error && <div role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-700">{error}</div>}
            <div className="grid gap-4 rounded-2xl border border-gray-200 bg-white p-5 shadow-sm md:grid-cols-3">
                <label className="text-sm font-bold text-secondary">Role name
                    <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required minLength={2} maxLength={40} placeholder="Washer" className="mt-1.5 w-full rounded-xl border border-gray-200 px-3 py-2.5 font-normal" />
                </label>
                <label className="text-sm font-bold text-secondary md:col-span-2">What this person does
                    <input value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} maxLength={200} placeholder="Washes and polishes bikes at the workshop" className="mt-1.5 w-full rounded-xl border border-gray-200 px-3 py-2.5 font-normal" />
                </label>
            </div>
            <p className="text-sm text-gray-500">Tick what this role can use. Everyone also gets their own attendance, profile and notifications. Staff get changes the next time they open a page or the app, without signing in again.</p>
            <div className="grid items-start gap-4 lg:grid-cols-2">
                {groups.map((g) => {
                    const visible = g.items.filter((i) => !i.builtInOnly || ['mechanic', 'delivery'].includes(role.key));
                    return (
                        <fieldset key={g.group} className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
                            <legend className="float-left mb-3 w-full font-extrabold text-secondary">{g.group}</legend>
                            <div className="clear-both space-y-1">
                                {visible.map((item) => (
                                    <label key={item.key} className="flex cursor-pointer gap-3 rounded-xl p-2 hover:bg-gray-50">
                                        <input type="checkbox" checked={form.permissions.includes(item.key)} onChange={() => toggle(item)} className="mt-0.5 h-5 w-5 shrink-0 accent-[#e2a731]" />
                                        <span><span className="block text-sm font-bold text-secondary">{item.label}</span>{item.hint && <span className="block text-xs text-gray-500">{item.hint}</span>}</span>
                                    </label>
                                ))}
                            </div>
                        </fieldset>
                    );
                })}
            </div>
        </form>
    );
}

export default function RolesPermissions() {
    const [data, setData] = useState(null);
    const [editing, setEditing] = useState(null);
    const [deleting, setDeleting] = useState(null);
    const [busy, setBusy] = useState(false);
    const [notice, setNotice] = useState(null);

    const load = useCallback(async () => {
        try { setData(await rolesApi.list()); }
        catch (err) { setNotice({ error: true, text: apiError(err, 'Could not load roles.') }); setData((d) => d || { roles: [], permissionGroups: [] }); }
    }, []);
    useEffect(() => { load(); }, [load]);

    const remove = async () => {
        setBusy(true);
        try { const r = await rolesApi.remove(deleting.key); setNotice({ text: r.message }); await load(); }
        catch (err) { setNotice({ error: true, text: apiError(err, 'Could not delete the role.') }); }
        setDeleting(null); setBusy(false);
    };

    if (!data) return <div className="flex justify-center py-20"><LoaderCircle className="animate-spin text-primary" /></div>;
    if (editing) return <RoleEditor role={editing} groups={data.permissionGroups} onCancel={() => setEditing(null)} onSaved={(r) => { setEditing(null); setNotice({ text: r.message }); load(); }} />;

    const labels = Object.fromEntries(data.permissionGroups.flatMap((g) => g.items).map((i) => [i.key, i.label]));
    return (
        <div className="space-y-5">
            <div className="flex flex-wrap items-end justify-between gap-4">
                <div><h1 className="text-3xl font-extrabold text-secondary">Roles and access</h1><p className="mt-1 text-sm text-gray-500">Create any role and choose what it can use on the website and in the app.</p></div>
                <button type="button" onClick={() => { setNotice(null); setEditing(BLANK); }} className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-secondary"><Plus size={17} />New role</button>
            </div>
            {notice && <div role="status" className={`rounded-xl p-4 text-sm ${notice.error ? 'bg-red-50 text-red-700' : 'bg-green-50 text-green-800'}`}>{notice.text}</div>}
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                {data.roles.map((r) => (
                    <article key={r.key} className="flex flex-col rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
                        <div className="flex items-start justify-between gap-3">
                            <h2 className="flex items-center gap-2 text-lg font-extrabold text-secondary"><ShieldCheck size={18} className="shrink-0 text-primary" />{r.name}</h2>
                            <span className="shrink-0 rounded-full bg-amber-50 px-2.5 py-1 text-xs font-bold text-amber-700">{r.staffCount} staff</span>
                        </div>
                        {r.description && <p className="mt-1 text-sm text-gray-500">{r.description}</p>}
                        <p className="mt-3 flex-1 text-sm text-gray-700">
                            {r.permissions.length ? r.permissions.slice(0, 5).map((p) => labels[p]).join(', ') : 'Only attendance, profile and notifications'}
                            {r.permissions.length > 5 && ` and ${r.permissions.length - 5} more`}
                        </p>
                        {deleting?.key === r.key ? (
                            <div className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-800">
                                <p>Delete the role “{r.name}”?</p>
                                <div className="mt-2 flex gap-2">
                                    <button type="button" disabled={busy} onClick={remove} className="rounded-lg bg-red-600 px-3 py-1.5 font-bold text-white">Delete role</button>
                                    <button type="button" onClick={() => setDeleting(null)} className="rounded-lg border border-red-200 bg-white px-3 py-1.5 font-bold">Keep</button>
                                </div>
                            </div>
                        ) : (
                            <div className="mt-4 flex gap-2">
                                <button type="button" onClick={() => { setNotice(null); setEditing(r); }} className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl border border-gray-200 py-2 text-sm font-bold text-secondary hover:border-primary"><Pencil size={15} />Edit access</button>
                                {!r.builtIn && <button type="button" onClick={() => setDeleting(r)} aria-label={`Delete ${r.name}`} className="rounded-xl border border-gray-200 px-3 text-red-600 hover:border-red-300"><Trash2 size={16} /></button>}
                            </div>
                        )}
                    </article>
                ))}
            </div>
        </div>
    );
}
