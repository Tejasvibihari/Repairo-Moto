import React, { useEffect, useMemo, useRef, useState } from 'react';
import { line as d3line, max as d3max, scaleBand, scaleLinear } from 'd3';
import { Table2 } from 'lucide-react';
import { bucketLabel } from './format';
import { Empty } from './ui';

const useWidth = () => {
    const ref = useRef(null);
    const [width, setWidth] = useState(0);
    useEffect(() => {
        const seen = new ResizeObserver(([e]) => setWidth(Math.floor(e.contentRect.width)));
        seen.observe(ref.current);
        return () => seen.disconnect();
    }, []);
    return [ref, width];
};

export const TableToggle = ({ on, onChange }) => (
    <button type="button" aria-pressed={on} onClick={() => onChange(!on)} className={`inline-flex h-9 items-center gap-2 rounded-lg border border-black/10 px-3 text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-primary ${on ? 'bg-[#292929] text-white' : 'bg-white text-[#292929] hover:bg-[#f7f7f7]'}`}><Table2 size={16} strokeWidth={1.5} /> Table</button>
);

// Column with a rounded top and a square foot.
const column = (x, y, w, h, r) => {
    const c = Math.min(r, h, w / 2);
    return `M${x},${y + h}V${y + c}Q${x},${y} ${x + c},${y}H${x + w - c}Q${x + w},${y} ${x + w},${y + c}V${y + h}Z`;
};

const H = 300, TOP = 12, FOOT = 28, LEFT = 52;

