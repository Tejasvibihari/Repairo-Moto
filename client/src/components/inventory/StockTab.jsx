import React, { useCallback, useEffect, useState } from 'react';
import { ClipboardCheck, Download, History, Pencil, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { inventoryApi, bikesText } from '../../service/inventoryApi';
import { fetchBrands } from '../../service/serviceApi';
import { apiError } from '../../service/adminOperationsApi';
import ConfirmationModal from '../ui/ConfirmationModal';
import { Select, Stat, control } from '../analytics/ui';
import { CountForm, PartForm, PartHistory } from './PartForms';
import { ErrorText, Pager, plainBtn, primaryBtn, rupees, td, th } from './ui';

const STATUS = [['all', 'All parts'], ['in', 'In stock'], ['low', 'Running low'], ['out', 'Out of stock'], ['removed', 'Deleted']].map(([value, label]) => ({ value, label }));

const exportExcel = async (params) => {
    const rows = [];
    for (let page = 1, pages = 1; page <= pages; page += 1) {
        const r = await inventoryApi.parts({ ...params, page, limit: 500 });
        rows.push(...r.parts); pages = r.pagination.pages;
    }
    const [XLSX, { saveAs }] = await Promise.all([import('xlsx'), import('file-saver')]);
    const sheet = XLSX.utils.json_to_sheet(rows.map((p) => ({
        Part: p.name, 'Part number': p.partNumber, Category: p.category, Bikes: bikesText(p.fits), Shelf: p.location, 'In stock': p.quantity, Unit: p.unit, 'Selling price': p.sellPrice,
        ...(p.stockValue !== undefined && { 'Average cost': p.avgCost, 'Stock value at cost': p.stockValue }),
    })));
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(book, sheet, 'Stock');
    saveAs(new Blob([XLSX.write(book, { bookType: 'xlsx', type: 'array' })]), 'parts-stock.xlsx');
};

export default function StockTab({ canManage, version, onDone }) {
    const [query, setQuery] = useState({ q: '', status: 'all', brand: '', page: 1 });
    const [typed, setTyped] = useState('');
    const [data, setData] = useState(null);
    const [brands, setBrands] = useState([]);
    const [open, setOpen] = useState(null);   // { form: 'edit' | 'count' | 'history' | 'remove', part }
    const [error, setError] = useState('');

    const [vendors, setVendors] = useState([]);
    useEffect(() => { if (canManage) inventoryApi.vendors().then(setVendors).catch(() => setVendors([])); }, [canManage]);
    useEffect(() => { fetchBrands().then(setBrands).catch(() => setBrands([])); }, []);
    useEffect(() => {
        const t = setTimeout(() => setQuery((s) => (s.q === typed.trim() ? s : { ...s, q: typed.trim(), page: 1 })), 300);
        return () => clearTimeout(t);
    }, [typed]);
    const load = useCallback(async () => {
        try { setData(await inventoryApi.parts(query)); setError(''); } catch (err) { setError(apiError(err, 'Could not load the stock.')); }
    }, [query]);
    useEffect(() => { load(); }, [load, version]);

    const done = (r) => { setOpen(null); onDone(r.message); };
    const act = async (action) => { setOpen(null); try { onDone((await action()).message); } catch (err) { setError(apiError(err, 'Could not save.')); } };
    const s = data?.summary;
    const seesCost = s?.value !== undefined;
    const filter = (patch) => setQuery({ ...query, ...patch, page: 1 });

    return (
        <div className="space-y-5">
            {s && (
                <div className={`grid gap-4 sm:grid-cols-2 ${seesCost ? 'xl:grid-cols-4' : 'xl:grid-cols-3'}`}>
                    <Stat label="Parts in stock" value={s.units}>{s.items} different parts</Stat>
                    <Stat label="Running low" value={s.low}>At or below your warning level</Stat>
                    {seesCost && <Stat label="Stock value at cost" value={rupees(s.value)}>What you paid for it</Stat>}
                    <Stat label="Stock value at MRP" value={rupees(s.sellValue)}>What customers would pay</Stat>
                </div>
            )}
            <div className="flex flex-wrap items-center gap-2">
                <input type="search" aria-label="Search parts" placeholder="Search by name, number, category or shelf" value={typed} onChange={(e) => setTyped(e.target.value)} className={`${control} min-w-64 flex-1`} />
                <Select label="Show" value={query.status} options={STATUS} onChange={(status) => filter({ status })} />
                <Select label="Bike" value={query.brand} options={[{ value: '', label: 'Every bike' }, ...brands.map((b) => ({ value: b.brandName, label: `Fits ${b.brandName}` }))]} onChange={(brand) => filter({ brand })} />
                <button type="button" onClick={() => exportExcel(query).catch((err) => setError(apiError(err, 'Could not make the Excel file.')))} className={plainBtn}><Download size={16} />Excel</button>
                {canManage && <button type="button" onClick={() => setOpen({ form: 'edit', part: null })} className={plainBtn}><Plus size={16} />Add a part</button>}
            </div>
            <ErrorText>{error}</ErrorText>
            {!data && !error && <p className="py-12 text-center text-sm text-[#666]">Loading the stock…</p>}
            {data?.parts.length === 0 && (
                <div className="rounded-2xl border border-black/[0.08] bg-white px-6 py-12 text-center">
                    <p className="font-medium text-[#171717]">{query.q || query.brand || query.status !== 'all' ? 'No part matches your search.' : 'No parts yet'}</p>
                    {!query.q && !query.brand && query.status === 'all' && canManage && <><p className="mx-auto mt-1 max-w-md text-sm text-[#666]">Add the parts you already have on the shelf. Parts you buy from a vendor are added when you record the purchase.</p><button type="button" onClick={() => setOpen({ form: 'edit', part: null })} className={`${primaryBtn} mt-4`}><Plus size={16} />Add the first part</button></>}
                </div>
            )}
            {data?.parts.length > 0 && (
                <div className="relative overflow-x-auto rounded-2xl border border-black/[0.08] bg-white">
                    <table className="w-full min-w-[940px] text-sm">
                        <thead className="bg-[#f7f7f7] text-[#525252]"><tr><th className={th}>Part</th><th className={th}>Fits</th><th className={th}>Shelf</th><th className={`${th} text-right`}>In stock</th><th className={`${th} text-right`}>MRP</th>{seesCost && <><th className={`${th} text-right`}>Average price paid</th><th className={`${th} text-right`}>Agreed vendor price</th></>}<th className={th}><span className="sr-only">Actions</span></th></tr></thead>
                        <tbody className="divide-y divide-black/[0.06]">
                            {data.parts.map((p) => {
                                const low = p.minStock > 0 && p.quantity <= p.minStock;
                                const buttons = [
                                    ['History', <History size={16} />, () => setOpen({ form: 'history', part: p })],
                                    ...(canManage && p.isActive ? [['Correct stock', <ClipboardCheck size={16} />, () => setOpen({ form: 'count', part: p })], ['Edit', <Pencil size={16} />, () => setOpen({ form: 'edit', part: p })]] : []),
                                    ...(canManage && p.isActive ? [['Delete', <Trash2 size={16} />, () => setOpen({ form: 'remove', part: p })]] : []),
                                    ...(canManage && !p.isActive ? [['Bring back', <RotateCcw size={16} />, () => act(() => inventoryApi.savePart(p._id, { isActive: true }))]] : []),
                                ];
                                return (
                                    <tr key={p._id}>
                                        <td className={td}><p className="font-medium text-[#171717]">{p.name}</p><p className="text-[#666]">{[p.partNumber, p.category].filter(Boolean).join(', ')}</p></td>
                                        <td className={`${td} max-w-56 text-[#525252]`}>{bikesText(p.fits)}</td>
                                        <td className={`${td} text-[#525252]`}>{p.location || '-'}</td>
                                        <td className={`${td} text-right tabular-nums`}><span className="font-semibold">{p.quantity}</span> {p.unit}{(!p.quantity || low) && <span className={`block text-xs font-medium ${p.quantity ? 'text-amber-800' : 'text-red-700'}`}>{p.quantity ? 'Running low' : 'Out of stock'}</span>}</td>
                                        <td className={`${td} text-right tabular-nums`}>{rupees(p.sellPrice)}</td>
                                        {seesCost && <><td className={`${td} text-right tabular-nums`}>{rupees(p.avgCost)}</td><td className={`${td} text-right tabular-nums`}>{p.vendorRates?.length ? p.vendorRates.map((r) => <span key={r.vendorId} className="block">{rupees(r.price)}<span className="block text-xs text-[#666]">{vendors.find((v) => v._id === r.vendorId)?.name}</span></span>) : '-'}</td></>}
                                        <td className={`${td} whitespace-nowrap text-right`}>{buttons.map(([label, icon, onClick]) => <button key={label} type="button" title={label} aria-label={`${label}: ${p.name}`} onClick={onClick} className="rounded-lg p-2 text-[#525252] hover:bg-[#f0f0f0]">{icon}</button>)}</td>
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                </div>
            )}
            {data && <Pager page={query.page} pages={data.pagination.pages} onChange={(page) => setQuery({ ...query, page })} />}
            {open?.form === 'edit' && <PartForm part={open.part} onClose={() => setOpen(null)} onSaved={done} />}
            {open?.form === 'count' && <CountForm part={open.part} onClose={() => setOpen(null)} onSaved={done} />}
            {open?.form === 'history' && <PartHistory part={open.part} onClose={() => setOpen(null)} />}
            <ConfirmationModal isOpen={open?.form === 'remove'} title="Delete this part?" message={`${open?.part?.quantity ? `${open.part.quantity} ${open.part.unit} of ${open.part.name} are still in stock${open.part.stockValue !== undefined ? `, worth ${rupees(open.part.stockValue)}` : ""}. They are written off and shown apart in the profit report. ` : `${open?.part?.name} leaves the stock list. `}Old bills and reports keep it.`} confirmText={open?.part?.quantity ? "Write off and delete" : "Delete"} cancelText="Keep it" isDangerous onCancel={() => setOpen(null)} onConfirm={() => act(() => inventoryApi.removePart(open.part._id, open.part.quantity > 0))} />
        </div>
    );
}
