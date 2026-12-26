import React, { useCallback, useEffect, useRef, useState } from 'react';
import Dialog from '@mui/material/Dialog';
import { LoaderCircle, Search, X } from 'lucide-react';
import { effectiveUnitPrice, formatMoney, toNumber } from '../../service/manualInvoiceApi';
import { fetchServicesPage, formatDuration } from '../../service/serviceApi';
import { htmlToLine } from '../../utils/richText';
import PartNameInput from '../inventory/PartNameInput';

/**
 * Add / edit a single part or service line on a manual invoice.
 * `type` is either 'part' or 'service' and decides which name key the
 * saved object uses, so the payload matches the ManualInvoice schema.
 *
 * When adding a service, the saved services (Manage Services) are fetched
 * first and offered as checkboxes, so several can be added at once (each
 * becomes its own line, quantity 1, at its saved price). "Other" lets the
 * user type any service name instead.
 *
 * Services are defined per brand + model, so the server returns only the services of the
 * invoice's selected bike (`brandId` / `modelId`, picked in the Vehicle section), 10 at a
 * time; the next 10 load as the list is scrolled and the search box queries the server.
 * With no brand selected every saved service is listed (labelled with its brand and model).
 * Services ticked stay ticked while searching.
 */
const CATALOG_PAGE = 10;

