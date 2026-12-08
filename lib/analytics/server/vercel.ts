import { riyadhDayEndMs, riyadhDayStartMs, type ResolvedRange } from "../ranges";
import type { BreakdownRow, LiveResponse, VercelReport, VercelTotals } from "../types";

if (typeof window !== "undefined") {
  throw new Error("vercel.ts يستخدم رمزاً سرياً ويعمل على الخادم فقط.");
}

/**
 * Vercel REST API — Web Analytics (قراءة فقط):
 *   GET https://api.vercel.com/v1/query/web-analytics/visits/count
 *   GET https://api.vercel.com/v1/query/web-analytics/visits/aggregate
 * المرجع: https://vercel.com/docs/rest-api (قسم Web Analytics)
 * الواجهة تقرأ بيئة الإنتاج فقط افتراضياً، فزيارات Preview والتطوير مستبعدة.
 *
 * متغيرات البيئة (خادم فقط):
 *   VERCEL_ANALYTICS_TOKEN   رمز وصول من Account Settings → Tokens (قراءة)
 *   VERCEL_ANALYTICS_PROJECT_ID  معرّف المشروع أو اسمه (افتراضياً VERCEL_PROJECT_ID إن توفر)
 *   VERCEL_ANALYTICS_TEAM_ID     اختياري: معرّف الفريق
 */

const API = "https://api.vercel.com/v1/query/web-analytics";

function config() {
  const token = process.env.VERCEL_ANALYTICS_TOKEN?.trim();
  const projectId = (process.env.VERCEL_ANALYTICS_PROJECT_ID ?? process.env.VERCEL_PROJECT_ID)?.trim();
  const teamId = (process.env.VERCEL_ANALYTICS_TEAM_ID ?? "").trim();
  return token && projectId ? { token, projectId, teamId } : null;
}

export function isVercelConfigured() {
  return Boolean(config());
}

async function vGet(path: string, params: Record<string, string | number>): Promise<unknown> {
  const c = config();
  if (!c) throw new Error("Vercel Analytics غير مضبوط.");
  const qs = new URLSearchParams({ projectId: c.projectId });
  if (c.teamId) qs.set("teamId", c.teamId);
  for (const [k, v] of Object.entries(params)) qs.set(k, String(v));
  const res = await fetch(`${API}/${path}?${qs}`, {
    headers: { Authorization: `Bearer ${c.token}` },
    cache: "no-store",
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = (json as { error?: { message?: string } })?.error?.message ?? `HTTP ${res.status}`;
    if (res.status === 402) throw new Error(`Vercel: هذه البيانات تتطلب خطة مدفوعة (${msg}).`);
    if (res.status === 401 || res.status === 403) throw new Error(`Vercel: الرمز لا يملك صلاحية قراءة الإحصائيات (${msg}).`);
    throw new Error(`Vercel: ${msg}`);
  }
  return json;
}

type AnyRow = Record<string, unknown>;

function num(v: unknown): number {
  const n = typeof v === "number" ? v : typeof v === "string" ? Number(v) : NaN;
  return Number.isFinite(n) ? n : 0;
}

/** يقرأ عدد المشاهدات من صفّ مهما كان اسم الحقل في الاستجابة. */
function rowViews(row: AnyRow): number {
  for (const k of ["pageviews", "pageViews", "count", "total", "views", "value"]) if (k in row) return num(row[k]);
  return 0;
}

function dataRows(json: unknown): AnyRow[] {
  const data = (json as { data?: unknown })?.data;
  return Array.isArray(data) ? (data as AnyRow[]) : [];
}

function totalsOf(json: unknown): VercelTotals {
  const data = (json as { data?: AnyRow })?.data ?? {};
  return { pageViews: num(data.pageviews ?? data.pageViews ?? data.count), visitors: num(data.visitors) };
}

function aggregate(json: unknown, dimKey: string): BreakdownRow[] {
  return dataRows(json)
    .map((r) => ({ label: String(r[dimKey] ?? ""), value: rowViews(r), secondary: "visitors" in r ? num(r.visitors) : undefined }))
    .filter((r) => r.label && r.label !== "null");
}

export async function fetchVercelReport(range: ResolvedRange): Promise<VercelReport> {
  // Vercel يحتفظ ببيانات محدودة حسب الخطة (شهر واحد في Hobby)، فخيار «منذ البداية»
  // يُرسل كما هو، والواجهة تُرجع ما هو متاح.
  const since = riyadhDayStartMs(range.start);
  const until = Math.min(riyadhDayEndMs(range.end), Date.now());
  const span = { since, until };
  const agg = (by: string, limit = 10) => vGet("visits/aggregate", { ...span, by, limit });

  const [current, previous, daily, pages, referrers, countries, devices, browsers, os] = await Promise.all([
    vGet("visits/count", span),
    range.previous
      ? vGet("visits/count", { since: riyadhDayStartMs(range.previous.start), until: riyadhDayEndMs(range.previous.end) })
      : Promise.resolve(null),
    agg(range.days === 1 ? "hour" : "day", 100),
    agg("requestPath", 15),
    agg("referrerHostname", 15),
    agg("country", 15),
    agg("deviceType", 10),
    agg("browserName", 10),
    agg("osName", 10),
  ]);

  const timeseries = dataRows(daily)
    .map((r) => {
      const ts = String(r.timestamp ?? r.hour ?? r.day ?? "");
      const d = new Date(ts);
      const label = Number.isNaN(d.getTime())
        ? ts
        : range.days === 1
          ? new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Riyadh" }).format(d)
          : new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Riyadh" }).format(d);
      return { key: ts, label, pageViews: rowViews(r) };
    })
    .sort((a, b) => a.key.localeCompare(b.key));

  return {
    configured: true,
    ok: true,
    totals: totalsOf(current),
    previousTotals: previous ? totalsOf(previous) : null,
    timeseries,
    pages: aggregate(pages, "requestPath"),
    referrers: aggregate(referrers, "referrerHostname"),
    countries: aggregate(countries, "country"),
    devices: aggregate(devices, "deviceType"),
    browsers: aggregate(browsers, "browserName"),
    os: aggregate(os, "osName"),
  };
}

export async function fetchVercelToday(today: string): Promise<LiveResponse["vercel"]> {
  const json = await vGet("visits/count", { since: riyadhDayStartMs(today), until: Date.now() });
  const t = totalsOf(json);
  return { configured: true, ok: true, todayPageViews: t.pageViews, todayVisitors: t.visitors };
}
