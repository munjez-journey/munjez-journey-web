"use client";

import { useState, type ReactNode } from "react";
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { BreakdownRow, SourceStatus } from "@/lib/analytics/types";
import { fmt, fmtPct, growth } from "../_lib/format";

export const GREEN = "#2B4F12";
export const CREAM = "#F5F0E8";
export const GOLD = "#C08A2E";

export type SourceKey = "ga4" | "vercel" | "supabase";
export const SOURCE_LABEL: Record<SourceKey, string> = {
  ga4: "Google Analytics 4",
  vercel: "Vercel Analytics",
  supabase: "قاعدة البيانات",
};
const SOURCE_SHORT: Record<SourceKey, string> = { ga4: "GA4", vercel: "Vercel", supabase: "Supabase" };

export function SourceTag({ source }: { source: SourceKey }) {
  return (
    <span
      className="inline-flex items-center border px-1.5 py-0.5 text-[10px] font-medium leading-none tracking-wide"
      style={{ borderColor: "rgba(43,79,18,.25)", color: GREEN, background: "rgba(43,79,18,.06)" }}
      title={`المصدر: ${SOURCE_LABEL[source]}`}
      dir="ltr"
    >
      {SOURCE_SHORT[source]}
    </span>
  );
}

export function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`border border-[#E4DCCD] bg-white p-4 sm:p-5 ${className}`}>{children}</div>;
}

export function CardTitle({ title, source, right }: { title: string; source?: SourceKey; right?: ReactNode }) {
  return (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
      <div className="flex items-center gap-2">
        <h3 className="text-sm font-semibold text-[#1d2a14]">{title}</h3>
        {source && <SourceTag source={source} />}
      </div>
      {right}
    </div>
  );
}

export function SectionHeading({ title, description }: { title: string; description?: string }) {
  return (
    <div className="mb-4 mt-10 first:mt-0">
      <h2 className="text-lg font-semibold" style={{ color: GREEN }}>
        {title}
      </h2>
      {description && <p className="mt-1 text-xs leading-relaxed text-[#6b6458]">{description}</p>}
    </div>
  );
}

export function GrowthBadge({ current, previous }: { current?: number; previous?: number | null }) {
  const g = growth(current, previous);
  if (previous === null || previous === undefined) return null;
  if (g === null) {
    return <span className="text-xs text-[#6b6458]">لا بيانات في الفترة السابقة</span>;
  }
  const up = g > 0.05;
  const down = g < -0.05;
  const color = up ? GREEN : down ? "#9B2C2C" : "#6b6458";
  return (
    <span className="inline-flex items-center gap-1 text-xs font-medium" style={{ color }} dir="ltr">
      <span aria-hidden="true">{up ? "▲" : down ? "▼" : "●"}</span>
      {fmtPct(Math.abs(g))}
      <span className="sr-only">{up ? "ارتفاع" : down ? "انخفاض" : "ثبات"} مقارنة بالفترة السابقة</span>
    </span>
  );
}

export function KpiCard({
  label,
  value,
  source,
  current,
  previous,
  hint,
  accent = false,
}: {
  label: string;
  value: string;
  source: SourceKey;
  current?: number;
  previous?: number | null;
  hint?: string;
  accent?: boolean;
}) {
  return (
    <div
      className="flex min-h-[118px] flex-col justify-between border p-4"
      style={accent ? { background: GREEN, borderColor: GREEN, color: CREAM } : { background: "#fff", borderColor: "#E4DCCD" }}
    >
      <div className="flex items-start justify-between gap-2">
        <p className="text-xs leading-snug" style={{ color: accent ? "rgba(245,240,232,.85)" : "#6b6458" }}>
          {label}
        </p>
        {!accent && <SourceTag source={source} />}
        {accent && (
          <span className="border px-1.5 py-0.5 text-[10px] leading-none" style={{ borderColor: "rgba(245,240,232,.4)" }} dir="ltr">
            {source === "ga4" ? "GA4" : source === "vercel" ? "Vercel" : "Supabase"}
          </span>
        )}
      </div>
      <p className="mt-2 text-3xl font-semibold tabular-nums" style={{ color: accent ? CREAM : "#1d2a14" }}>
        {value}
      </p>
      <div className="mt-1 flex min-h-[18px] flex-wrap items-center gap-2">
        {accent ? null : <GrowthBadge current={current} previous={previous} />}
        {hint && <span className="text-[11px]" style={{ color: accent ? "rgba(245,240,232,.75)" : "#8a8273" }}>{hint}</span>}
      </div>
    </div>
  );
}

