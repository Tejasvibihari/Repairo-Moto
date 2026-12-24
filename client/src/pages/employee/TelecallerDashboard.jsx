import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Plus } from 'lucide-react';
import { leadApi, leadError } from '../../service/leadApi';
import CircularLoading from '../../components/ui/CircularLoading';
import { INK, axisCount, axisMoney, count, day, money, rangeText } from '../../components/analytics/format';
import { RankBars, TableToggle, TrendChart, TrendTable } from '../../components/analytics/charts';
import { Card, Change, Customise, Empty, Legend, PeriodPicker, STEPS, Segmented, Select, Stat, periodReady } from '../../components/analytics/ui';
import useStored from '../../components/analytics/useStored';

const BLOCKS = [
    { id: 'trend', label: 'Day by day chart' },
    { id: 'sources', label: 'Where leads come from' },
    { id: 'status', label: 'Lead status' },
    { id: 'hours', label: 'Hours worked' },
    { id: 'payments', label: 'Latest payments' },
    { id: 'recent', label: 'Recent leads' },
];
const LEADS = [{ id: 'converted', label: 'Converted', color: '#b8800f' }, { id: 'open', label: 'Not converted yet', color: '#2a6fb5' }];
const MONEY = [{ id: 'revenue', label: 'Money received', color: '#b8800f' }];
const TOTAL = [{ id: 'n', label: 'Leads', color: INK }];
const HOURS = [{ id: 'hours', label: 'Hours worked', color: INK }];
const words = (s) => { const t = String(s || 'other').replace(/_/g, ' '); return t.charAt(0).toUpperCase() + t.slice(1); };
const hoursText = (h) => `${Math.floor(h || 0)}h ${String(Math.round(((h || 0) % 1) * 60)).padStart(2, '0')}m`;
const START = { period: 'month', from: '', to: '', group: '', measure: 'leads', kind: 'bar', hidden: [] };
const underline = 'font-medium underline decoration-primary decoration-2 underline-offset-4';

