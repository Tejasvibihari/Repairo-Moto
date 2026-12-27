import React, { useEffect, useMemo, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { inventoryApi, partOfLine, tieUpPrice } from '../../service/inventoryApi';
import { apiError } from '../../service/adminOperationsApi';
import { istToday } from '../../utils/istDate';
import PartNameInput from './PartNameInput';
import { ErrorText, Field, Window, field, plainBtn, primaryBtn, rupees } from './ui';

const OTHER = 'other';
let seq = 0;
const blank = () => ({ key: ++seq, partId: null, name: '', quantity: 1, mrp: '', cost: '', useQty: 1 });

/**
 * Record what was bought. With `order` (from inventoryApi.order), the form also asks how many of each part go on
 * that bike. The others stay in stock, and the customer does not pay for them.
 */
export default function PurchaseForm({ order: info, onClose, onSaved }) {
    const order = info?.order;
    const [vendors, setVendors] = useState([]);
    const [catalog, setCatalog] = useState([]);
    const [form, setForm] = useState({ vendorId: order?.vendorId || '', vendorName: '', billNo: '', purchaseDate: istToday(), vendorPaid: false, note: '' });
    const [lines, setLines] = useState(() => (info?.suggested?.length ? info.suggested.map((l) => ({ ...blank(), ...l, cost: l.cost ?? '' })) : [blank()]));
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const set = (patch) => setForm((f) => ({ ...f, ...patch }));

    useEffect(() => {
        Promise.all([inventoryApi.vendors(), inventoryApi.parts({ limit: 500 })])
            .then(([v, p]) => { setVendors(v); setCatalog(p.parts); })
            .catch((err) => setError(apiError(err, 'Could not load the vendors.')));
    }, []);
    const vendor = vendors.find((v) => v._id === form.vendorId);

    // The tie-up price is filled in for lines where nobody typed a price
    const priced = (line, forVendor = vendor) => {
        if (line.typedCost) return line;
        const cost = tieUpPrice({ part: partOfLine(catalog, line), vendor: forVendor, mrp: line.mrp });
        return cost === null ? (line.auto ? { ...line, cost: '', auto: false } : line) : { ...line, cost, auto: true };
    };
    const patch = (key, change) => setLines((list) => list.map((l) => (l.key === key ? priced({ ...l, ...change }) : l)));
    useEffect(() => {
        // prices from the vendor's own list for this order (already filled in) stay as they are
        setLines((list) => list.map((l) => (l.cost === '' || l.auto ? priced(l) : l)));
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [vendor?._id, catalog]);

    const totals = useMemo(() => lines.reduce((t, l) => {
        const q = Number(l.quantity) || 0, cost = Number(l.cost) || 0;
        return { cost: t.cost + q * cost, mrp: t.mrp + q * (Number(l.mrp) || cost) };
    }, { cost: 0, mrp: 0 }), [lines]);

    const save = async (e) => {
        e.preventDefault();
        setBusy(true); setError('');
        try {
            const { vendorId, vendorName, ...rest } = form;
            onSaved(await inventoryApi.buy({
                ...rest, ...(vendorId === OTHER ? { vendorName } : { vendorId }), orderId: order?._id,
                lines: lines.map(({ partId, name, quantity, mrp, cost, useQty }) => ({ partId, name, quantity, mrp, cost, ...(order && { useQty }) })),
            }));
        } catch (err) { setError(apiError(err, 'Could not save the purchase.')); setBusy(false); }
    };

    const small = `${field} mt-0 tabular-nums`;
    return (
        <Window
            width="md" onClose={busy ? undefined : onClose}
            title={order ? `Parts bought for order #${order.orderId}` : 'Record a purchase'}
            note={order ? `${order.brand} ${order.model || ''}. The customer pays only for the parts used on this bike. The rest goes into your stock.` : 'The parts go into your stock.'}
        >
            <form onSubmit={save} className="space-y-5">
                <div className="grid gap-4 sm:grid-cols-3">
                    <Field label="Vendor">
                        <select required value={form.vendorId} onChange={(e) => set({ vendorId: e.target.value })} className={field}>
                            <option value="" disabled>Choose the vendor</option>
                            {vendors.map((v) => <option key={v._id} value={v._id}>{v.name}{v.partsDiscount ? ` (${v.partsDiscount}% off MRP)` : ''}</option>)}
                            <option value={OTHER}>Another shop</option>
                        </select>
                    </Field>
                    {form.vendorId === OTHER && <Field label="Shop name"><input required value={form.vendorName} maxLength={120} onChange={(e) => set({ vendorName: e.target.value })} className={field} /></Field>}
                    <Field label="Date"><input type="date" required max={istToday()} value={form.purchaseDate} onChange={(e) => set({ purchaseDate: e.target.value })} className={field} /></Field>
                    <Field label="Vendor bill number"><input value={form.billNo} maxLength={60} onChange={(e) => set({ billNo: e.target.value })} className={field} /></Field>
                </div>

                <div className="space-y-3">
                    {lines.map((l, i) => {
                        const kept = Math.round(((Number(l.quantity) || 0) - (Number(l.useQty) || 0)) * 1000) / 1000;
                        const known = partOfLine(catalog, l);
                        const mrp = Number(l.mrp) || known?.sellPrice || 0;
                        const loss = mrp > 0 && Number(l.cost) > mrp;
                        return (
                            <div key={l.key} className="rounded-xl border border-black/10 p-3">
                                <div className="flex items-start gap-2">
                                    <PartNameInput
                                        value={l.name} partId={l.partId} showLink={false} bike={order} required aria-label={`Part ${i + 1}`} placeholder="Part name, for example Brake shoe" className={small}
                                        onChange={(name) => patch(l.key, { name, partId: null })}
                                        onPick={(p) => patch(l.key, { name: p.name, partId: p._id, mrp: p.sellPrice || l.mrp })}
                                    />
                                    {lines.length > 1 && <button type="button" onClick={() => setLines(lines.filter((x) => x.key !== l.key))} aria-label={`Remove part ${i + 1}`} className="rounded-lg p-2 text-red-600 hover:bg-red-50"><Trash2 size={16} /></button>}
                                </div>
                                <div className={`mt-3 grid grid-cols-2 gap-3 ${order ? 'sm:grid-cols-4' : 'sm:grid-cols-3'}`}>
                                    <Field label="Bought"><input type="number" required min="0.001" step="any" value={l.quantity} onChange={(e) => patch(l.key, { quantity: e.target.value })} className={field} /></Field>
                                    {order && <Field label="Used on this bike" hint={kept > 0 ? `${kept} stays in stock` : 'Not used? Enter 0'}><input type="number" required min="0" step="any" max={l.quantity} value={l.useQty} onChange={(e) => patch(l.key, { useQty: e.target.value })} className={field} /></Field>}
                                    <Field label="MRP of one" hint="Price for the customer"><input type="number" required={!known?.sellPrice} min="0" step="0.01" placeholder={known?.sellPrice ? String(known.sellPrice) : ''} value={l.mrp} onChange={(e) => patch(l.key, { mrp: e.target.value })} className={field} /></Field>
                                    <Field label="Our price for one" hint={l.auto && !l.typedCost ? 'From the vendor tie-up' : 'What you pay the vendor'}><input type="number" required min="0" step="0.01" value={l.cost} onChange={(e) => patch(l.key, { cost: e.target.value, typedCost: e.target.value !== '' })} className={field} /></Field>
                                </div>
                                {loss && <p role="status" className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">Our price is higher than the MRP. You lose {rupees(Number(l.cost) - mrp)} on each one. Please check both prices.</p>}
                            </div>
                        );
                    })}
                    <button type="button" onClick={() => setLines([...lines, blank()])} className={plainBtn}><Plus size={16} />Add another part</button>
                </div>

                <div className="flex flex-wrap items-end justify-between gap-4 border-t border-black/10 pt-4">
                    <label className="flex items-center gap-2 text-sm text-[#292929]"><input type="checkbox" checked={form.vendorPaid} onChange={(e) => set({ vendorPaid: e.target.checked })} className="h-4 w-4 accent-[#b8800f]" />Vendor is already paid</label>
                    <p className="text-right text-sm text-[#525252]">To pay the vendor <b className="ml-1 text-lg tabular-nums text-[#171717]">{rupees(totals.cost)}</b>{totals.mrp > totals.cost && <span className="block text-green-700">{rupees(totals.mrp - totals.cost)} less than the MRP</span>}</p>
                </div>
                <ErrorText>{error}</ErrorText>
                <div className="flex justify-end gap-2">
                    <button type="button" onClick={onClose} disabled={busy} className={plainBtn}>Cancel</button>
                    <button disabled={busy} className={primaryBtn}>{busy ? 'Saving…' : 'Save purchase'}</button>
                </div>
            </form>
        </Window>
    );
}
