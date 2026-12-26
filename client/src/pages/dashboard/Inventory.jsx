import React, { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ShoppingBag } from 'lucide-react';
import useAccess from '../../hooks/useAccess';
import AlertSnackBar from '../../components/ui/AlertSnackBar';
import StockTab from '../../components/inventory/StockTab';
import { PurchasesTab, VendorsTab } from '../../components/inventory/PurchasesTab';
import ProfitTab from '../../components/inventory/ProfitTab';
import PurchaseForm from '../../components/inventory/PurchaseForm';
import { primaryBtn } from '../../components/inventory/ui';

/** Parts inventory: what is in stock, what was bought, vendor discounts and the profit on parts. */
export default function Inventory() {
    const { can } = useAccess();
    const canManage = can('inventory.manage');
    const [params, setParams] = useSearchParams();
    const [buying, setBuying] = useState(false);
    const [version, setVersion] = useState(0);   // goes up after every change, so the open tab loads again
    const [toast, setToast] = useState('');

    const tabs = [
        { id: 'stock', label: 'Stock', Page: StockTab, show: true },
        { id: 'purchases', label: 'Purchases', Page: PurchasesTab, show: canManage },
        { id: 'vendors', label: 'Vendor discounts', Page: VendorsTab, show: canManage },
        { id: 'profit', label: 'Profit', Page: ProfitTab, show: can('inventory.profit') },
    ].filter((t) => t.show);
    const tab = tabs.find((t) => t.id === params.get('tab')) || tabs[0];
    const done = (message) => { setToast(message); setVersion((v) => v + 1); };

    return (
        <div className="space-y-5 p-4 sm:p-6">
            <div className="flex flex-wrap items-end justify-between gap-4">
                <h1 className="text-2xl font-semibold text-[#171717]">Parts inventory</h1>
                {canManage && <button type="button" onClick={() => setBuying(true)} className={primaryBtn}><ShoppingBag size={16} />Record a purchase</button>}
            </div>
            {tabs.length > 1 && (
                <nav aria-label="Inventory" className="flex gap-6 overflow-x-auto border-b border-black/10">
                    {tabs.map((t) => <button key={t.id} type="button" aria-current={t.id === tab.id ? 'page' : undefined} onClick={() => setParams({ tab: t.id }, { replace: true })} className={`-mb-px whitespace-nowrap border-b-2 px-0.5 pb-3 text-sm font-medium ${t.id === tab.id ? 'border-primary text-[#171717]' : 'border-transparent text-[#666] hover:text-[#171717]'}`}>{t.label}</button>)}
                </nav>
            )}
            <tab.Page canManage={canManage} version={version} onDone={done} />
            {buying && <PurchaseForm onClose={() => setBuying(false)} onSaved={(r) => { setBuying(false); done(r.message); }} />}
            <AlertSnackBar open={Boolean(toast)} message={toast} onClose={() => setToast('')} />
        </div>
    );
}