export default function TelecallerDashboard() {
    const [view, setView] = useStored('repairo-telecaller-dashboard', START);
    const [data, setData] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [table, setTable] = useState(false);
    const latest = useRef(0);

    const { period, from, to, group } = view;
    useEffect(() => {
        if (!periodReady({ period, from, to })) return;
        const id = ++latest.current;
        setLoading(true);
        leadApi.dashboard(Object.fromEntries(Object.entries({ period, ...(period === 'custom' && { from, to }), group }).filter(([, v]) => v)))
            .then((r) => { if (id === latest.current) { setData(r.data); setError(''); } })
            .catch((e) => { if (id === latest.current) setError(leadError(e, 'Could not load your dashboard.')); })
            .finally(() => { if (id === latest.current) setLoading(false); });
    }, [period, from, to, group]);

    const a = data?.analytics;
    const isMoney = view.measure === 'money';
    const points = useMemo(() => (a?.points || []).map((p) => ({ ...p, open: p.leads - p.converted })), [a]);

    if (!a) {
        return (
            <div className="flex min-h-[60vh] flex-col items-center justify-center gap-4">
                {error ? <><p role="alert" className="text-sm text-red-700">{error}</p><button type="button" onClick={() => setView(START)} className="h-9 rounded-lg bg-primary px-4 text-sm font-medium text-secondary">Reset and try again</button></> : <CircularLoading />}
            </div>
        );
    }

    const show = (id) => !view.hidden.includes(id);
    const series = isMoney ? MONEY : LEADS;
    const title = isMoney ? 'Money from your leads and invoices' : 'Leads you added';
    const late = data.overdueFollowUps;

    return (
        <div className="mx-auto max-w-[1440px] space-y-4 text-[#292929]">
            <header className="flex flex-wrap items-end justify-between gap-3">
                <div><h1 className="text-2xl font-semibold text-[#171717]">Your leads and sales</h1><p className="mt-1 text-sm text-[#525252]">{rangeText(a.range)}</p></div>
                <div className="flex flex-wrap gap-2">
                    <Customise blocks={BLOCKS} hidden={view.hidden} onChange={(hidden) => setView({ hidden })} />
                    <Link to="/employee/leads/new" className="inline-flex h-9 items-center gap-2 rounded-lg bg-primary px-4 text-sm font-medium text-secondary"><Plus size={16} strokeWidth={1.5} /> Add lead</Link>
                </div>
            </header>

            <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-secondary p-5 text-white">
                <p><span className="text-2xl font-semibold tabular-nums">{count(data.followUpsToday)}</span> {data.followUpsToday === 1 ? 'follow-up' : 'follow-ups'} today{late > 0 && <>, <span className="font-semibold tabular-nums text-primary">{count(late)}</span> overdue</>}</p>
                <Link to="/employee/leads?status=follow_up" className="inline-flex h-9 items-center rounded-lg bg-primary px-4 text-sm font-medium text-secondary">Open follow-ups</Link>
            </section>

            <div className="flex flex-wrap items-center gap-2"><PeriodPicker value={view} onChange={setView} /></div>
            {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}

            <div aria-busy={loading} className={`space-y-4 transition-opacity ${loading ? 'opacity-50' : ''}`}>
                <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                    <Stat label="Leads added" value={count(a.leads.added)}><Change change={a.leads.change} /></Stat>
                    <Stat label="Converted" value={`${a.leads.conversionPct}%`}>{count(a.leads.converted)} of {count(a.leads.added)} leads</Stat>
                    <Stat label="Money received" value={money(a.revenue.total)}><Change change={a.revenue.change} /></Stat>
                    <Stat label="Still to collect" value={money(a.revenue.bills.due)}>{count(a.revenue.bills.dueCount)} unpaid of {count(a.revenue.bills.count)} bills</Stat>
                </div>

                {show('trend') && (
                    <Card title={title} note={isMoney ? 'Manual invoices made from your leads or by you, on the day they were paid' : 'By the day you added them'} actions={<>
                        <Segmented label="Measure" value={view.measure} onChange={(measure) => setView({ measure })} options={[{ value: 'leads', label: 'Leads' }, { value: 'money', label: 'Money' }]} />
                        <Segmented label="Chart type" value={view.kind} onChange={(kind) => setView({ kind })} options={[{ value: 'bar', label: 'Bars' }, { value: 'line', label: 'Lines' }]} />
                        <Select label="Chart steps" value={group} options={STEPS} onChange={(v) => setView({ group: v })} />
                        <TableToggle on={table} onChange={setTable} />
                    </>}>
                        {series.length > 1 && <div className="mb-3"><Legend series={series} /></div>}
                        {table
                            ? <TrendTable points={points} series={series} granularity={a.granularity} format={isMoney ? money : count} />
                            : <TrendChart key={`${period}${group}`} points={points} series={series} granularity={a.granularity} kind={view.kind} format={isMoney ? money : count} axis={isMoney ? axisMoney : axisCount} label={title} />}
                    </Card>
                )}

                <div className="grid gap-4 xl:grid-cols-[1.4fr_1fr]">
                    {show('sources') && (
                        <Card title="Where leads come from" note="And how many of them converted">
                            <div className="mb-4"><Legend series={LEADS} /></div>
                            <RankBars rows={a.sources.map((s) => ({ name: words(s.name), converted: s.converted, open: s.total - s.converted }))} series={LEADS} format={count} />
                        </Card>
                    )}
                    {show('status') && (
                        <Card title="Lead status" note="Leads added in this period" actions={<Link to="/employee/leads" className={`text-sm ${underline}`}>All leads</Link>}>
                            <RankBars limit={9} rows={Object.entries(a.statuses).map(([s, n]) => ({ name: words(s), n })).sort((x, y) => y.n - x.n)} series={TOTAL} format={count} />
                        </Card>
                    )}
                    {show('payments') && (
                        <Card title="Latest payments" note="From your leads and invoices">
                            {a.recentPayments.length ? (
                                <ul className="divide-y divide-black/[0.06]">{a.recentPayments.map((p) => <li key={p.id} className="flex items-center justify-between gap-3 py-2.5 text-sm first:pt-0"><div className="min-w-0"><p className="truncate font-medium text-[#171717]">{p.customer || p.ref}</p><p className="truncate text-[#666]">{p.ref}, {p.method}, {day(p.at)}</p></div><span className="font-medium tabular-nums">{money(p.amount)}</span></li>)}</ul>
                            ) : <Empty>No payments in this period</Empty>}
                        </Card>
                    )}
                    {show('hours') && (
                        <Card title="Hours worked" note="Last 7 days">
                            {data.week?.some((d) => d.minutes) ? <RankBars rows={data.week.map((d) => ({ name: day(`${d.date}T12:00:00+05:30`), hours: d.minutes / 60 }))} series={HOURS} format={hoursText} /> : <Empty>No attendance in the last 7 days</Empty>}
                        </Card>
                    )}
                </div>

                {show('recent') && (
                    <Card title="Recent leads" actions={<Link to="/employee/leads" className={`text-sm ${underline}`}>All leads</Link>}>
                        {data.recentLeads?.length ? (
                            <ul className="divide-y divide-black/[0.06]">{data.recentLeads.slice(0, 6).map((l) => <li key={l._id}><Link to={`/employee/leads/${l._id}`} className="flex items-center justify-between gap-3 rounded-lg px-2 py-2.5 text-sm transition-colors hover:bg-[#f7f7f7]"><div className="min-w-0"><p className="truncate font-medium text-[#171717]">{l.customer?.name}</p><p className="truncate text-[#666]">{l.customer?.phone}</p></div><span className="text-[#525252]">{words(l.status)}</span></Link></li>)}</ul>
                        ) : <Empty>No leads yet</Empty>}
                    </Card>
                )}
            </div>
        </div>
    );
}