export default function LineItemDialog({
    open, onClose, onSave, type = 'part', editItem = null, vehicle = null, brandId = '', modelId = '',
}) {
    const nameKey = type === 'part' ? 'partName' : 'serviceName';
    const label = type === 'part' ? 'Part' : 'Service';

    const [name, setName] = useState('');
    const [partId, setPartId] = useState(null);              // set when the part comes from the inventory
    const [quantity, setQuantity] = useState('1');
    const [price, setPrice] = useState('');
    const [discountPrice, setDiscountPrice] = useState('');
    const [discountType, setDiscountType] = useState('flat');
    const [error, setError] = useState('');

    // Service catalogue (only used when adding a new service line)
    const usesCatalog = type === 'service' && !editItem;
    const [catalog, setCatalog] = useState([]);              // services loaded so far
    const [catalogLoading, setCatalogLoading] = useState(false);
    const [catalogMore, setCatalogMore] = useState(false);   // loading the next page
    const [catalogError, setCatalogError] = useState('');
    const [selected, setSelected] = useState({});            // ticked services: id -> service
    const [search, setSearch] = useState('');
    const [debouncedSearch, setDebouncedSearch] = useState('');
    const [manual, setManual] = useState(false);             // "Other (enter manually)"
    const pageRef = useRef({ page: 0, hasMore: false, loadingMore: false, seq: 0 });

    useEffect(() => {
        const timer = setTimeout(() => setDebouncedSearch(search.trim()), 250);
        return () => clearTimeout(timer);
    }, [search]);

    // One page of saved services for the selected brand / model / search text.
    // more=false starts over from page 1; more=true appends the next page.
    const fetchCatalog = useCallback(async (more = false) => {
        const r = pageRef.current;
        if (more) {
            if (r.loadingMore || !r.hasMore) return;
            r.loadingMore = true;
            setCatalogMore(true);
        } else {
            r.seq += 1; r.page = 0; r.hasMore = false; r.loadingMore = false;
            setCatalogMore(false);
            setCatalogLoading(true);
        }
        const seq = r.seq;
        try {
            const page = more ? r.page + 1 : 1;
            const res = await fetchServicesPage({
                page, limit: CATALOG_PAGE, brandId, modelId, search: debouncedSearch,
            });
            if (seq !== r.seq) return; // a newer search / vehicle change superseded this request
            setCatalog((prev) => (more
                ? [...prev, ...res.services.filter((x) => !prev.some((p) => p._id === x._id))]
                : res.services));
            r.page = page;
            r.hasMore = res.hasMore;
            setCatalogError('');
            // nothing saved at all -> go straight to manual entry
            if (!more && !debouncedSearch && !brandId && res.services.length === 0) setManual(true);
        } catch {
            if (seq !== r.seq) return;
            if (more) {
                setCatalogError('Could not load more services. Scroll up and down to retry.');
            } else {
                setCatalog([]);
                setCatalogError('Could not load saved services. You can still enter one manually.');
                setSelected({});
                setManual(true);
            }
        } finally {
            if (more) { r.loadingMore = false; setCatalogMore(false); }
            else if (seq === r.seq) setCatalogLoading(false);
        }
    }, [brandId, modelId, debouncedSearch]);

    // First page when the dialog opens, and again whenever the brand / model / search changes.
    useEffect(() => {
        if (!open || !usesCatalog) return;
        fetchCatalog(false);
    }, [open, usesCatalog, fetchCatalog]);

    const onCatalogScroll = (event) => {
        const el = event.currentTarget;
        if (el.scrollTop + el.clientHeight >= el.scrollHeight - 60) fetchCatalog(true);
    };

    const bikeLabel = [vehicle?.brand, vehicle?.model || vehicle?.modelName].filter(Boolean).join(' ');
    const selectedServices = Object.values(selected);
    const multi = usesCatalog && selectedServices.length > 1;
    const showNameInput = !usesCatalog || manual;
    // quantity / price / discount are edited for one line at a time
    const showDetails = !usesCatalog || manual || selectedServices.length === 1;

    const toggleService = (svc) => {
        setError('');
        setManual(false);
        const next = { ...selected };
        if (next[svc._id]) delete next[svc._id]; else next[svc._id] = svc;
        setSelected(next);
        const picked = Object.values(next);
        if (picked.length === 1) {
            setName(picked[0].name || '');
            setPrice(String(picked[0].price ?? ''));
        } else {
            setName('');
            setPrice('');
        }
    };

    const toggleManual = () => {
        setError('');
        if (manual) {
            setManual(false);
        } else {
            // "Other" is used on its own, so clear the ticked services
            setManual(true);
            setSelected({});
        }
        setName('');
        setPrice('');
    };

    useEffect(() => {
        if (!open) return;
        if (editItem) {
            setName(editItem[nameKey] || '');
            setPartId(editItem.partId || null);
            setQuantity(String(editItem.quantity ?? 1));
            setPrice(String(editItem.price ?? ''));
            setDiscountPrice(editItem.discountPrice ? String(editItem.discountPrice) : '');
            setDiscountType(editItem.discountType || 'flat');
        } else {
            setName('');
            setPartId(null);
            setQuantity('1');
            setPrice('');
            setDiscountPrice('');
            setDiscountType('flat');
            setSelected({});
            setManual(false);
            setSearch('');
            setDebouncedSearch('');
        }
        setError('');
    }, [open, editItem, nameKey]);

    const draft = {
        quantity: toNumber(quantity),
        price: toNumber(price),
        discountPrice: toNumber(discountPrice),
        discountType,
    };
    const unit = effectiveUnitPrice(draft);
    const total = (toNumber(quantity) || 0) * unit;
    const showPreview = toNumber(price) > 0 && toNumber(quantity) > 0;

    const handleSave = () => {
        if (usesCatalog && !manual && selectedServices.length === 0) {
            setError('Please select at least one service, or choose "Other" to enter one manually.');
            return;
        }
        // Several saved services ticked -> add each as its own line (qty 1, saved price)
        if (multi) {
            selectedServices.forEach((svc) => {
                const unitPrice = toNumber(svc.price);
                onSave({
                    [nameKey]: svc.name,
                    quantity: 1,
                    price: unitPrice,
                    discountPrice: 0,
                    discountType: undefined,
                    effectivePrice: unitPrice,
                });
            });
            onClose();
            return;
        }
        if (!name.trim()) {
            setError(`Please enter a ${label.toLowerCase()} name.`);
            return;
        }
        if (toNumber(price) <= 0) {
            setError('Please enter a valid price.');
            return;
        }
        onSave({
            [nameKey]: name.trim(),
            ...(type === 'part' && { partId }),
            quantity: toNumber(quantity) || 1,
            price: toNumber(price),
            discountPrice: toNumber(discountPrice),
            discountType: toNumber(discountPrice) > 0 ? discountType : undefined,
            effectivePrice: unit,
        });
        onClose();
    };

    return (
        <Dialog open={open} onClose={onClose} maxWidth="sm" fullWidth>
            <div className="p-6">
                <div className="flex items-center justify-between mb-5">
                    <h3 className="text-lg font-semibold text-gray-800">
                        {editItem ? `Edit ${label}` : `Add ${label}`}
                    </h3>
                    <button onClick={onClose} className="p-1 rounded hover:bg-gray-100">
                        <X size={18} className="text-gray-500" />
                    </button>
                </div>

                <div className="space-y-4">
                    {usesCatalog && (
                        <div>
                            <label className="block text-sm text-gray-600 mb-1">
                                Select Services <span className="text-gray-400">(tick one or more)</span>
                            </label>
                            <div className="relative mb-2">
                                <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                                <input
                                    value={search}
                                    onChange={(event) => setSearch(event.target.value)}
                                    placeholder="Search services…"
                                    className="w-full rounded-lg border border-gray-300 py-2 pl-9 pr-9 text-sm focus:border-amber-500 focus:ring-amber-500"
                                />
                                {catalogLoading && (
                                    <LoaderCircle size={15} className="absolute right-3 top-1/2 -translate-y-1/2 animate-spin text-amber-500" />
                                )}
                            </div>
                            <div className="rounded-lg border border-gray-200">
                                <div onScroll={onCatalogScroll} className="max-h-60 overflow-y-auto divide-y divide-gray-100">
                                    {catalog.map((svc) => {
                                        const checked = Boolean(selected[svc._id]);
                                        return (
                                            <label
                                                key={svc._id}
                                                className={`flex cursor-pointer items-start gap-3 px-3 py-2.5 hover:bg-amber-50 ${checked ? 'bg-amber-50' : ''}`}
                                            >
                                                <input
                                                    type="checkbox"
                                                    checked={checked}
                                                    onChange={() => toggleService(svc)}
                                                    className="mt-1 h-4 w-4 accent-amber-500"
                                                />
                                                <span className="flex-1">
                                                    <span className="block text-sm font-medium text-gray-800">{svc.name}</span>
                                                    {!modelId && svc.brandName && (
                                                        <span className="block text-xs font-medium text-amber-700">{svc.brandName} {svc.modelName}</span>
                                                    )}
                                                    <span className="line-clamp-2 block text-xs text-gray-500">
                                                        {svc.description ? `${htmlToLine(svc.description)} · ` : ''}Approx. {formatDuration(svc.estimatedMinutes)}
                                                    </span>
                                                </span>
                                                <span className="text-sm font-semibold text-gray-800">₹{Number(svc.price).toLocaleString('en-IN')}</span>
                                            </label>
                                        );
                                    })}
                                    {catalogLoading && catalog.length === 0 && (
                                        <div className="flex items-center gap-2 px-3 py-3 text-sm text-gray-500">
                                            <LoaderCircle size={16} className="animate-spin text-amber-500" /> Loading services...
                                        </div>
                                    )}
                                    {!catalogLoading && catalog.length === 0 && (
                                        <p className="px-3 py-4 text-center text-sm text-gray-500">
                                            {debouncedSearch
                                                ? `No services match "${debouncedSearch}".`
                                                : brandId ? 'No saved services for this bike yet.' : 'No saved services yet.'}
                                        </p>
                                    )}
                                    {catalogMore && (
                                        <div className="flex justify-center py-3">
                                            <LoaderCircle size={16} className="animate-spin text-amber-500" />
                                        </div>
                                    )}
                                </div>
                                <label className={`flex cursor-pointer items-start gap-3 border-t border-gray-200 px-3 py-2.5 hover:bg-amber-50 ${manual ? 'bg-amber-50' : ''}`}>
                                    <input
                                        type="checkbox"
                                        checked={manual}
                                        onChange={toggleManual}
                                        className="mt-1 h-4 w-4 accent-amber-500"
                                    />
                                    <span className="flex-1">
                                        <span className="block text-sm font-medium text-gray-800">Other (enter manually)</span>
                                        <span className="block text-xs text-gray-500">Type your own service name and price</span>
                                    </span>
                                </label>
                            </div>
                            {multi && (
                                <div className="mt-2 rounded-lg border border-amber-100 bg-amber-50 p-3 text-sm">
                                    <div className="flex justify-between font-semibold text-gray-800">
                                        <span>{selectedServices.length} services selected</span>
                                        <span>{formatMoney(selectedServices.reduce((sum, svc) => sum + toNumber(svc.price), 0))}</span>
                                    </div>
                                    <p className="mt-1 text-xs text-gray-500">
                                        Each is added as a separate line (quantity 1). Edit a line afterwards to change its quantity or add a discount.
                                    </p>
                                </div>
                            )}
                            <p className="mt-1 text-xs text-gray-500">
                                {brandId
                                    ? `Showing services for ${bikeLabel}. Scroll down to load more.`
                                    : 'Choose a brand and model in the Vehicle section to see only that bike\'s services. Scroll down to load more.'}
                            </p>
                            {catalogError && <p className="mt-1 text-xs text-amber-700">{catalogError}</p>}
                        </div>
                    )}

                    {showNameInput && (
                        <div>
                            <label className="block text-sm text-gray-600 mb-1">{label} Name</label>
                            {type === 'part' ? (
                                <PartNameInput
                                    value={name}
                                    partId={partId}
                                    bike={{ brand: vehicle?.brand, model: vehicle?.model || vehicle?.modelName }}
                                    onChange={(text) => { setName(text); setPartId(null); }}
                                    onPick={(p) => { setName(p.name); setPartId(p._id); if (p.sellPrice) setPrice(String(p.sellPrice)); }}
                                    placeholder="e.g. Brake Pad Set"
                                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-amber-500 focus:border-amber-500"
                                />
                            ) : (
                                <input
                                    value={name}
                                    onChange={(e) => setName(e.target.value)}
                                    placeholder="e.g. General Service"
                                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-amber-500 focus:border-amber-500"
                                />
                            )}
                        </div>
                    )}

                    {showDetails && (<>
                    <div className="grid grid-cols-2 gap-4">
                        <div>
                            <label className="block text-sm text-gray-600 mb-1">Quantity</label>
                            <input
                                type="number"
                                min="1"
                                value={quantity}
                                onChange={(e) => setQuantity(e.target.value)}
                                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-amber-500 focus:border-amber-500"
                            />
                        </div>
                        <div>
                            <label className="block text-sm text-gray-600 mb-1">Unit Price (₹)</label>
                            <input
                                type="number"
                                min="0"
                                value={price}
                                onChange={(e) => setPrice(e.target.value)}
                                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-amber-500 focus:border-amber-500"
                            />
                        </div>
                    </div>

                    <div className="grid grid-cols-2 gap-4">
                        <div>
                            <label className="block text-sm text-gray-600 mb-1">Discount (optional)</label>
                            <input
                                type="number"
                                min="0"
                                value={discountPrice}
                                onChange={(e) => setDiscountPrice(e.target.value)}
                                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-amber-500 focus:border-amber-500"
                            />
                        </div>
                        <div>
                            <label className="block text-sm text-gray-600 mb-1">Discount Type</label>
                            <div className="flex gap-2">
                                {['flat', 'percent'].map((opt) => (
                                    <button
                                        key={opt}
                                        type="button"
                                        onClick={() => setDiscountType(opt)}
                                        className={`flex-1 py-2 rounded-lg text-sm font-medium border transition ${discountType === opt
                                            ? 'bg-amber-500 text-white border-amber-500'
                                            : 'bg-white text-gray-600 border-gray-300 hover:border-amber-300'
                                            }`}
                                    >
                                        {opt === 'flat' ? '₹ Flat' : '% Percent'}
                                    </button>
                                ))}
                            </div>
                        </div>
                    </div>

                    {showPreview && (
                        <div className="bg-amber-50 border border-amber-100 rounded-lg p-3 text-sm">
                            <div className="flex justify-between text-gray-600">
                                <span>Effective unit price</span>
                                <span>{formatMoney(unit)}</span>
                            </div>
                            <div className="flex justify-between font-semibold text-gray-800 mt-1">
                                <span>Line total</span>
                                <span>{formatMoney(total)}</span>
                            </div>
                        </div>
                    )}
                    </>)}

                    {error && <p className="text-sm text-red-600">{error}</p>}
                </div>

                <div className="flex justify-end gap-3 mt-6">
                    <button
                        onClick={onClose}
                        className="px-5 py-2 rounded-lg border border-gray-300 text-gray-600 hover:bg-gray-50"
                    >
                        Cancel
                    </button>
                    <button
                        onClick={handleSave}
                        className="px-5 py-2 rounded-lg bg-amber-500 hover:bg-amber-600 text-white font-medium"
                    >
                        {editItem ? 'Save Changes' : multi ? `Add ${selectedServices.length} Services` : `Add ${label}`}
                    </button>
                </div>
            </div>
        </Dialog>
    );
}
