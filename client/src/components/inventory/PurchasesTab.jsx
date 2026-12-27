import React, { useCallback, useEffect, useState } from 'react';
import { inventoryApi } from '../../service/inventoryApi';
import { apiError } from '../../service/adminOperationsApi';
import ConfirmationModal from '../ui/ConfirmationModal';
import { control } from '../analytics/ui';
import { day } from '../analytics/format';
import { ErrorText, Field, Pager, Window, field, plainBtn, primaryBtn, rupees } from './ui';

/** Correct a wrong price, or send unused parts back. `form` = { kind: 'price' | 'return', purchase, line } */
function LineForm({ form: { kind, purchase, line }, onClose, onSaved }) {
    const left = line.quantity - (line.returned || 0);
    const [value, setValue] = useState(String(kind === 'price' ? line.cost : left));
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const price = kind === 'price';
    const save = async (e) => {
        e.preventDefault(); setBusy(true); setError('');
        try { onSaved((await (price ? inventoryApi.correctPrice : inventoryApi.returnParts)(purchase._id, line.partId, value)).message); } catch (err) { setError(apiError(err, 'Could not save.')); setBusy(false); }
    };
    return (
        <Window title={price ? `Correct the price: ${line.name}` : `Return to vendor: ${line.name}`} note={price ? 'The stock value and the profit of bills with these parts are corrected too.' : `The parts leave your stock, and you owe ${purchase.vendorName} less.`} onClose={busy ? undefined : onClose}>
            <form onSubmit={save} className="space-y-4">
                {price
                    ? <Field label="What you really paid for one"><input type="number" required autoFocus min="0" step="0.01" value={value} onChange={(e) => setValue(e.target.value)} className={field} /></Field>
                    : <Field label="How many go back" hint={purchase.vendorPaid ? `The vendor is already paid. Ask for ${rupees((Number(value) || 0) * line.cost)} back.` : ''}><input type="number" required autoFocus min="0.001" step="any" max={left} value={value} onChange={(e) => setValue(e.target.value)} className={field} /></Field>}
                <ErrorText>{error}</ErrorText>
                <div className="flex justify-end gap-2"><button type="button" onClick={onClose} disabled={busy} className={plainBtn}>Cancel</button><button disabled={busy || (price && Number(value) === line.cost)} className={primaryBtn}>{busy ? 'Saving…' : price ? 'Correct price' : 'Return parts'}</button></div>
            </form>
        </Window>
    );
}

export function PurchasesTab({ version, onDone }) {
    const [query, setQuery] = useState({ q: '', unpaid: '', page: 1 });
    const [typed, setTyped] = useState('');
    const [data, setData] = useState(null);
    const [form, setForm] = useState(null);
    const [cancelling, setCancelling] = useState(null);
    const [error, setError] = useState('');
    useEffect(() => {
        const t = setTimeout(() => setQuery((s) => (s.q === typed.trim() ? s : { ...s, q: typed.trim(), page: 1 })), 300);
        return () => clearTimeout(t);
    }, [typed]);
    const load = useCallback(async () => {
        try { setData(await inventoryApi.purchases(query)); setError(''); } catch (err) { setError(apiError(err, 'Could not load the purchases.')); }
    }, [query]);
    useEffect(() => { load(); }, [load, version]);
    const act = async (action) => { setCancelling(null); try { onDone((await action()).message); } catch (err) { setError(apiError(err, 'Could not save.')); } };

    return (
        <div className="space-y-5">
            <div className="flex flex-wrap items-center gap-3">
                <input type="search" aria-label="Search purchases" placeholder="Search by part, vendor, bill or order number" value={typed} onChange={(e) => setTyped(e.target.value)} className={`${control} min-w-64 flex-1`} />
                <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={Boolean(query.unpaid)} onChange={(e) => setQuery({ ...query, unpaid: e.target.checked ? 1 : '', page: 1 })} className="h-4 w-4 accent-[#b8800f]" />Vendor not paid yet</label>
            </div>
            <ErrorText>{error}</ErrorText>
            {!data && !error && <p className="py-12 text-center text-sm text-[#666]">Loading the purchases…</p>}
            {data?.purchases.length === 0 && <p className="rounded-2xl border border-black/[0.08] bg-white py-12 text-center text-sm text-[#666]">{query.q || query.unpaid ? 'No purchase matches.' : 'No purchases yet. Use “Record a purchase” when parts arrive from a vendor.'}</p>}
            {data?.purchases.map((p) => {
                const off = p.status === 'cancelled';
                return (
                    <article key={p._id} className={`rounded-2xl border border-black/[0.08] bg-white p-5 ${off ? 'opacity-70' : ''}`}>
                        <div className="flex flex-wrap items-start justify-between gap-3">
                            <div><h3 className="font-semibold text-[#171717]">{p.vendorName}</h3><p className="text-sm text-[#666]">{[p.number, day(p.purchaseDate, true), p.billNo && `Bill ${p.billNo}`, p.orderNumber ? `For order #${p.orderNumber}` : 'For stock'].filter(Boolean).join(', ')}</p>{p.note && <p className="text-sm text-[#525252]">{p.note}</p>}</div>
                            <div className="text-right"><p className="text-lg font-semibold tabular-nums text-[#171717]">{rupees(p.total)}</p>{p.mrpTotal > p.total && <p className="text-sm text-green-700">{rupees(p.mrpTotal - p.total)} less than MRP</p>}<p className={`text-sm font-medium ${off ? 'text-red-700' : p.vendorPaid ? 'text-[#525252]' : 'text-amber-800'}`}>{off ? 'Cancelled' : p.vendorPaid ? 'Vendor paid' : 'Vendor not paid'}</p></div>
                        </div>
                        <ul className="mt-3 divide-y divide-black/[0.06] border-t border-black/[0.08] text-sm">{p.lines.map((l) => (
                            <li key={l.partId} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-2">
                                <span>{l.name}{l.returned > 0 && <span className="block text-xs text-[#666]">{l.returned} returned to the vendor</span>}</span>
                                <span className="flex flex-wrap items-center gap-x-4 gap-y-1">
                                    <span className={`tabular-nums ${l.cost > l.mrp ? 'text-red-700' : 'text-[#525252]'}`}>{l.quantity} × {rupees(l.cost)} (MRP {rupees(l.mrp)})</span>
                                    {!off && <button type="button" aria-label={`Correct price of ${l.name}`} onClick={() => setForm({ kind: 'price', purchase: p, line: l })} className="py-1 underline underline-offset-4">Correct price</button>}
                                    {!off && l.quantity > (l.returned || 0) && <button type="button" aria-label={`Return ${l.name} to vendor`} onClick={() => setForm({ kind: 'return', purchase: p, line: l })} className="py-1 underline underline-offset-4">Return to vendor</button>}
                                </span>
                            </li>
                        ))}</ul>
                        {!off && <div className="mt-3 flex flex-wrap gap-2"><button type="button" onClick={() => act(() => inventoryApi.setPaid(p._id, !p.vendorPaid))} className={plainBtn}>{p.vendorPaid ? 'Mark as not paid' : 'Mark vendor as paid'}</button><button type="button" onClick={() => setCancelling(p)} className={plainBtn}>Cancel purchase</button></div>}
                    </article>
                );
            })}
            {data && <Pager page={query.page} pages={data.pagination.pages} onChange={(page) => setQuery({ ...query, page })} />}
            {form && <LineForm form={form} onClose={() => setForm(null)} onSaved={(message) => { setForm(null); onDone(message); }} />}
            <ConfirmationModal isOpen={Boolean(cancelling)} title="Cancel this purchase?" message="Only for a purchase that was entered by mistake. Its parts are taken out of stock again. This does not work when they are already used." confirmText="Cancel purchase" cancelText="Keep it" isDangerous onCancel={() => setCancelling(null)} onConfirm={() => act(() => inventoryApi.cancelPurchase(cancelling._id))} />
        </div>
    );
}

