import React, { useEffect, useState } from 'react';
import { Plus, X } from 'lucide-react';
import { inventoryApi } from '../../service/inventoryApi';
import { fetchBrands } from '../../service/serviceApi';
import { apiError } from '../../service/adminOperationsApi';
import { ErrorText, Field, Window, field, plainBtn, primaryBtn, rupees } from './ui';

const UNITS = ['pcs', 'set', 'pair', 'litre', 'ml', 'kg', 'gram', 'metre'];

const useSave = (onSaved) => {
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const run = async (action, fallback) => {
        setBusy(true); setError('');
        try { onSaved(await action()); } catch (err) { setError(apiError(err, fallback)); setBusy(false); }
    };
    return { busy, error, run };
};

function Bikes({ fits, onChange }) {
    const [brands, setBrands] = useState([]);
    const [brand, setBrand] = useState('');
    const [model, setModel] = useState('');
    useEffect(() => { fetchBrands().then(setBrands).catch(() => setBrands([])); }, []);
    const models = brands.find((b) => b.brandName === brand)?.models || [];
    const add = () => {
        if (!fits.some((f) => f.brand === brand && f.model === model)) onChange([...fits, { brand, model }]);
        setModel('');
    };
    return (
        <fieldset>
            <legend className="text-sm font-medium text-[#292929]">Fits these bikes</legend>
            <p className="text-xs text-[#666]">{fits.length ? 'Only these bikes are suggested for this part.' : 'No bike chosen: the part is suggested for every bike.'}</p>
            {fits.length > 0 && (
                <ul className="mt-2 flex flex-wrap gap-2">
                    {fits.map((f, i) => <li key={`${f.brand}-${f.model}`} className="inline-flex items-center gap-1 rounded-lg bg-[#f0f0f0] py-1 pl-3 pr-1 text-sm">{f.brand} {f.model || '(all models)'}<button type="button" aria-label={`Remove ${f.brand} ${f.model}`} onClick={() => onChange(fits.filter((_, x) => x !== i))} className="rounded p-1 hover:bg-black/10"><X size={14} /></button></li>)}
                </ul>
            )}
            <div className="mt-1 flex flex-wrap items-end gap-2">
                <select aria-label="Brand" value={brand} onChange={(e) => { setBrand(e.target.value); setModel(''); }} className={`${field} w-auto min-w-36 flex-1`}><option value="">Brand</option>{brands.map((b) => <option key={b._id}>{b.brandName}</option>)}</select>
                <select aria-label="Model" value={model} disabled={!brand} onChange={(e) => setModel(e.target.value)} className={`${field} w-auto min-w-36 flex-1`}><option value="">All models</option>{models.map((m) => <option key={m._id || m.name}>{m.name}</option>)}</select>
                <button type="button" disabled={!brand} onClick={add} className={plainBtn}><Plus size={16} />Add bike</button>
            </div>
        </fieldset>
    );
}

