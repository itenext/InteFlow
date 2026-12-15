'use client';

import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { cn } from '@/lib/cn';

/*
 * Small, dependency-free charts for Reports & Analytics.
 * - Categorical slots in a fixed order, light and dark steps defined in
 *   globals.css (validated: adjacent CVD ΔE ≥ 11.8 light / 10.1 dark,
 *   normal-vision ΔE ≥ 20.5 on white). Slots 2–5 are under 3:1 against
 *   white, so every chart has a legend and a table view.
 * - Text always uses text colours; colour sits on the marks only.
 * - Thin marks: bars ≤ 16px with a 4px rounded end, 2px lines, 2px gaps.
 */
export const SERIES = [
  'var(--series-1)', // 1 blue
  'var(--series-2)', // 2 orange
  'var(--series-3)', // 3 aqua
  'var(--series-4)', // 4 yellow
  'var(--series-5)', // 5 magenta
] as const;
const GRID = 'var(--chart-grid)';
const AXIS = 'var(--chart-axis)';
const INK_SECONDARY = 'var(--chart-ink-2)';

const number = new Intl.NumberFormat('en-IN');
export const fmt = (n: number) => number.format(n);

/* -------------------------------------------------------------- tooltip -- */

interface Tip {
  x: number;
  y: number;
  title: string;
  rows: { label: string; value: string; color?: string }[];
}

function Tooltip({ tip }: { tip: Tip | null }) {
  if (!tip) return null;
  return (
    <div
      role="status"
      className="pointer-events-none absolute z-10 min-w-32 -translate-x-1/2 -translate-y-full rounded-lg border border-border bg-panel px-3 py-2 text-xs shadow-[var(--shadow-pop)]"
      style={{ left: tip.x, top: tip.y - 8 }}
    >
      <p className="mb-1 text-fg-subtle">{tip.title}</p>
      {tip.rows.map((r) => (
        <p key={r.label} className="flex items-center gap-2">
          {r.color && (
            <span
              aria-hidden="true"
              className="h-0.5 w-3 rounded-full"
              style={{ background: r.color }}
            />
          )}
          <span className="font-semibold tabular-nums text-fg">{r.value}</span>
          <span className="text-fg-subtle">{r.label}</span>
        </p>
      ))}
    </div>
  );
}

function useTip() {
  const box = useRef<HTMLDivElement>(null);
  const [tip, setTip] = useState<Tip | null>(null);
  const show = (target: Element, data: Omit<Tip, 'x' | 'y'>) => {
    const outer = box.current?.getBoundingClientRect();
    const rect = target.getBoundingClientRect();
    if (!outer) return;
    setTip({
      ...data,
      x: rect.left - outer.left + rect.width / 2,
      y: rect.top - outer.top,
    });
  };
  return { box, tip, show, hide: () => setTip(null) };
}

/* --------------------------------------------------------------- legend -- */

export function Legend({
  items,
}: {
  items: { label: string; color: string; shape?: 'rect' | 'line' }[];
}) {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-fg-muted">
      {items.map((i) => (
        <li key={i.label} className="flex items-center gap-1.5">
          <span
            aria-hidden="true"
            className={cn(
              i.shape === 'line'
                ? 'h-0.5 w-3.5 rounded-full'
                : 'size-2.5 rounded-sm',
            )}
            style={{ background: i.color }}
          />
          {i.label}
        </li>
      ))}
    </ul>
  );
}

/* ---------------------------------------------------- chart/table frame -- */

