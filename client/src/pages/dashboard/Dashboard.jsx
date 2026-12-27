import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useDispatch } from 'react-redux';
import { Link, useLocation } from 'react-router-dom';
import AlertSnackBar from '../../components/ui/AlertSnackBar';
import CircularLoading from '../../components/ui/CircularLoading';
import axiosClient from '../../service/axiosClient';
import { setBrands } from '../../app/slice/brandSlice';
import { adminOperationsApi } from '../../service/adminOperationsApi';
import { BOOKS, INK, axisCount, axisMoney, count, day, money, rangeText } from '../../components/analytics/format';
import { BusyGrid, RankBars, TableToggle, TrendChart, TrendTable } from '../../components/analytics/charts';
import { Card, Customise, Empty, Legend, PeriodPicker, STEPS, Segmented, Select, Stat, periodReady } from '../../components/analytics/ui';
import useStored from '../../components/analytics/useStored';

const BLOCKS = [
    { id: 'trend', label: 'Day by day chart' },
    { id: 'split', label: 'Where the money comes from' },
    { id: 'status', label: 'Order status' },
    { id: 'busy', label: 'Busy hours' },
    { id: 'upcoming', label: 'Upcoming bookings' },
    { id: 'payments', label: 'Latest payments' },
    { id: 'recent', label: 'Recent orders' },
    { id: 'leads', label: 'Leads by telecaller' },
];
const SPLITS = [
    { value: 'service', label: 'By service' },
    { value: 'mechanic', label: 'By mechanic' },
    { value: 'city', label: 'By city' },
    { value: 'method', label: 'By payment method' },
    { value: 'place', label: 'By where it was made' },
];
const SPLIT_NOTE = {
    service: 'Parts and services at their price on the bill',
    mechanic: 'Mechanics on the same job share the payment equally',
    city: 'City on the booking or invoice',
    method: 'How the customer paid',
    place: 'App or website is recorded from this version on',
};
const STATUS = [
    ['pending', 'Pending'], ['mechanicAssigned', 'Mechanic assigned'], ['mechanicStart', 'Mechanic on the way'], ['mechanicArrived', 'Mechanic arrived'],
    ['inProgress', 'In progress'], ['completionRequested', 'Completion requested'], ['workCompleted', 'Work completed'], ['invoiceGenerated', 'Invoice generated'],
    ['completed', 'Completed'], ['cancelled', 'Cancelled'],
];
const STATUS_SERIES = [{ id: 'n', label: 'Orders', color: INK }];
const START = { period: 'month', from: '', to: '', book: 'all', city: '', mechanicId: '', serviceType: '', group: '', measure: 'money', kind: 'bar', split: 'service', hidden: [] };

