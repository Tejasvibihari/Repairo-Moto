import React, { useEffect, useState } from 'react';
import { inventoryApi } from '../../service/inventoryApi';
import { apiError } from '../../service/adminOperationsApi';
import { Card, Change, Empty, Legend, PeriodPicker, Stat, periodReady } from '../analytics/ui';
import { TableToggle, TrendChart, TrendTable } from '../analytics/charts';
import { axisMoney, day, rangeText } from '../analytics/format';
import { ErrorText, rupees, td, th } from './ui';

const SERIES = [{ id: 'cost', label: 'Cost of the parts', color: '#8a8a8a' }, { id: 'profit', label: 'Profit', color: '#b8800f' }];
const right = `${th} text-right`;
const num = `${td} text-right tabular-nums`;
const Profit = ({ value }) => <td className={`${num} font-semibold ${value < 0 ? 'text-red-700' : 'text-[#171717]'}`}>{rupees(value)}</td>;

export default function ProfitTab({ version }) {
    const [period, setPeriod] = useState({ period: 'month', from: '', to: '' });
    const [data, setData] = useState(null);
    const [table, setTable] = useState(false);
    const [error, setError] = useState('');
    useEffect(() => {
        if (!periodReady(period)) return undefined;
        let live = true;
        inventoryApi.report(period).then((d) => { if (live) { setData(d); setError(''); } }).catch((err) => { if (live) setError(apiError(err, 'Could not load the report.')); });
        return () => { live = false; };
    }, [period, version]);
    const r = data?.report;

    return (
        <div className="space-y-5">
            <div className="flex flex-wrap items-center gap-3"><PeriodPicker value={period} onChange={(p) => setPeriod({ ...period, ...p })} />{data && <p className="text-sm text-[#666]">{rangeText(data.range)}</p>}</div>
            <ErrorText>{error}</ErrorText>
            {!r && !error && <p className="py-12 text-center text-sm text-[#666]">Loading the report…</p>}
            {r && (
                <>
                    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                        <Stat label="Profit from parts" value={rupees(r.profit)}><Change change={r.change} /></Stat>
                        <Stat label="Customers were billed" value={rupees(r.sales)}>{r.unpaidSales > 0 ? `${rupees(r.unpaidSales)} not paid yet` : 'All paid'}</Stat>
                        <Stat label="These parts cost" value={rupees(r.cost)}>{r.sales > 0 && `Profit is ${r.margin}% of sales`}</Stat>
                        <Stat label="Bought from vendors" value={rupees(r.purchases.total)}>{rupees(Math.abs(r.purchases.saved))} {r.purchases.saved < 0 ? 'more' : 'less'} than MRP</Stat>
                    </div>
                    {(r.discount > 0 || r.writtenOff > 0 || r.untracked.sales > 0 || r.corrections !== 0 || r.purchases.unpaid > 0) && (
                        <ul className="space-y-1 rounded-2xl border border-black/[0.08] bg-white p-5 text-sm text-[#525252]">
                            {r.discount > 0 && <li><b className="font-semibold text-[#171717]">{rupees(r.discount)}</b> discount and coupons on these bills, for parts and services together. Not taken off the profit above.</li>}
                            {r.writtenOff > 0 && <li><b className="font-semibold text-[#171717]">{rupees(r.writtenOff)}</b> of stock written off, because the parts were deleted. Not in the profit above.</li>}
                            {r.untracked.sales > 0 && <li><b className="font-semibold text-[#171717]">{rupees(r.untracked.sales)}</b> of parts on {r.untracked.bills} {r.untracked.bills === 1 ? 'bill was' : 'bills were'} typed by hand. Their cost is not known, so they are not in the profit. Record the purchase on the order to include them.</li>}
                            {r.corrections !== 0 && <li><b className="font-semibold text-[#171717]">{rupees(Math.abs(r.corrections))}</b> of parts {r.corrections < 0 ? 'lost or damaged' : 'found'} in stock counts. Not in the profit above.</li>}
                            {r.purchases.unpaid > 0 && <li><b className="font-semibold text-[#171717]">{rupees(r.purchases.unpaid)}</b> still to pay to vendors, for all dates.</li>}
                        </ul>
                    )}
                    <Card title="Sales of parts over time" note="The full bar is what customers were billed" actions={<TableToggle on={table} onChange={setTable} />}>
                        <Legend series={SERIES} />
                        <div className="mt-3">{table ? <TrendTable points={r.points} series={SERIES} granularity={r.granularity} format={rupees} /> : <TrendChart points={r.points} series={SERIES} granularity={r.granularity} format={rupees} axis={axisMoney} label="Cost and profit of parts" />}</div>
                    </Card>
                    <Card title="Profit by part">
                        {!r.parts.length ? <Empty>No parts from the inventory were billed in this period</Empty> : (
                            <div className="overflow-x-auto"><table className="w-full min-w-[560px] text-sm"><thead className="border-b border-black/10 text-[#525252]"><tr><th className={th}>Part</th><th className={right}>Used</th><th className={right}>Billed</th><th className={right}>Cost</th><th className={right}>Profit</th></tr></thead>
                                <tbody className="divide-y divide-black/[0.06]">{r.parts.map((p) => <tr key={p.partId}><td className={td}>{p.name}</td><td className={num}>{p.quantity}</td><td className={num}>{rupees(p.sales)}</td><td className={num}>{rupees(p.cost)}</td><Profit value={p.profit} /></tr>)}</tbody></table></div>
                        )}
                    </Card>
                    <div className="grid items-start gap-5 xl:grid-cols-2">
                        <Card title="Profit by bill" note={r.bills.length === 100 ? 'The latest 100 bills' : undefined}>
                            {!r.bills.length ? <Empty>No bills in this period</Empty> : <div className="max-h-[420px] overflow-auto"><table className="w-full text-sm"><tbody className="divide-y divide-black/[0.06]">{r.bills.map((b) => <tr key={b.id}><td className={td}><p className="font-medium text-[#171717]">{b.kind === 'order' ? 'Order' : 'Invoice'} {b.ref}</p><p className="text-[#666]">{b.customer}, {day(b.at)}{!b.paid && ', not paid'}{b.discount > 0 && `, ${rupees(b.discount)} discount on the bill`}</p><p className="text-[#666]">{b.parts.join(', ')}</p></td><td className={num}><p className="text-[#666]">{rupees(b.sales)}</p></td><Profit value={b.profit} /></tr>)}</tbody></table></div>}
                        </Card>
                        <Card title="Bought from vendors" note="In this period">
                            {!r.purchases.vendors.length ? <Empty>Nothing was bought in this period</Empty> : <div className="overflow-x-auto"><table className="w-full text-sm"><thead className="border-b border-black/10 text-[#525252]"><tr><th className={th}>Vendor</th><th className={right}>Paid price</th><th className={right}>Less than MRP</th></tr></thead><tbody className="divide-y divide-black/[0.06]">{r.purchases.vendors.map((v) => <tr key={v.name}><td className={td}>{v.name}<p className="text-[#666]">{v.purchases} {v.purchases === 1 ? 'purchase' : 'purchases'}</p></td><td className={num}>{rupees(v.total)}</td><td className={`${num} ${v.saved < 0 ? 'text-red-700' : 'text-green-700'}`}>{rupees(v.saved)}</td></tr>)}</tbody></table></div>}
                        </Card>
                    </div>
                </>
            )}
        </div>
    );
}