/** A chart with a "Table" toggle, so every value is readable without colour. */
export function ChartFrame({
  title,
  description,
  action,
  chart,
  table,
  className,
}: {
  title: string;
  description?: string;
  action?: React.ReactNode;
  chart: React.ReactNode;
  table: React.ReactNode;
  className?: string;
}) {
  const [view, setView] = useState<'chart' | 'table'>('chart');
  const id = useId();
  return (
    <section
      aria-labelledby={id}
      className={cn(
        'rounded-[var(--radius-card)] border border-border bg-panel shadow-[var(--shadow-card)]',
        className,
      )}
    >
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border px-5 py-4">
        <div>
          <h2 id={id} className="text-sm font-semibold text-fg">
            {title}
          </h2>
          {description && (
            <p className="mt-0.5 text-xs text-fg-subtle">{description}</p>
          )}
        </div>
        <div className="flex items-center gap-2">
          {action}
          <div
            role="group"
            aria-label="Show as"
            className="flex rounded-lg border border-border p-0.5 text-xs"
          >
            {(['chart', 'table'] as const).map((v) => (
              <button
                key={v}
                type="button"
                aria-pressed={view === v}
                onClick={() => setView(v)}
                className={cn(
                  'rounded-md px-2 py-1 capitalize',
                  view === v
                    ? 'bg-royal-50 font-medium text-royal-700'
                    : 'text-fg-muted hover:bg-hover',
                )}
              >
                {v}
              </button>
            ))}
          </div>
        </div>
      </div>
      <div className="px-5 py-4">{view === 'chart' ? chart : table}</div>
    </section>
  );
}

