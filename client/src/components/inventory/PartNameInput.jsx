import React, { useEffect, useRef, useState } from 'react';
import Popper from '@mui/material/Popper';
import { Package } from 'lucide-react';
import { inventoryApi } from '../../service/inventoryApi';
import { rupees } from './ui';

/**
 * A part name that can be typed, or chosen from the inventory while typing.
 * `onChange(name)` = typed by hand; `onPick(part)` = chosen from stock. The parent keeps the part's id as
 * `partId` on its line and clears it in onChange, so a hand-typed part never takes something out of stock.
 */
export default function PartNameInput({ value, partId, onChange, onPick, bike, className, placeholder = 'Part name', showLink = true, ...input }) {
    const box = useRef(null);
    const [open, setOpen] = useState(false);
    const [parts, setParts] = useState([]);
    const [active, setActive] = useState(-1);
    const { brand, model } = bike || {};

    useEffect(() => {
        if (!open) return undefined;
        let live = true;
        const timer = setTimeout(() => {
            inventoryApi.pick({ q: partId ? '' : value?.trim(), brand, model })
                .then((list) => { if (live) { setParts(list); setActive(-1); } })
                .catch(() => { if (live) setParts([]); });   // typing by hand still works
        }, 200);
        return () => { live = false; clearTimeout(timer); };
    }, [open, value, partId, brand, model]);

    const choose = (part) => { onPick(part); setOpen(false); };
    const keys = (e) => {
        if (!open || !parts.length) return;
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault();
            setActive((a) => (a + (e.key === 'ArrowDown' ? 1 : -1) + parts.length) % parts.length);
        } else if (e.key === 'Enter' && active >= 0) { e.preventDefault(); choose(parts[active]); }
        else if (e.key === 'Escape') { e.stopPropagation(); setOpen(false); }
    };

    return (
        <div ref={box} className="min-w-0 flex-1">
            <input
                {...input} type="text" value={value} placeholder={placeholder} className={className} autoComplete="off"
                role="combobox" aria-expanded={open && parts.length > 0} aria-autocomplete="list"
                onChange={(e) => { onChange(e.target.value); setOpen(true); }}
                onFocus={() => setOpen(true)} onBlur={() => setOpen(false)} onKeyDown={keys}
            />
            {showLink && partId && <p className="mt-1 flex items-center gap-1 text-xs font-medium text-green-700"><Package size={12} />From stock</p>}
            <Popper open={open && parts.length > 0} anchorEl={box.current} placement="bottom-start" style={{ zIndex: 1500 }}>
                <ul role="listbox" aria-label="Parts in stock" className="mt-1 max-h-72 w-80 max-w-[92vw] overflow-auto rounded-xl border border-black/10 bg-white p-1 text-left shadow-lg">
                    {parts.map((p, i) => (
                        // mousedown, not click: the input would lose focus first and close the list
                        <li key={p._id} role="option" aria-selected={i === active} onMouseDown={(e) => { e.preventDefault(); choose(p); }}
                            className={`flex cursor-pointer items-start justify-between gap-3 rounded-lg px-3 py-2 text-sm hover:bg-[#f5f5f5] ${i === active ? 'bg-[#f5f5f5]' : ''}`}>
                            <span className="min-w-0"><span className="block text-[#171717]">{p.name}</span><span className="block text-xs text-[#666]">{[p.partNumber, p.location, brand && !p.fitsBike && 'For another bike'].filter(Boolean).join(', ')}</span></span>
                            <span className="shrink-0 text-right"><span className={`block font-medium tabular-nums ${p.quantity ? 'text-green-700' : 'text-red-700'}`}>{p.quantity ? `${p.quantity} in stock` : 'Out of stock'}</span><span className="block text-xs tabular-nums text-[#666]">{rupees(p.sellPrice)}</span></span>
                        </li>
                    ))}
                </ul>
            </Popper>
        </div>
    );
}
