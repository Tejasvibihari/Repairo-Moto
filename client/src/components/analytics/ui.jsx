import React, { useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, SlidersHorizontal } from 'lucide-react';

export const control = 'h-9 rounded-lg border border-black/10 bg-white px-3 text-sm text-[#292929] focus:outline-none focus-visible:ring-2 focus-visible:ring-primary';

export const Card = ({ title, note, actions, children, className = '' }) => (
    <section className={`min-w-0 rounded-2xl border border-black/[0.08] bg-white p-5 ${className}`}>
        {(title || actions) && (
            <header className="mb-4 flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                    <h2 className="text-base font-semibold text-[#171717]">{title}</h2>
                    {note && <p className="mt-0.5 text-sm text-[#666]">{note}</p>}
                </div>
                {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
            </header>
        )}
        {children}
    </section>
);

export const Segmented = ({ label, value, options, onChange }) => (
    <div role="group" aria-label={label} className="inline-flex h-9 rounded-lg bg-[#f0f0f0] p-1">
        {options.map((o) => (
            <button
                key={String(o.value)} type="button" aria-pressed={value === o.value} onClick={() => onChange(o.value)}
                className={`rounded-md px-3 text-sm transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary ${value === o.value ? 'bg-white font-medium text-[#171717] shadow-sm' : 'text-[#525252] hover:text-[#171717]'}`}
            >
                {o.label}
            </button>
        ))}
    </div>
);

export const Select = ({ label, value, onChange, options }) => (
    <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} className={`${control} max-w-full`}>
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
    </select>
);

/** "12% more than the period before". `change` is null when there is nothing to compare with. */
export const Change = ({ change }) => {
    if (change === undefined) return null;
    if (change === null) return <span className="text-sm text-[#666]">Nothing in the period before</span>;
    if (change === 0) return <span className="text-sm text-[#666]">Same as the period before</span>;
    const up = change > 0;
    const Icon = up ? ArrowUp : ArrowDown;
    return (
        <span className="inline-flex items-center gap-1 text-sm text-[#666]">
            <span className={`inline-flex items-center gap-0.5 font-medium tabular-nums ${up ? 'text-green-700' : 'text-red-700'}`}><Icon size={14} strokeWidth={2} />{Math.abs(change)}%</span>
            vs the period before
        </span>
    );
};

export const Stat = ({ label, value, children }) => (
    <div className="flex min-w-0 flex-col rounded-2xl border border-black/[0.08] bg-white p-5">
        <p className="text-sm text-[#525252]">{label}</p>
        <p className="mt-2 text-2xl font-semibold tabular-nums text-[#171717]">{value}</p>
        <div className="mt-1 text-sm text-[#666]">{children}</div>
    </div>
);

export const Legend = ({ series }) => (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-[#525252]">
        {series.map((s) => <li key={s.id} className="inline-flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-[3px]" style={{ background: s.color }} />{s.label}</li>)}
    </ul>
);

const PERIODS = [
    ['today', 'Today'], ['yesterday', 'Yesterday'], ['last7', 'Last 7 days'], ['week', 'This week'], ['last30', 'Last 30 days'],
    ['month', 'This month'], ['year', 'This year'], ['custom', 'Choose dates'],
].map(([value, label]) => ({ value, label }));

export const PeriodPicker = ({ value, onChange }) => (
    <>
        <Select label="Period" value={value.period} options={PERIODS} onChange={(period) => onChange({ period })} />
        {value.period === 'custom' && (
            <span className="inline-flex flex-wrap items-center gap-2 text-sm text-[#525252]">
                <input type="date" aria-label="From" value={value.from} max={value.to || undefined} onChange={(e) => onChange({ from: e.target.value })} className={control} />
                to
                <input type="date" aria-label="To" value={value.to} min={value.from || undefined} onChange={(e) => onChange({ to: e.target.value })} className={control} />
            </span>
        )}
    </>
);
export const periodReady = (v) => v.period !== 'custom' || Boolean(v.from && v.to);
export const STEPS = [{ value: '', label: 'Automatic steps' }, { value: 'day', label: 'By day' }, { value: 'week', label: 'By week' }, { value: 'month', label: 'By month' }];

/** Which blocks are on the page. Remembered on this device by the caller. */
export const Customise = ({ blocks, hidden, onChange }) => {
    const [open, setOpen] = useState(false);
    const box = useRef(null);
    useEffect(() => {
        if (!open) return undefined;
        const close = (e) => { if (e.key === 'Escape' || (e.type === 'pointerdown' && !box.current?.contains(e.target))) setOpen(false); };
        document.addEventListener('pointerdown', close);
        document.addEventListener('keydown', close);
        return () => { document.removeEventListener('pointerdown', close); document.removeEventListener('keydown', close); };
    }, [open]);
    return (
        <div ref={box} className="relative">
            <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className={`${control} inline-flex items-center gap-2 font-medium hover:bg-[#f7f7f7]`}><SlidersHorizontal size={16} strokeWidth={1.5} /> Customise</button>
            {open && (
                <div className="absolute right-0 z-20 mt-2 w-64 rounded-xl border border-black/10 bg-white p-2 shadow-lg">
                    <p className="px-2 pb-1 pt-1 text-sm text-[#666]">Show on this page</p>
                    {blocks.map((b) => (
                        <label key={b.id} className="flex cursor-pointer items-center gap-3 rounded-lg px-2 py-2 text-sm text-[#292929] hover:bg-[#f5f5f5]">
                            <input type="checkbox" className="h-4 w-4 accent-[#b8800f]" checked={!hidden.includes(b.id)} onChange={(e) => onChange(e.target.checked ? hidden.filter((h) => h !== b.id) : [...hidden, b.id])} />
                            {b.label}
                        </label>
                    ))}
                </div>
            )}
        </div>
    );
};

export const Empty = ({ children }) => <p className="py-8 text-center text-sm text-[#666]">{children}</p>;