export function PartForm({ part, onClose, onSaved }) {
    const isNew = !part?._id;
    const [form, setForm] = useState({
        name: '', partNumber: '', category: '', unit: 'pcs', location: '', sellPrice: '', minStock: '', quantity: '', unitCost: '',
        ...part, fits: part?.fits || [], vendorRates: part?.vendorRates || [],
    });
    const [vendors, setVendors] = useState([]);
    const { busy, error, run } = useSave(onSaved);
    const set = (patch) => setForm((f) => ({ ...f, ...patch }));
    const text = (key, props) => <input value={form[key] ?? ''} onChange={(e) => set({ [key]: e.target.value })} className={field} {...props} />;
    useEffect(() => { inventoryApi.vendors().then(setVendors).catch(() => setVendors([])); }, []);

    const save = (e) => {
        e.preventDefault();
        const { name, partNumber, category, unit, location, sellPrice, minStock, fits, vendorRates, quantity, unitCost } = form;
        const body = { name, partNumber, category, unit, location, sellPrice: sellPrice === '' ? 0 : sellPrice, minStock: minStock === '' ? 0 : minStock, fits, vendorRates };
        run(() => inventoryApi.savePart(part?._id, isNew ? { ...body, quantity, unitCost } : body), 'Could not save the part.');
    };
    const rate = (i, patch) => set({ vendorRates: form.vendorRates.map((r, x) => (x === i ? { ...r, ...patch } : r)) });

    return (
        <Window title={isNew ? 'Add a part' : 'Edit part'} note={isNew ? 'For parts you already have on the shelf. New parts from a vendor are added by “Record a purchase”.' : 'The number in stock is changed with “Correct stock” or a purchase.'} onClose={busy ? undefined : onClose}>
            <form onSubmit={save} className="space-y-5">
                <div className="grid gap-4 sm:grid-cols-2">
                    <Field label="Name" className="sm:col-span-2">{text('name', { required: true, minLength: 2, maxLength: 120, placeholder: 'Brake shoe rear' })}</Field>
                    <Field label="Part number">{text('partNumber', { maxLength: 60 })}</Field>
                    <Field label="Category">{text('category', { maxLength: 60, placeholder: 'Brakes' })}</Field>
                    <Field label="Selling price of one (MRP)" hint="With GST. The customer pays this.">{text('sellPrice', { type: 'number', min: 0, step: '0.01' })}</Field>
                    <Field label="Shelf or box">{text('location', { maxLength: 60, placeholder: 'Shelf A2' })}</Field>
                    <Field label="Unit"><select value={form.unit} onChange={(e) => set({ unit: e.target.value })} className={field}>{[...new Set([form.unit, ...UNITS])].map((u) => <option key={u}>{u}</option>)}</select></Field>
                    <Field label="Warn when this few are left" hint="0 = no warning">{text('minStock', { type: 'number', min: 0, step: 'any' })}</Field>
                    {isNew && <Field label="In stock now">{text('quantity', { type: 'number', min: 0, step: 'any' })}</Field>}
                    {isNew && <Field label="What one of them cost you" hint="Needed to work out the profit">{text('unitCost', { type: 'number', min: 0, step: '0.01', required: Number(form.quantity) > 0 })}</Field>}
                </div>
                <Bikes fits={form.fits} onChange={(fits) => set({ fits })} />
                <fieldset>
                    <legend className="text-sm font-medium text-[#292929]">Agreed vendor prices</legend>
                    <p className="text-xs text-[#666]">Only when a vendor gives this part at a fixed price. Otherwise the vendor’s general discount is used. It is filled in at the next purchase. Parts you already bought keep the price you paid; correct that under Purchases.</p>
                    {form.vendorRates.map((r, i) => (
                        <div key={i} className="mt-1 flex items-end gap-2">
                            <select required aria-label="Vendor" value={r.vendorId} onChange={(e) => rate(i, { vendorId: e.target.value })} className={field}><option value="" disabled>Vendor</option>{vendors.map((v) => <option key={v._id} value={v._id}>{v.name}</option>)}</select>
                            <input required type="number" min="0" step="0.01" aria-label="Agreed price" placeholder="₹" value={r.price} onChange={(e) => rate(i, { price: e.target.value })} className={`${field} max-w-32`} />
                            <button type="button" aria-label="Remove vendor price" onClick={() => set({ vendorRates: form.vendorRates.filter((_, x) => x !== i) })} className="rounded-lg p-2.5 text-red-600 hover:bg-red-50"><X size={16} /></button>
                        </div>
                    ))}
                    <button type="button" onClick={() => set({ vendorRates: [...form.vendorRates, { vendorId: '', price: '' }] })} className={`${plainBtn} mt-2`}><Plus size={16} />Add vendor price</button>
                </fieldset>
                <ErrorText>{error}</ErrorText>
                <div className="flex justify-end gap-2"><button type="button" onClick={onClose} className={plainBtn}>Cancel</button><button disabled={busy} className={primaryBtn}>{busy ? 'Saving…' : 'Save part'}</button></div>
            </form>
        </Window>
    );
}