function VendorRow({ vendor, onDone, onError }) {
    const [value, setValue] = useState(String(vendor.partsDiscount));
    const [busy, setBusy] = useState(false);
    const save = async (e) => {
        e.preventDefault(); setBusy(true);
        try { onDone((await inventoryApi.saveVendor(vendor._id, value)).message); } catch (err) { onError(apiError(err, 'Could not save the discount.')); } finally { setBusy(false); }
    };
    return (
        <li className="flex flex-wrap items-center justify-between gap-4 p-5">
            <div className="min-w-48 flex-1"><p className="font-medium text-[#171717]">{vendor.name}</p><p className="text-sm text-[#666]">{vendor.bought ? `Bought for ${rupees(vendor.bought)}, saved ${rupees(vendor.saved)}` : 'Nothing bought yet'}</p>{vendor.unpaid > 0 && <p className="text-sm font-medium text-amber-800">{rupees(vendor.unpaid)} still to pay</p>}</div>
            <form onSubmit={save} className="flex items-end gap-2">
                <label className="text-sm text-[#525252]">Discount on MRP (%)<input type="number" min="0" max="100" step="0.1" required value={value} onChange={(e) => setValue(e.target.value)} aria-label={`Discount of ${vendor.name}`} className={`${field} w-36`} /></label>
                <button disabled={busy || Number(value) === vendor.partsDiscount} className={plainBtn}>Save</button>
            </form>
        </li>
    );
}

export function VendorsTab({ version, onDone }) {
    const [vendors, setVendors] = useState(null);
    const [error, setError] = useState('');
    useEffect(() => { inventoryApi.vendors().then((v) => { setVendors(v); setError(''); }).catch((err) => setError(apiError(err, 'Could not load the vendors.'))); }, [version]);
    return (
        <div className="space-y-4">
            <p className="max-w-2xl text-sm text-[#525252]">Enter the discount each vendor gives you because of your tie-up. “Our price” is then filled in when you record a purchase. A fixed price for one part can be set on the part itself. Customers, mechanics and vendors never see these prices.</p>
            <ErrorText>{error}</ErrorText>
            {vendors?.length === 0 && <p className="rounded-2xl border border-black/[0.08] bg-white py-12 text-center text-sm text-[#666]">No vendors yet. Add them on the vendor page first.</p>}
            {vendors?.length > 0 && <ul className="divide-y divide-black/[0.08] rounded-2xl border border-black/[0.08] bg-white">{vendors.map((v) => <VendorRow key={`${v._id}-${v.partsDiscount}`} vendor={v} onDone={onDone} onError={setError} />)}</ul>}
        </div>
    );
}