export default function Dashboard() {
    const dispatch = useDispatch();
    const staff = useLocation().pathname.startsWith('/employee');
    const [view, setView] = useStored('repairo-dashboard', START);
    const [res, setRes] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [table, setTable] = useState(false);
    const [options, setOptions] = useState({ cities: [], mechanics: [], serviceTypes: [] });
    const [leadOverview, setLeadOverview] = useState(null);
    const latest = useRef(0);

    useEffect(() => {
        // Brands stay cached in redux for the forms elsewhere that need them.
        axiosClient.get('/api/admin/brands/getBrands').then((r) => dispatch(setBrands(r.data))).catch((e) => console.error('Error fetching brands:', e));
        axiosClient.get('/api/admin/dashboard/filters').then((r) => setOptions(r.data.data)).catch(() => {});
        adminOperationsApi.leadOverview('30d').then((r) => setLeadOverview(r.data?.data || r.data)).catch(() => setLeadOverview(null));
    }, [dispatch]);

    const { period, from, to, city, mechanicId, serviceType, group } = view;
    useEffect(() => {
        if (!periodReady({ period, from, to })) return;
        const id = ++latest.current;
        setLoading(true);
        const params = Object.fromEntries(Object.entries({ period, ...(period === 'custom' && { from, to }), city, mechanicId, serviceType, group }).filter(([, v]) => v));
        axiosClient.get('/api/admin/dashboard', { params })
            .then((r) => { if (id === latest.current) { setRes(r.data); setError(''); } })
            .catch((e) => { if (id === latest.current) setError(e.response?.data?.message || 'Could not load the dashboard.'); })
            .finally(() => { if (id === latest.current) setLoading(false); });
    }, [period, from, to, city, mechanicId, serviceType, group]);

    const books = useMemo(() => BOOKS.filter((b) => view.book === 'all' || b.id === view.book), [view.book]);
    const data = res?.data;
    const isMoney = view.measure === 'money';
    const points = useMemo(() => (data?.revenueChart.points || []).map((p) => (isMoney ? { key: p.key, orders: p.fromOrders, manual: p.fromManual } : { key: p.key, orders: p.orders, manual: p.invoices })), [data, isMoney]);

    if (!data) {
        return (
            <div className="flex min-h-[60vh] flex-col items-center justify-center gap-4">
                {error ? <><p role="alert" className="text-sm text-red-700">{error}</p><button type="button" onClick={() => setView(START)} className="h-9 rounded-lg bg-primary px-4 text-sm font-medium text-secondary">Reset and try again</button></> : <CircularLoading />}
            </div>
        );
    }

    const { revenue, kpi, orderStatus, payments, upcoming, revenueChart } = data;
    const pick = (o) => books.reduce((t, b) => t + (o?.[b.id] || 0), 0);
    const received = pick(revenue);
    const change = view.book === 'all' ? revenue.change : revenue[`${view.book}Change`];
    const bills = books.map((b) => revenue.bills[b.id]);
    const sum = (key) => bills.reduce((t, b) => t + b[key], 0);
    const paidCount = books.reduce((t, b) => t + revenue[`${b.id}Count`], 0);
    const show = (id) => !view.hidden.includes(id);
    const filtered = city || mechanicId || serviceType;
    const chartFormat = isMoney ? money : count;
    const chartTitle = isMoney ? 'Money received' : 'New work';
    const latestPayments = data.recentPayments.filter((p) => books.some((b) => b.id === p.kind));

    return (
        <div className="mx-auto max-w-[1440px] space-y-4 text-[#292929]">
            <AlertSnackBar open={Boolean(error)} message={error} severity="error" onClose={() => setError('')} />

            <header className="flex flex-wrap items-end justify-between gap-3">
                <div><h1 className="text-2xl font-semibold text-[#171717]">Money and orders</h1><p className="mt-1 text-sm text-[#525252]">{rangeText(res.range)}</p></div>
                <Customise blocks={BLOCKS} hidden={view.hidden} onChange={(hidden) => setView({ hidden })} />
            </header>

            <div className="flex flex-wrap items-center gap-2">
                <PeriodPicker value={view} onChange={setView} />
                <Segmented label="Kind of work" value={view.book} onChange={(book) => setView({ book })} options={[{ value: 'all', label: 'Both' }, ...BOOKS.map((b) => ({ value: b.id, label: b.label }))]} />
                <Select label="City" value={city} onChange={(v) => setView({ city: v })} options={[{ value: '', label: 'All cities' }, ...options.cities.map((c) => ({ value: c, label: c.charAt(0) + c.slice(1).toLowerCase() }))]} />
                <Select label="Mechanic" value={mechanicId} onChange={(v) => setView({ mechanicId: v })} options={[{ value: '', label: 'All mechanics' }, ...options.mechanics.map((m) => ({ value: m._id, label: m.name }))]} />
                <Select label="Service type" value={serviceType} onChange={(v) => setView({ serviceType: v })} options={[{ value: '', label: 'All service types' }, ...options.serviceTypes.map((s) => ({ value: s, label: s }))]} />
                {filtered && <button type="button" onClick={() => setView({ city: '', mechanicId: '', serviceType: '' })} className="h-9 px-2 text-sm font-medium underline decoration-primary decoration-2 underline-offset-4">Clear filters</button>}
            </div>
            {serviceType && <p className="text-sm text-[#666]">Manual invoices have no service type, so they are left out while this filter is on</p>}

            <div aria-busy={loading} className={`space-y-4 transition-opacity ${loading ? 'opacity-50' : ''}`}>
                <div className="grid gap-4 lg:grid-cols-2 xl:grid-cols-[1.6fr_1fr_1fr_1fr]">
                    <section className="rounded-2xl bg-secondary p-5 text-white lg:col-span-2 xl:col-span-1">
                        <p className="text-sm text-[#cfcfcf]">Money received</p>
                        <p className="mt-2 text-4xl font-semibold tabular-nums">{money(received)}</p>
                        <div className="mt-4 flex h-2.5 gap-0.5" aria-hidden="true">
                            {received > 0 ? books.filter((b) => revenue[b.id] > 0).map((b) => <span key={b.id} className="rounded-[3px]" style={{ flexGrow: revenue[b.id], flexBasis: 0, background: b.id === 'orders' ? '#e2a731' : '#6ea6e0' }} />) : <span className="flex-1 rounded-[3px] bg-white/15" />}
                        </div>
                        <dl className="mt-3 flex flex-wrap gap-x-6 gap-y-2 text-sm">
                            {books.map((b) => <div key={b.id}><dt className="inline-flex items-center gap-2 text-[#cfcfcf]"><span className="h-2.5 w-2.5 rounded-[3px]" style={{ background: b.id === 'orders' ? '#e2a731' : '#6ea6e0' }} />{b.label}</dt><dd className="font-medium tabular-nums">{money(revenue[b.id])}</dd></div>)}
                        </dl>
                    </section>
                    <Stat label="Compared with before" value={change === null ? 'New' : `${change > 0 ? '+' : ''}${change}%`}>{money(pick(revenue.previous))} in the period before</Stat>
                    <Stat label="Still to collect" value={money(sum('due'))}>{sum('dueCount') ? `${count(sum('dueCount'))} unpaid of ${count(sum('count'))} bills` : `${count(sum('count'))} bills, all paid`}</Stat>
                    <Stat label="Average payment" value={money(paidCount ? received / paidCount : 0)}>{count(paidCount)} {paidCount === 1 ? 'payment' : 'payments'}</Stat>
                </div>

                {show('trend') && (
                    <Card title={chartTitle} note={isMoney ? 'Counted on the day it was paid' : 'Bookings and manual invoices on the day they were made'} actions={<>
                        <Segmented label="Measure" value={view.measure} onChange={(measure) => setView({ measure })} options={[{ value: 'money', label: 'Money' }, { value: 'work', label: 'Jobs' }]} />
                        <Segmented label="Chart type" value={view.kind} onChange={(kind) => setView({ kind })} options={[{ value: 'bar', label: 'Bars' }, { value: 'line', label: 'Lines' }]} />
                        <Select label="Chart steps" value={group} options={STEPS} onChange={(v) => setView({ group: v })} />
                        <TableToggle on={table} onChange={setTable} />
                    </>}>
                        {books.length > 1 && <div className="mb-3"><Legend series={books} /></div>}
                        {table
                            ? <TrendTable points={points} series={books} granularity={revenueChart.granularity} format={chartFormat} />
                            : <TrendChart key={`${period}${group}`} points={points} series={books} granularity={revenueChart.granularity} kind={view.kind} format={chartFormat} axis={isMoney ? axisMoney : axisCount} label={chartTitle} />}
                    </Card>
                )}

                <div className="grid gap-4 xl:grid-cols-[1.4fr_1fr]">
                    {show('split') && (
                        <Card title="Where the money comes from" note={SPLIT_NOTE[view.split]} actions={<Select label="Split by" value={view.split} options={SPLITS} onChange={(split) => setView({ split })} />}>
                            {books.length > 1 && <div className="mb-4"><Legend series={books} /></div>}
                            <RankBars key={view.split} rows={data.breakdown[view.split]} series={books} format={money} />
                            {view.split === 'service' && books.reduce((t, b) => t + (data.breakdown.discount?.[b.id] || 0), 0) > 0 && <p className="mt-4 flex justify-between gap-3 border-t border-black/[0.08] pt-3 text-sm text-[#525252]"><span>Discounts, coupons and wallet</span><span className="font-medium tabular-nums">-{money(books.reduce((t, b) => t + (data.breakdown.discount?.[b.id] || 0), 0))}</span></p>}
                        </Card>
                    )}
                    {show('status') && (
                        <Card title="Order status" note={`${count(kpi.periodOrders)} booked in this period, ${count(kpi.totalOrders)} ever`}>
                            <RankBars limit={10} rows={STATUS.map(([id, name]) => ({ name, n: orderStatus[id] }))} series={STATUS_SERIES} format={count} />
                            <p className="mt-4 border-t border-black/[0.08] pt-3 text-sm text-[#525252]">Order bills: {count(payments.paid)} paid, {count(payments.partial)} part paid, {count(payments.unpaid)} unpaid</p>
                        </Card>
                    )}
                    {show('busy') && (
                        <Card title="Busy hours" note="How many bookings and invoices came in, by day and time">
                            <BusyGrid grid={data.busy} value={pick} />
                        </Card>
                    )}
                    {show('upcoming') && (
                        <Card title="Upcoming bookings" note={`${count(upcoming.today)} today, ${count(upcoming.next7Days)} in the next 7 days`}>
                            {upcoming.orders.length ? (
                                <ul className="divide-y divide-black/[0.06]">
                                    {upcoming.orders.slice(0, 6).map((o) => <li key={o._id} className="flex items-center justify-between gap-3 py-2.5 text-sm first:pt-0"><div className="min-w-0"><p className="truncate font-medium text-[#171717]">{o.name}</p><p className="truncate text-[#666]">{o.orderId}, {o.status}</p></div><p className="shrink-0 text-right tabular-nums">{day(o.preferredDate)}<span className="block text-[#666]">{o.preferredTime}</span></p></li>)}
                                </ul>
                            ) : <Empty>No bookings waiting to start</Empty>}
                        </Card>
                    )}
                </div>

                {show('payments') && (
                    <Card title="Latest payments" note="Bookings and manual invoices together">
                        {latestPayments.length ? (
                            <div className="overflow-x-auto">
                                <table className="w-full min-w-[640px] text-sm">
                                    <thead className="text-left text-[#666]"><tr>{['Bill', 'Customer', 'Made in', 'Paid by', 'Paid on'].map((h) => <th key={h} className="pb-2 pr-4 font-medium">{h}</th>)}<th className="pb-2 text-right font-medium">Received</th></tr></thead>
                                    <tbody className="divide-y divide-black/[0.06]">
                                        {latestPayments.map((p) => <tr key={p.id}><td className="py-2.5 pr-4 font-medium text-[#171717]"><span className="inline-flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-[3px]" style={{ background: BOOKS.find((b) => b.id === p.kind).color }} />{p.ref}</span></td><td className="py-2.5 pr-4">{p.customer}</td><td className="py-2.5 pr-4 text-[#525252]">{p.place}</td><td className="py-2.5 pr-4 text-[#525252]">{p.method}</td><td className="py-2.5 pr-4 text-[#525252]">{day(p.at)}</td><td className="py-2.5 text-right font-medium tabular-nums">{money(p.amount)}</td></tr>)}
                                    </tbody>
                                </table>
                            </div>
                        ) : <Empty>No payments in this period</Empty>}
                    </Card>
                )}

                {show('recent') && view.book !== 'manual' && data.recentOrders.length > 0 && (
                    <Card title="Recent orders">
                        <div className="overflow-x-auto">
                            <table className="w-full min-w-[560px] text-sm">
                                <thead className="text-left text-[#666]"><tr>{['Order', 'Customer', 'City', 'Status'].map((h) => <th key={h} className="pb-2 pr-4 font-medium">{h}</th>)}<th className="pb-2 text-right font-medium">Bill</th></tr></thead>
                                <tbody className="divide-y divide-black/[0.06]">
                                    {data.recentOrders.map((o) => <tr key={o._id}><td className="py-2.5 pr-4 font-medium text-[#171717]">{o.orderId}</td><td className="py-2.5 pr-4">{o.name}</td><td className="py-2.5 pr-4 text-[#525252]">{o.city}</td><td className="py-2.5 pr-4 text-[#525252]">{o.status}</td><td className="py-2.5 text-right tabular-nums">{o.total?.total ? money(o.total.finalPayable || o.total.total) : 'Not billed'}</td></tr>)}
                                </tbody>
                            </table>
                        </div>
                    </Card>
                )}

                {show('leads') && leadOverview?.telecallers?.length > 0 && (
                    <Card title="Leads by telecaller" note="Last 30 days" actions={<Link to={staff ? '/employee/manager-leads' : '/leads'} className="inline-flex h-9 items-center rounded-lg border border-black/10 px-3 text-sm font-medium hover:bg-[#f7f7f7]">Open leads</Link>}>
                        <RankBars rows={leadOverview.telecallers.map((p) => ({ name: p.leadBy || 'Unassigned', note: `${p.converted || 0} converted`, n: p.total || 0 }))} series={STATUS_SERIES} format={count} />
                    </Card>
                )}

                <p className="text-sm text-[#666]">Mechanics: {count(kpi.totalMechanics)}. Vendors: {count(kpi.totalVendors)}. Customers with an account: {count(kpi.totalUsers)}, {count(kpi.newUsers)} new in this period.</p>
            </div>
        </div>
    );
}