export function SourceNotice({ source, status, setup }: { source: SourceKey; status: SourceStatus; setup: ReactNode }) {
  if (status.ok) return null;
  return (
    <div className="border border-dashed border-[#d8ccb6] bg-[#FBF8F2] p-4 text-sm leading-relaxed text-[#4a4438]">
      <div className="mb-1 flex items-center gap-2 font-semibold">
        <SourceTag source={source} />
        {status.configured ? "تعذر جلب البيانات" : "غير مربوط بعد"}
      </div>
      {status.configured ? <p className="text-[#9B2C2C]">{status.error}</p> : setup}
    </div>
  );
}

export function EmptyRows() {
  return <p className="py-6 text-center text-xs text-[#8a8273]">لا توجد بيانات في هذه الفترة.</p>;
}

/** قائمة ترتيبية بشريط أفقي بلون واحد (حجم فقط، لا هوية) */
export function BarList({ rows, format = (l: string) => l, valueLabel }: { rows: BreakdownRow[]; format?: (label: string, row: BreakdownRow) => string; valueLabel?: string }) {
  if (!rows.length) return <EmptyRows />;
  const max = Math.max(...rows.map((r) => r.value), 1);
  const total = rows.reduce((a, r) => a + r.value, 0) || 1;
  return (
    <ul className="space-y-2.5" aria-label={valueLabel}>
      {rows.map((r, i) => (
        <li key={`${r.label}-${i}`} className="group" title={`${format(r.label, r)}: ${fmt(r.value)}`}>
          <div className="mb-1 flex items-baseline justify-between gap-3 text-[13px]">
            <span className="min-w-0 truncate text-[#2b2a24]">{format(r.label, r)}</span>
            <span className="shrink-0 tabular-nums text-[#2b2a24]">
              {fmt(r.value)} <span className="text-[11px] text-[#8a8273]">({fmtPct((r.value / total) * 100)})</span>
            </span>
          </div>
          <div className="h-1.5 w-full bg-[#F1EBDF]">
            <div className="h-full rounded-e-[2px] transition-opacity group-hover:opacity-80" style={{ width: `${(r.value / max) * 100}%`, background: GREEN }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

/** بطاقة توزيع تعرض مصدراً واحداً في كل مرة (لا نجمع أرقام المنصتين) */
export function BreakdownCard({
  title,
  options,
}: {
  title: string;
  options: { source: SourceKey; rows?: BreakdownRow[]; format?: (label: string, row: BreakdownRow) => string; note?: string }[];
}) {
  const available = options.filter((o) => o.rows);
  const [active, setActive] = useState(0);
  const current = available[Math.min(active, available.length - 1)];
  return (
    <Card>
      <CardTitle
        title={title}
        source={available.length <= 1 ? (current?.source ?? options[0]?.source) : undefined}
        right={
          available.length > 1 ? (
            <div className="flex border border-[#E4DCCD] text-[11px]" role="tablist" aria-label="مصدر البيانات">
              {available.map((o, i) => (
                <button
                  key={o.source}
                  role="tab"
                  aria-selected={i === active}
                  onClick={() => setActive(i)}
                  className="px-2.5 py-1 transition-colors"
                  style={i === active ? { background: GREEN, color: CREAM } : { color: "#4a4438" }}
                  dir="ltr"
                >
                  {SOURCE_SHORT[o.source]}
                </button>
              ))}
            </div>
          ) : null
        }
      />
      {current ? (
        <BarList rows={current.rows!} format={current.format} />
      ) : (
        <p className="py-6 text-center text-xs text-[#8a8273]">يظهر بعد ربط {options.map((o) => SOURCE_LABEL[o.source]).join(" أو ")}.</p>
      )}
      {current?.note && <p className="mt-3 text-[11px] text-[#8a8273]">{current.note}</p>}
    </Card>
  );
}

export function TrafficChart({ data, label }: { data: { label: string; value: number }[]; label: string }) {
  if (!data.length) return <EmptyRows />;
  return (
    <div className="h-64 w-full sm:h-72" dir="ltr" role="img" aria-label={`رسم بياني: ${label}`}>
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 8, right: 4, bottom: 0, left: 4 }}>
          <defs>
            <linearGradient id="mjFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={GREEN} stopOpacity={0.22} />
              <stop offset="100%" stopColor={GREEN} stopOpacity={0.02} />
            </linearGradient>
          </defs>
          <CartesianGrid vertical={false} stroke="#EFE8DB" />
          <XAxis dataKey="label" reversed tick={{ fontSize: 11, fill: "#8a8273" }} tickLine={false} axisLine={{ stroke: "#E4DCCD" }} minTickGap={24} />
          <YAxis orientation="right" allowDecimals={false} tick={{ fontSize: 11, fill: "#8a8273" }} tickLine={false} axisLine={false} width={40} />
          <Tooltip
            cursor={{ stroke: GREEN, strokeOpacity: 0.3 }}
            contentStyle={{ border: "1px solid #E4DCCD", borderRadius: 0, fontSize: 12, direction: "rtl" }}
            formatter={(v) => [fmt(Number(v)), label]}
          />
          <Area type="monotone" dataKey="value" stroke={GREEN} strokeWidth={2} fill="url(#mjFill)" activeDot={{ r: 4, stroke: "#fff", strokeWidth: 2 }} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

/** شريط مقسّم لفئتين (جدد/عائدون) مع تسميات مباشرة */
export function SplitBar({ a, b }: { a: { label: string; value: number }; b: { label: string; value: number } }) {
  const total = a.value + b.value;
  if (!total) return <EmptyRows />;
  const pa = (a.value / total) * 100;
  return (
    <div>
      <div className="flex h-3 w-full gap-[2px]" role="img" aria-label={`${a.label} ${fmtPct(pa)}، ${b.label} ${fmtPct(100 - pa)}`}>
        <div style={{ width: `${pa}%`, background: GREEN }} className="rounded-s-[3px]" />
        <div style={{ width: `${100 - pa}%`, background: GOLD }} className="rounded-e-[3px]" />
      </div>
      <div className="mt-3 flex justify-between text-[13px]">
        <span className="flex items-center gap-2">
          <i className="inline-block size-2.5" style={{ background: GREEN }} /> {a.label}: <b className="tabular-nums">{fmt(a.value)}</b>
          <span className="text-[#8a8273]">({fmtPct(pa)})</span>
        </span>
        <span className="flex items-center gap-2">
          <i className="inline-block size-2.5" style={{ background: GOLD }} /> {b.label}: <b className="tabular-nums">{fmt(b.value)}</b>
          <span className="text-[#8a8273]">({fmtPct(100 - pa)})</span>
        </span>
      </div>
    </div>
  );
}

export function Table({ head, rows }: { head: string[]; rows: (string | number | ReactNode)[][] }) {
  if (!rows.length) return <EmptyRows />;
  return (
    <div className="-mx-4 overflow-x-auto sm:mx-0">
      <table className="w-full min-w-[520px] text-[13px]">
        <thead>
          <tr className="border-b border-[#E4DCCD] text-right text-[11px] text-[#8a8273]">
            {head.map((h, i) => (
              <th key={h} className={`px-4 py-2 font-medium sm:px-2 ${i > 0 ? "text-left" : ""}`}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="border-b border-[#F1EBDF] last:border-0 hover:bg-[#FBF8F2]">
              {r.map((c, j) => (
                <td key={j} className={`px-4 py-2.5 sm:px-2 ${j > 0 ? "text-left tabular-nums" : ""}`}>
                  {c}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
