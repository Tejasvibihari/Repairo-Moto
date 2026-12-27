import React, { useCallback, useEffect, useState } from 'react';
import { Plus, ShoppingBag, Trash2, Package } from 'lucide-react';
import axiosClient from '../../service/axiosClient';
import { inventoryApi } from '../../service/inventoryApi';
import { apiError } from '../../service/adminOperationsApi';
import useAccess from '../../hooks/useAccess';
import PartNameInput from './PartNameInput';
import PurchaseForm from './PurchaseForm';
import { ErrorText, plainBtn, primaryBtn, rupees } from './ui';

const CLOSED = ['Invoice Generated', 'Completed', 'Cancelled'];
const input = 'w-full rounded-lg border border-black/15 bg-white px-3 py-2 text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-primary';

/** Parts of one order: what the customer pays for, what was bought for it, and what stayed in stock. */
export default function OrderPartsCard({ order, onChanged }) {
    const { can } = useAccess();
    const canEdit = can('orders.manage') && !CLOSED.includes(order.status);
    const canSee = can('inventory.view');
    const canBuy = can('inventory.manage') && order.status !== 'Cancelled';
    const [info, setInfo] = useState(null);
    const [draft, setDraft] = useState(null);   // the list while it is being edited
    const [buying, setBuying] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [notice, setNotice] = useState('');
    const bike = { brand: order.selectedBrand, model: /^other$/i.test(order.selectedModel || '') ? order.modelName : order.selectedModel };

    const load = useCallback(async () => {
        if (!canSee || !order._id) return;
        try { setInfo(await inventoryApi.order(order._id)); } catch (err) { setError(apiError(err, 'Could not load the stock of this order.')); }
    }, [canSee, order._id]);
    useEffect(() => { load(); }, [load, order.partsUsed]);

    const patch = (i, change) => setDraft((d) => d.map((l, x) => (x === i ? { ...l, ...change } : l)));
    const save = async () => {
        setBusy(true); setError(''); setNotice('');
        try {
            await axiosClient.put(`/api/admin/order/bookings/${order._id}/update-parts`, {
                partsUsed: draft.filter((l) => l.partName.trim()).map((l) => ({ ...l, partId: l.partId || null, quantity: Number(l.quantity) || 1, price: Number(l.price) || 0 })),
            });
            setDraft(null); onChanged();
        } catch (err) { setError(apiError(err, 'The parts could not be saved.')); } finally { setBusy(false); }
    };

    const kept = info?.parts?.filter((p) => p.kept > 0) || [];
    return (
        <div className="rounded-xl bg-gray-50 p-5">
            <h3 className="mb-4 flex items-center gap-2 text-sm font-semibold text-gray-700"><Package size={18} />Parts for this bike</h3>
            {draft ? (
                <div className="space-y-3">
                    {draft.map((l, i) => (
                        <div key={i} className="grid grid-cols-[minmax(0,1fr)_4.5rem_6rem_auto] items-start gap-2">
                            <PartNameInput value={l.partName} partId={l.partId} bike={bike} aria-label={`Part ${i + 1}`} className={input}
                                onChange={(partName) => patch(i, { partName, partId: null })}
                                onPick={(p) => patch(i, { partName: p.name, partId: p._id, price: p.sellPrice })} />
                            <input type="number" min="1" aria-label={`Quantity of part ${i + 1}`} value={l.quantity} onChange={(e) => patch(i, { quantity: e.target.value })} className={input} />
                            <input type="number" min="0" step="0.01" aria-label={`Price of part ${i + 1}`} value={l.price} onChange={(e) => patch(i, { price: e.target.value })} className={input} />
                            <button type="button" onClick={() => setDraft(draft.filter((_, x) => x !== i))} aria-label={`Remove part ${i + 1}`} className="rounded-lg p-2.5 text-red-600 hover:bg-red-50"><Trash2 size={16} /></button>
                        </div>
                    ))}
                    <div className="flex flex-wrap gap-2">
                        <button type="button" onClick={() => setDraft([...draft, { partName: '', partId: null, quantity: 1, price: '' }])} className={plainBtn}><Plus size={16} />Add a part</button>
                        <span className="flex-1" />
                        <button type="button" onClick={() => { setDraft(null); setError(''); }} className={plainBtn}>Cancel</button>
                        <button type="button" onClick={save} disabled={busy} className={primaryBtn}>{busy ? 'Saving…' : 'Save parts'}</button>
                    </div>
                    <p className="text-xs text-gray-600">A part you remove goes back into stock.</p>
                </div>
            ) : (
                <>
                    {order.partsUsed?.length ? (
                        <ul className="space-y-2">
                            {order.partsUsed.map((p, i) => (
                                <li key={p._id || i} className="flex items-center justify-between gap-3 rounded-lg border bg-white p-2.5 text-sm">
                                    <span className="min-w-0"><span className="font-medium text-gray-900">{p.partName}</span><span className={`block text-xs ${p.partId ? 'text-green-700' : 'text-gray-600'}`}>{p.partId ? 'From stock' : 'Not from stock'}</span></span>
                                    <span className="shrink-0 tabular-nums text-gray-700">{p.quantity} × {rupees(p.price)}</span>
                                </li>
                            ))}
                        </ul>
                    ) : <p className="py-4 text-center text-sm text-gray-600">No parts on this order yet.</p>}
                    <div className="mt-4 flex flex-wrap gap-2">
                        {canEdit && <button type="button" onClick={() => { setNotice(''); setDraft(order.partsUsed?.length ? order.partsUsed.map((p) => ({ ...p })) : [{ partName: '', partId: null, quantity: 1, price: '' }]); }} className={plainBtn}>{order.partsUsed?.length ? 'Change parts' : 'Add parts from stock'}</button>}
                        {canBuy && <button type="button" disabled={!info} onClick={() => { setNotice(''); setBuying(true); }} className={primaryBtn}><ShoppingBag size={16} />Record parts bought</button>}
                    </div>
                </>
            )}
            <div className="mt-3 space-y-2">
                <ErrorText>{error}</ErrorText>
                {notice && <p role="status" className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">{notice}</p>}
            </div>
            {info?.parts?.length > 0 && (
                <div className="mt-4 border-t border-black/10 pt-4 text-sm text-gray-700">
                    <p className="font-medium text-gray-900">Where the parts came from</p>
                    <ul className="mt-1 divide-y divide-black/[0.06]">
                        {info.parts.map((p) => (
                            <li key={p.partId} className="flex justify-between gap-3 py-2">
                                <span className="min-w-0"><span className="font-medium text-gray-900">{p.name}</span><span className="block text-xs text-gray-600">{[p.bought > 0 && `${p.bought} bought for this order`, p.fromStock > 0 && `${p.fromStock} from your stock`, p.kept > 0 && `${p.kept} not used, now in stock`].filter(Boolean).join(', ')}</span></span>
                                {p.cost !== undefined && p.used > 0 && <span className="shrink-0 text-right tabular-nums">{rupees(p.cost)}<span className="block text-xs text-gray-600">cost of {p.used} used</span></span>}
                            </li>
                        ))}
                    </ul>
                </div>
            )}
            {info?.purchases?.length > 0 && (
                <div className="mt-4 border-t border-black/10 pt-4 text-sm text-gray-700">
                    <p className="font-medium text-gray-900">Purchases for this order</p>
                    <ul className="mt-1 space-y-1">{info.purchases.map((p) => <li key={p._id} className="flex justify-between gap-3"><span>{p.number}, {p.vendorName}</span>{p.total !== undefined && <span className="tabular-nums">{rupees(p.total)}</span>}</li>)}</ul>
                    {kept.length > 0 && <p className="mt-2">Not used, now in your stock: {kept.map((p) => `${p.name} (${p.kept})`).join(', ')}</p>}
                </div>
            )}
            {info?.money && info.money.sales > 0 && (
                <dl className="mt-4 grid grid-cols-3 gap-3 border-t border-black/10 pt-4 text-sm">
                    {[['Customer pays for parts', info.money.sales], ['Parts cost', info.money.cost], [info.money.final ? 'Profit' : 'Expected profit', info.money.profit]].map(([label, value]) => <div key={label}><dt className="text-gray-600">{label}</dt><dd className={`font-semibold tabular-nums ${value < 0 ? 'text-red-700' : 'text-gray-900'}`}>{rupees(value)}</dd></div>)}
                    {info.money.discount > 0 && <p className="col-span-3 text-gray-600">{rupees(info.money.discount)} discount on the whole bill is not taken off here.</p>}
                </dl>
            )}
            {buying && <PurchaseForm order={info} onClose={() => setBuying(false)} onSaved={(r) => { setBuying(false); setNotice(r.warning || r.message); onChanged(); load(); }} />}
        </div>
    );
}
