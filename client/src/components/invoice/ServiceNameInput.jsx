import React, { useEffect, useRef, useState } from 'react';
import Popper from '@mui/material/Popper';
import { fetchServicesPage } from '../../service/serviceApi';
import { rupees } from '../inventory/ui';

/** A service name that can be typed, or chosen from Manage Services (prices of this bike). */
export default function ServiceNameInput({ value, bike, onChange, onPick, className }) {
    const box = useRef(null);
    const [open, setOpen] = useState(false);
    const [services, setServices] = useState([]);
    const { brand, model } = bike || {};
    useEffect(() => {
        if (!open) return undefined;
        let live = true;
        const timer = setTimeout(() => {
            fetchServicesPage({ limit: 20, brand, model, search: value?.trim() })
                .then((r) => { if (live) setServices(r.services); })
                .catch(() => { if (live) setServices([]); });   // typing by hand still works
        }, 200);
        return () => { live = false; clearTimeout(timer); };
    }, [open, value, brand, model]);
    return (
        <div ref={box}>
            <input
                type="text" value={value} placeholder="Service or labour" className={className} autoComplete="off"
                role="combobox" aria-expanded={open && services.length > 0} aria-autocomplete="list"
                onChange={(e) => { onChange(e.target.value); setOpen(true); }} onFocus={() => setOpen(true)} onBlur={() => setOpen(false)}
            />
            <Popper open={open && services.length > 0} anchorEl={box.current} placement="bottom-start" style={{ zIndex: 1500 }}>
                <ul role="listbox" aria-label="Saved services" className="mt-1 max-h-72 w-80 max-w-[92vw] overflow-auto rounded-xl border border-black/10 bg-white p-1 text-left shadow-lg">
                    {services.map((s) => (
                        // mousedown, not click: the input would lose focus first and close the list
                        <li key={s._id} role="option" aria-selected={false} onMouseDown={(e) => { e.preventDefault(); onPick(s); setOpen(false); }} className="flex cursor-pointer items-start justify-between gap-3 rounded-lg px-3 py-2 text-sm hover:bg-[#f5f5f5]">
                            <span className="min-w-0"><span className="block text-[#171717]">{s.name}</span><span className="block text-xs text-[#666]">{[s.brandName, s.modelName].filter(Boolean).join(' ')}</span></span>
                            <span className="shrink-0 font-medium tabular-nums">{rupees(s.price)}</span>
                        </li>
                    ))}
                </ul>
            </Popper>
        </div>
    );
}