export function DataTable({
  headers,
  rows,
  keys,
}: {
  headers: string[];
  rows: (string | number)[][];
  /** Stable keys for the rows (defaults to their position). */
  keys?: string[];
}) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead className="text-xs text-fg-subtle">
          <tr>
            {headers.map((h, i) => (
              <th
                key={h}
                className={cn('pb-2 font-medium', i > 0 && 'text-right')}
              >
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-border [&>tr]:transition-colors [&>tr:hover]:bg-hover/50">
          {rows.map((row, r) => (
            <tr key={keys?.[r] ?? r}>
              {row.map((cell, i) => (
                <td
                  key={i}
                  className={cn(
                    'py-1.5',
                    i > 0 ? 'text-right tabular-nums text-fg-muted' : 'text-fg',
                  )}
                >
                  {typeof cell === 'number' ? fmt(cell) : cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/* ------------------------------------------------------- horizontal bars -- */

/** One series of horizontal bars, value at the tip. */
export function BarList({
  rows,
  unit = 'tasks',
  color = SERIES[0],
}: {
  rows: { label: string; value: number }[];
  unit?: string;
  color?: string;
}) {
  const { box, tip, show, hide } = useTip();
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <div ref={box} className="relative">
      <ul className="space-y-2.5">
        {rows.map((r) => (
          <li
            key={r.label}
            className="grid grid-cols-[8rem_1fr] items-center gap-3 text-xs"
          >
            <span className="truncate text-fg-muted" title={r.label}>
              {r.label}
            </span>
            <div
              tabIndex={0}
              className="group flex items-center gap-2 outline-none"
              aria-label={`${r.label}: ${fmt(r.value)} ${unit}`}
              onPointerMove={(e) =>
                show(e.currentTarget.firstElementChild ?? e.currentTarget, {
                  title: r.label,
                  rows: [{ label: unit, value: fmt(r.value), color }],
                })
              }
              onPointerLeave={hide}
              onFocus={(e) =>
                show(e.currentTarget.firstElementChild ?? e.currentTarget, {
                  title: r.label,
                  rows: [{ label: unit, value: fmt(r.value), color }],
                })
              }
              onBlur={hide}
            >
              <span
                className="h-4 rounded-r transition-opacity group-hover:opacity-80 group-focus-visible:opacity-80"
                style={{
                  width: `${(r.value / max) * 85}%`,
                  minWidth: r.value > 0 ? 3 : 0,
                  background: color,
                }}
              />
              <span className="font-medium tabular-nums text-fg">
                {fmt(r.value)}
              </span>
            </div>
          </li>
        ))}
      </ul>
      <Tooltip tip={tip} />
    </div>
  );
}

/* ------------------------------------------------------ stacked bar list -- */

export interface StackSeries<K extends string> {
  key: K;
  label: string;
}

/** Horizontal stacked bars, one row per entity; 2px white gaps. */
export function StackedBarList<K extends string>({
  rows,
  series,
  unit = 'tasks',
}: {
  rows: { id?: string; label: string; values: Record<K, number> }[];
  series: StackSeries<K>[];
  unit?: string;
}) {
  const { box, tip, show, hide } = useTip();
  const totals = rows.map((r) =>
    series.reduce((s, x) => s + r.values[x.key], 0),
  );
  const max = Math.max(1, ...totals);
  return (
    <div ref={box} className="relative space-y-3">
      <Legend
        items={series.map((s, i) => ({ label: s.label, color: SERIES[i]! }))}
      />
      <ul className="space-y-2.5">
        {rows.map((r, ri) => (
          <li
            key={r.id ?? r.label}
            className="grid grid-cols-[8rem_1fr] items-center gap-3 text-xs"
          >
            <span className="truncate text-fg-muted" title={r.label}>
              {r.label}
            </span>
            <div className="flex items-center gap-2">
              <div
                className="flex h-4 gap-0.5"
                style={{ width: `${(totals[ri]! / max) * 85}%` }}
              >
                {series.map((s, i) => {
                  const v = r.values[s.key];
                  if (v === 0) return null;
                  const last = series
                    .slice(i + 1)
                    .every((x) => r.values[x.key] === 0);
                  const details = {
                    title: r.label,
                    rows: [
                      { label: `${s.label}`, value: fmt(v), color: SERIES[i] },
                    ],
                  };
                  return (
                    <span
                      key={s.key}
                      tabIndex={0}
                      aria-label={`${r.label}, ${s.label}: ${fmt(v)} ${unit}`}
                      className={cn(
                        'h-full outline-none transition-opacity hover:opacity-80 focus-visible:opacity-80',
                        last && 'rounded-r',
                      )}
                      style={{
                        flexGrow: v,
                        flexBasis: 0,
                        background: SERIES[i],
                      }}
                      onPointerMove={(e) => show(e.currentTarget, details)}
                      onPointerLeave={hide}
                      onFocus={(e) => show(e.currentTarget, details)}
                      onBlur={hide}
                    />
                  );
                })}
              </div>
              <span className="font-medium tabular-nums text-fg">
                {fmt(totals[ri]!)}
              </span>
            </div>
          </li>
        ))}
      </ul>
      <Tooltip tip={tip} />
    </div>
  );
}

/* ------------------------------------------------------------ line chart -- */

/** Lines over time with a crosshair; one shared axis. */
export function LineChart({
  points,
  series,
  xLabel,
}: {
  points: { x: string; values: number[] }[];
  series: { label: string }[];
  xLabel: (x: string) => string;
}) {
  // Drawn at the real width (not scaled), so text stays at its true size.
  const frame = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(640);
  useEffect(() => {
    const el = frame.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setWidth(Math.max(280, Math.round(entry.contentRect.width)));
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  const height = 220;
  const pad = { top: 12, right: 104, bottom: 26, left: 32 };
  const [hover, setHover] = useState<number | null>(null);
  const svg = useRef<SVGSVGElement>(null);

  const max = Math.max(1, ...points.flatMap((p) => p.values));
  const step = niceStep(max);
  const top = Math.ceil(max / step) * step;
  const ticks = Array.from({ length: top / step + 1 }, (_, i) => i * step);
  const innerW = width - pad.left - pad.right;
  const innerH = height - pad.top - pad.bottom;
  const x = (i: number) =>
    pad.left + (points.length <= 1 ? 0 : (i / (points.length - 1)) * innerW);
  const y = (v: number) => pad.top + innerH - (v / top) * innerH;

  const paths = useMemo(
    () =>
      series.map((_, s) =>
        points
          .map((p, i) => `${i === 0 ? 'M' : 'L'}${x(i)},${y(p.values[s]!)}`)
          .join(' '),
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [points, series, top, width],
  );

  // End labels: nudge apart only when they would overlap.
  const last = points.length - 1;
  const ends = series.map((s, i) => ({
    label: s.label,
    value: points[last]?.values[i] ?? 0,
    y: y(points[last]?.values[i] ?? 0),
  }));
  if (ends.length === 2 && Math.abs(ends[0]!.y - ends[1]!.y) < 14) {
    const [a, b] =
      ends[0]!.y <= ends[1]!.y ? [ends[0]!, ends[1]!] : [ends[1]!, ends[0]!];
    const mid = (a.y + b.y) / 2;
    a.y = mid - 7;
    b.y = mid + 7;
  }

  const onMove = (event: React.PointerEvent<SVGSVGElement>) => {
    const rect = svg.current?.getBoundingClientRect();
    if (!rect || points.length === 0) return;
    const px = ((event.clientX - rect.left) / rect.width) * width;
    const i = Math.round(((px - pad.left) / innerW) * (points.length - 1));
    setHover(Math.max(0, Math.min(points.length - 1, i)));
  };

  const hovered = hover === null ? null : points[hover];
  return (
    <div ref={frame} className="relative space-y-3">
      <Legend
        items={series.map((s, i) => ({
          label: s.label,
          color: SERIES[i]!,
          shape: 'line',
        }))}
      />
      <svg
        ref={svg}
        viewBox={`0 0 ${width} ${height}`}
        width={width}
        height={height}
        className="block touch-none"
        role="img"
        aria-label={`${series.map((s) => s.label).join(' and ')} per week`}
        tabIndex={0}
        onPointerMove={onMove}
        onPointerLeave={() => setHover(null)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
            e.preventDefault();
            setHover((h) => {
              const next = (h ?? last) + (e.key === 'ArrowRight' ? 1 : -1);
              return Math.max(0, Math.min(last, next));
            });
          }
        }}
        onBlur={() => setHover(null)}
      >
        {ticks.map((t) => (
          <g key={t}>
            <line
              x1={pad.left}
              x2={pad.left + innerW}
              y1={y(t)}
              y2={y(t)}
              stroke={t === 0 ? AXIS : GRID}
              strokeWidth={1}
            />
            <text
              x={pad.left - 6}
              y={y(t)}
              textAnchor="end"
              dominantBaseline="middle"
              fontSize={10}
              fill={INK_SECONDARY}
              className="tabular-nums"
            >
              {fmt(t)}
            </text>
          </g>
        ))}
        {points.map((p, i) =>
          i % Math.ceil(points.length / 6) === 0 || i === last ? (
            <text
              key={p.x}
              x={x(i)}
              y={height - 6}
              textAnchor="middle"
              fontSize={10}
              fill={INK_SECONDARY}
            >
              {xLabel(p.x)}
            </text>
          ) : null,
        )}
        {hovered && (
          <line
            x1={x(hover!)}
            x2={x(hover!)}
            y1={pad.top}
            y2={pad.top + innerH}
            stroke={AXIS}
            strokeWidth={1}
          />
        )}
        {paths.map((d, i) => (
          <path
            key={series[i]!.label}
            d={d}
            fill="none"
            stroke={SERIES[i]}
            strokeWidth={2}
            strokeLinejoin="round"
            strokeLinecap="round"
          />
        ))}
        {series.map((s, i) => {
          const at = hover ?? last;
          const v = points[at]?.values[i];
          if (v === undefined) return null;
          return (
            <circle
              key={s.label}
              cx={x(at)}
              cy={y(v)}
              r={4}
              fill={SERIES[i]}
              stroke="var(--color-panel)"
              strokeWidth={2}
            />
          );
        })}
        {ends.map((e) => (
          <text
            key={e.label}
            x={x(last) + 10}
            y={e.y}
            dominantBaseline="middle"
            fontSize={11}
            fill="var(--chart-ink)"
          >
            <tspan fontWeight={600}>{fmt(e.value)}</tspan>
            <tspan fill={INK_SECONDARY}> {e.label.toLowerCase()}</tspan>
          </text>
        ))}
      </svg>
      {hovered && (
        <div
          role="status"
          className="pointer-events-none absolute top-8 z-10 rounded-lg border border-border bg-panel px-3 py-2 text-xs shadow-[var(--shadow-pop)]"
          style={{
            left: `${(x(hover!) / width) * 100}%`,
            transform:
              hover! > points.length / 2
                ? 'translateX(calc(-100% - 8px))'
                : 'translateX(8px)',
          }}
        >
          <p className="mb-1 text-fg-subtle">{xLabel(hovered.x)}</p>
          {series.map((s, i) => (
            <p key={s.label} className="flex items-center gap-2">
              <span
                aria-hidden="true"
                className="h-0.5 w-3 rounded-full"
                style={{ background: SERIES[i] }}
              />
              <span className="font-semibold tabular-nums text-fg">
                {fmt(hovered.values[i]!)}
              </span>
              <span className="text-fg-subtle">{s.label}</span>
            </p>
          ))}
        </div>
      )}
    </div>
  );
}

function niceStep(max: number): number {
  const raw = max / 4;
  const power = 10 ** Math.floor(Math.log10(raw));
  const n = raw / power;
  const nice = n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10;
  return Math.max(1, nice * power);
}
