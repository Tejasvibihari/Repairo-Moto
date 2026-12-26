import React, { useId } from 'react';
import Dialog from '@mui/material/Dialog';
import { X } from 'lucide-react';

export const field = 'mt-1 w-full rounded-lg border border-black/15 bg-white px-3 py-2 text-sm font-normal text-[#292929] focus:outline-none focus-visible:ring-2 focus-visible:ring-primary';
export const primaryBtn = 'inline-flex items-center justify-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-secondary hover:brightness-95 disabled:opacity-60';
export const plainBtn = 'inline-flex items-center justify-center gap-2 rounded-lg border border-black/15 bg-white px-4 py-2 text-sm font-medium text-[#292929] hover:bg-[#f7f7f7] disabled:opacity-60';
export const th = 'px-3 py-2.5 text-left font-medium whitespace-nowrap';
export const td = 'px-3 py-3 align-top';

const exact = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2, minimumFractionDigits: 0 });
export const rupees = (n) => exact.format(n || 0);

export const Field = ({ label, hint, children, className = '' }) => (
    <label className={`block text-sm font-medium text-[#292929] ${className}`}>{label}{children}{hint && <span className="mt-1 block text-xs font-normal text-[#666]">{hint}</span>}</label>
);

export const ErrorText = ({ children }) => (children ? <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{children}</p> : null);

export const Window = ({ title, note, onClose, width = 'sm', children }) => {
    const id = useId();
    return (
    <Dialog open onClose={onClose} maxWidth={width} fullWidth aria-labelledby={id}>
        <div className="p-5 sm:p-6">
            <div className="mb-4 flex items-start justify-between gap-4">
                <div><h2 id={id} className="text-lg font-semibold text-[#171717]">{title}</h2>{note && <p className="mt-0.5 text-sm text-[#666]">{note}</p>}</div>
                <button type="button" onClick={onClose} aria-label="Close" className="rounded-lg p-1.5 text-[#525252] hover:bg-[#f0f0f0]"><X size={18} /></button>
            </div>
            {children}
        </div>
    </Dialog>
    );
};

export const Pager = ({ page, pages, onChange }) => (pages > 1 ? (
    <div className="mt-4 flex items-center justify-end gap-3 text-sm text-[#525252]">
        <button type="button" disabled={page <= 1} onClick={() => onChange(page - 1)} className={plainBtn}>Previous</button>
        Page {page} of {pages}
        <button type="button" disabled={page >= pages} onClick={() => onChange(page + 1)} className={plainBtn}>Next</button>
    </div>
) : null);