export function CountForm({ part, onClose, onSaved }) {
    const [quantity, setQuantity] = useState(String(part.quantity));
    const [reason, setReason] = useState('');
    const { busy, error, run } = useSave(onSaved);
    const change = Math.round(((Number(quantity) || 0) - part.quantity) * 1000) / 1000;
    return (
        <Window title={`Correct stock: ${part.name}`} note={`The system shows ${part.quantity} ${part.unit}.`} onClose={busy ? undefined : onClose}>
            <form onSubmit={(e) => { e.preventDefault(); run(() => inventoryApi.adjust(part._id, quantity, reason), 'Could not correct the stock.'); }} className="space-y-4">
                <Field label="Counted on the shelf" hint={change ? `${Math.abs(change)} ${part.unit} ${change < 0 ? 'less. The cost is shown as a loss in the profit report.' : 'more than the system shows.'}` : ''}><input type="number" required min="0" step="any" autoFocus value={quantity} onChange={(e) => setQuantity(e.target.value)} className={field} /></Field>
                <Field label="Why"><input required minLength={3} maxLength={200} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="1 damaged" className={field} /></Field>
                <ErrorText>{error}</ErrorText>
                <div className="flex justify-end gap-2"><button type="button" onClick={onClose} className={plainBtn}>Cancel</button><button disabled={busy || !change} className={primaryBtn}>{busy ? 'Saving…' : 'Correct stock'}</button></div>
            </form>
        </Window>
    );
}

const TYPES = { opening: 'First stock', purchase: 'Bought', purchase_cancelled: 'Purchase cancelled', purchase_returned: 'Returned to vendor', price_corrected: 'Purchase price corrected', written_off: 'Written off', used: 'Used', returned: 'Back in stock', correction: 'Stock corrected' };
const KIND = { order: 'order', invoice: 'invoice', purchase: 'purchase' };

export function PartHistory({ part, onClose }) {
    const [rows, setRows] = useState(null);
    const [error, setError] = useState('');
    useEffect(() => { inventoryApi.history(part._id).then(setRows).catch((err) => setError(apiError(err, 'Could not load the history.'))); }, [part._id]);
    return (
        <Window title={part.name} note={`${part.quantity} ${part.unit} in stock`} onClose={onClose}>
            <ErrorText>{error}</ErrorText>
            {!rows && !error && <p className="py-8 text-center text-sm text-[#666]">Loading…</p>}
            {rows?.length === 0 && <p className="py-8 text-center text-sm text-[#666]">Nothing has happened with this part yet.</p>}
            {rows?.length > 0 && (
                <ul className="divide-y divide-black/[0.08] text-sm">
                    {rows.map((r) => (
                        <li key={r._id} className="flex justify-between gap-4 py-3">
                            <div className="min-w-0"><p className="font-medium text-[#171717]">{TYPES[r.type]}{r.ref?.label && `, ${KIND[r.ref.kind]} ${r.ref.label}`}</p><p className="text-[#666]">{new Date(r.createdAt).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' })}{r.by?.name && `, ${r.by.name}`}</p>{r.note && <p className="text-[#525252]">{r.note}</p>}</div>
                            <div className="shrink-0 text-right tabular-nums">{r.quantity !== 0 && <p className={`font-semibold ${r.quantity > 0 ? 'text-green-700' : 'text-red-700'}`}>{r.quantity > 0 ? '+' : ''}{r.quantity}</p>}<p className="text-[#666]">{r.balance} left</p>{r.cost !== undefined && <p className="text-[#666]">{rupees(Math.abs(r.cost))}</p>}</div>
                        </li>
                    ))}
                </ul>
            )}
        </Window>
    );
}