/** Change over time. points: [{ key, [series.id]: number }]. kind: 'bar' (stacked) or 'line'. */
export const TrendChart = ({ points, series, granularity, kind = 'bar', format, axis, label }) => {
    const [ref, width] = useWidth();
    const [active, setActive] = useState(null);
    const sum = (p) => series.reduce((t, s) => t + (p[s.id] || 0), 0);
    const top = d3max(points, (p) => (kind === 'bar' ? sum(p) : d3max(series, (s) => p[s.id] || 0))) || 0;
    const plotW = Math.max(0, width - LEFT);
    const x = scaleBand().domain(points.map((p) => p.key)).range([LEFT, LEFT + plotW]);
    const y = scaleLinear().domain([0, top || 1]).nice(4).range([H - FOOT, TOP]);
    const ticks = y.ticks(4).filter((t) => top > 3 || Number.isInteger(t));
    const bar = Math.max(2, Math.min(24, x.bandwidth() * 0.68));
    const every = Math.max(1, Math.ceil(points.length / Math.max(1, Math.floor(plotW / 64))));
    const mid = (p) => x(p.key) + x.bandwidth() / 2;
    const at = active === null ? null : points[active];

    const move = (e) => {
        const px = e.clientX - ref.current.getBoundingClientRect().left - LEFT;
        setActive(Math.max(0, Math.min(points.length - 1, Math.floor(px / x.step()))));
    };
    const keys = (e) => {
        const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
        if (!step) return;
        e.preventDefault();
        setActive((a) => Math.max(0, Math.min(points.length - 1, (a ?? (step > 0 ? -1 : points.length)) + step)));
    };

    return (
        <div ref={ref} className="relative" style={{ minHeight: H }}>
            {width > 0 && (
                <svg width={width} height={H} role="img" aria-label={`${label}. Use the arrow keys to read each value, or open the table.`} tabIndex={0} className="block touch-pan-y rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-primary" onPointerMove={move} onPointerDown={move} onPointerLeave={() => setActive(null)} onKeyDown={keys} onBlur={() => setActive(null)}>
                    {ticks.map((t) => (
                        <g key={t}>
                            <line x1={LEFT} x2={width} y1={y(t)} y2={y(t)} stroke={t ? '#ececec' : '#c9c9c9'} />
                            <text x={LEFT - 8} y={y(t)} dy="0.32em" textAnchor="end" fontSize="12" fill="#666" className="tabular-nums">{axis(t)}</text>
                        </g>
                    ))}
                    {points.map((p, i) => i % every === 0 && <text key={p.key} x={mid(p)} y={H - 8} textAnchor="middle" fontSize="12" fill="#666">{bucketLabel(p.key, granularity)}</text>)}
                    {at && <rect x={x(at.key)} y={TOP} width={x.bandwidth()} height={H - FOOT - TOP} fill="#292929" opacity="0.05" />}
                    {kind === 'bar' && points.map((p) => {
                        let base = 0;
                        const filled = series.filter((s) => p[s.id] > 0);
                        return filled.map((s, i) => {
                            const from = y(base); base += p[s.id];
                            const gap = i ? 2 : 0;
                            const h = Math.max(1, from - y(base) - gap);
                            return <path key={`${p.key}-${s.id}`} fill={s.color} d={column(mid(p) - bar / 2, from - gap - h, bar, h, i === filled.length - 1 ? 4 : 0)} />;
                        });
                    })}
                    {kind === 'line' && series.map((s) => (
                        <g key={s.id}>
                            <path d={d3line().x(mid).y((p) => y(p[s.id] || 0))(points)} fill="none" stroke={s.color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
                            {(at || points.length === 1) && <circle cx={mid(at || points[0])} cy={y((at || points[0])[s.id] || 0)} r="5" fill={s.color} stroke="#fff" strokeWidth="2" />}
                        </g>
                    ))}
                </svg>
            )}
            {width > 0 && !top && <p className="pointer-events-none absolute inset-x-0 top-1/3 text-center text-sm text-[#666]">Nothing in this period</p>}
            {at && (
                <div className="pointer-events-none absolute top-2 z-10 w-max max-w-[240px] rounded-lg border border-black/10 bg-white px-3 py-2 text-sm shadow-md" style={mid(at) > width / 2 ? { right: width - mid(at) + x.bandwidth() / 2 + 8 } : { left: mid(at) + x.bandwidth() / 2 + 8 }}>
                    <p className="text-[#666]">{bucketLabel(at.key, granularity, true)}</p>
                    {series.map((s) => <p key={s.id} className="mt-1 flex items-center gap-2"><span className="h-0.5 w-3" style={{ background: s.color }} /><span className="font-semibold tabular-nums text-[#171717]">{format(at[s.id])}</span><span className="text-[#525252]">{s.label}</span></p>)}
                    {series.length > 1 && <p className="mt-1 border-t border-black/[0.08] pt-1 text-[#525252]"><span className="font-semibold tabular-nums text-[#171717]">{format(sum(at))}</span> in total</p>}
                </div>
            )}
        </div>
    );
};

export const TrendTable = ({ points, series, granularity, format }) => {
    const sum = (p) => series.reduce((t, s) => t + (p[s.id] || 0), 0);
    return (
        <div className="max-h-[300px] overflow-auto rounded-lg border border-black/[0.08]">
            <table className="w-full text-sm tabular-nums">
                <thead className="sticky top-0 bg-[#f7f7f7] text-left text-[#525252]"><tr><th className="px-3 py-2 font-medium">When</th>{series.map((s) => <th key={s.id} className="px-3 py-2 text-right font-medium">{s.label}</th>)}{series.length > 1 && <th className="px-3 py-2 text-right font-medium">Total</th>}</tr></thead>
                <tbody className="divide-y divide-black/[0.06]">
                    {points.map((p) => <tr key={p.key}><td className="px-3 py-2">{bucketLabel(p.key, granularity, true)}</td>{series.map((s) => <td key={s.id} className="px-3 py-2 text-right">{format(p[s.id])}</td>)}{series.length > 1 && <td className="px-3 py-2 text-right font-medium">{format(sum(p))}</td>}</tr>)}
                </tbody>
            </table>
        </div>
    );
};

/** Ranked list with thin bars. rows: [{ name, note?, [series.id]: number }] */
export const RankBars = ({ rows, series, format, limit = 7, empty = 'Nothing in this period' }) => {
    const [all, setAll] = useState(false);
    const ranked = useMemo(() => rows.map((r) => ({ ...r, sum: series.reduce((t, s) => t + (r[s.id] || 0), 0) })).filter((r) => r.sum > 0), [rows, series]);
    const top = d3max(ranked, (r) => r.sum) || 1;
    if (!ranked.length) return <Empty>{empty}</Empty>;
    return (
        <>
            <ul className="space-y-3">
                {(all ? ranked : ranked.slice(0, limit)).map((r) => (
                    <li key={r.name} title={series.map((s) => `${s.label}: ${format(r[s.id])}`).join('\n')}>
                        <div className="flex items-baseline justify-between gap-3 text-sm"><span className="min-w-0 truncate text-[#292929]">{r.name}{r.note && <span className="ml-2 text-[#666]">{r.note}</span>}</span><span className="font-medium tabular-nums text-[#171717]">{format(r.sum)}</span></div>
                        <div className="mt-1.5 flex h-2 gap-0.5" style={{ width: `${Math.max(1, (r.sum / top) * 100)}%` }}>
                            {series.filter((s) => r[s.id] > 0).map((s) => <span key={s.id} className="h-full rounded-[2px] last:rounded-r" style={{ background: s.color, flexGrow: r[s.id], flexBasis: 0 }} />)}
                        </div>
                    </li>
                ))}
            </ul>
            {ranked.length > limit && <button type="button" onClick={() => setAll(!all)} className="mt-4 text-sm font-medium text-[#292929] underline decoration-primary decoration-2 underline-offset-4">{all ? 'Show fewer' : `Show all ${ranked.length}`}</button>}
        </>
    );
};

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const BLOCKS = ['12 am', '3 am', '6 am', '9 am', '12 pm', '3 pm', '6 pm', '9 pm'];
const SHADES = ['#f8ecd0', '#efd294', '#dfb04c', '#b8800f', '#7d5508'];

/** When work comes in: weekday by three-hour block. value(cell) → number */
export const BusyGrid = ({ grid, value }) => {
    const top = d3max(grid.flat(), value) || 0;
    if (!top) return <Empty>Nothing in this period</Empty>;
    return (
        <div className="relative overflow-x-auto">
            <table className="w-full min-w-[420px] table-fixed border-separate border-spacing-0.5 text-center text-xs tabular-nums">
                <thead><tr><th className="w-10"><span className="sr-only">Day</span></th>{BLOCKS.map((b) => <th key={b} scope="col" className="pb-1 text-left font-normal text-[#666]">{b}</th>)}</tr></thead>
                <tbody>
                    {grid.map((row, d) => (
                        <tr key={DAYS[d]}>
                            <th scope="row" className="text-left font-normal text-[#525252]">{DAYS[d]}</th>
                            {row.map((cell, b) => {
                                const n = value(cell);
                                const shade = n ? Math.min(4, Math.ceil((n / top) * 5) - 1) : -1;
                                return <td key={BLOCKS[b]} title={`${DAYS[d]} from ${BLOCKS[b]}: ${n}`} className="h-8 rounded-[4px]" style={{ background: shade < 0 ? '#f5f5f5' : SHADES[shade], color: shade > 2 ? '#fff' : '#292929' }}>{n || <span className="sr-only">0</span>}</td>;
                            })}
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
};
