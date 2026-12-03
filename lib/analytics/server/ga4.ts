import { createSign } from "node:crypto";
import { MUNJEZ_EVENT_NAMES } from "../events";
import type { ResolvedRange } from "../ranges";
import type { ArticleRow, BreakdownRow, GA4Report, GA4Totals, LiveResponse, SeriesPoint } from "../types";

if (typeof window !== "undefined") {
  throw new Error("ga4.ts يستخدم مفاتيح سرية ويعمل على الخادم فقط.");
}

/**
 * Google Analytics Data API v1beta (مجاني ضمن الحصص القياسية).
 * المصادقة: حساب خدمة (Service Account) عبر JWT موقّع بـ RS256 — المفتاح
 * يبقى في متغيرات البيئة على الخادم فقط ولا يصل للمتصفح إطلاقاً.
 *
 * متغيرات البيئة:
 *   GA4_PROPERTY_ID            رقم الموقع (Property ID) — أرقام فقط
 *   GA4_SERVICE_ACCOUNT_KEY    محتوى ملف JSON لحساب الخدمة (نصاً أو Base64)
 *   أو بديلاً عنه: GA4_CLIENT_EMAIL + GA4_PRIVATE_KEY
 */

const SCOPE = "https://www.googleapis.com/auth/analytics.readonly";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const API = "https://analyticsdata.googleapis.com/v1beta";

type Credentials = { clientEmail: string; privateKey: string };

function readCredentials(): Credentials | null {
  const raw = process.env.GA4_SERVICE_ACCOUNT_KEY?.trim();
  if (raw) {
    try {
      const json = JSON.parse(raw.startsWith("{") ? raw : Buffer.from(raw, "base64").toString("utf8"));
      if (json.client_email && json.private_key) return { clientEmail: json.client_email, privateKey: json.private_key };
    } catch {
      return null;
    }
  }
  const email = process.env.GA4_CLIENT_EMAIL?.trim();
  const key = process.env.GA4_PRIVATE_KEY?.replace(/\\n/g, "\n").trim();
  if (email && key) return { clientEmail: email, privateKey: key };
  return null;
}

function propertyId(): string | null {
  const id = process.env.GA4_PROPERTY_ID?.trim().replace(/^properties\//, "");
  return id && /^\d+$/.test(id) ? id : null;
}

export function isGA4Configured(): boolean {
  return Boolean(propertyId() && readCredentials());
}

let cachedToken: { token: string; expiresAt: number } | null = null;

function base64url(input: Buffer | string) {
  return Buffer.from(input).toString("base64").replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");
}

let pendingToken: Promise<string> | null = null;

/** طلبات متوازية تتشارك طلب رمز واحد بدل أن يطلب كل منها رمزاً جديداً. */
function getAccessToken(): Promise<string> {
  if (cachedToken && cachedToken.expiresAt - 60_000 > Date.now()) return Promise.resolve(cachedToken.token);
  pendingToken ??= requestAccessToken().finally(() => {
    pendingToken = null;
  });
  return pendingToken;
}

async function requestAccessToken(): Promise<string> {
  const creds = readCredentials();
  if (!creds) throw new Error("بيانات حساب خدمة Google غير مكتملة.");

  const now = Math.floor(Date.now() / 1000);
  const header = base64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claims = base64url(JSON.stringify({ iss: creds.clientEmail, scope: SCOPE, aud: TOKEN_URL, iat: now, exp: now + 3600 }));
  const signer = createSign("RSA-SHA256");
  signer.update(`${header}.${claims}`);
  const signature = base64url(signer.sign(creds.privateKey));

  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: `${header}.${claims}.${signature}`,
    }),
    cache: "no-store",
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || !json.access_token) {
    throw new Error(`فشل الحصول على رمز Google (${res.status}): ${json.error_description ?? json.error ?? "خطأ غير معروف"}`);
  }
  cachedToken = { token: json.access_token, expiresAt: Date.now() + (json.expires_in ?? 3600) * 1000 };
  return cachedToken.token;
}

async function gaPost<T>(method: string, body: unknown): Promise<T> {
  const id = propertyId();
  if (!id) throw new Error("GA4_PROPERTY_ID غير مضبوط.");
  const token = await getAccessToken();
  const res = await fetch(`${API}/properties/${id}:${method}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
    cache: "no-store",
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = json?.error?.message ?? `HTTP ${res.status}`;
    if (res.status === 403) throw new Error(`لا يملك حساب الخدمة صلاحية قراءة هذا الموقع في GA4: ${msg}`);
    if (res.status === 429) throw new Error("تجاوزت حصة GA4 المجانية مؤقتاً، أعد المحاولة لاحقاً.");
    throw new Error(`GA4: ${msg}`);
  }
  return json as T;
}

// ---------- أدوات قراءة التقارير ----------

type GAReport = {
  dimensionHeaders?: { name: string }[];
  metricHeaders?: { name: string }[];
  rows?: { dimensionValues?: { value: string }[]; metricValues?: { value: string }[] }[];
  totals?: { dimensionValues?: { value: string }[]; metricValues?: { value: string }[] }[];
};

type Row = Record<string, string> & { __m: Record<string, number> };

function rowsOf(report: GAReport | undefined): Row[] {
  if (!report?.rows) return [];
  const dims = report.dimensionHeaders?.map((h) => h.name) ?? [];
  const mets = report.metricHeaders?.map((h) => h.name) ?? [];
  return report.rows.map((r) => {
    const row = { __m: {} } as Row;
    dims.forEach((d, i) => (row[d] = r.dimensionValues?.[i]?.value ?? ""));
    mets.forEach((m, i) => (row.__m[m] = Number(r.metricValues?.[i]?.value ?? 0)));
    return row;
  });
}

function totalOf(report: GAReport | undefined, metric: string): number {
  const idx = report?.metricHeaders?.findIndex((h) => h.name === metric) ?? -1;
  if (idx < 0) return 0;
  return Number(report?.totals?.[0]?.metricValues?.[idx]?.value ?? 0);
}

const dim = (name: string) => ({ name });
const met = (name: string) => ({ name });
const desc = (metric: string) => [{ metric: { metricName: metric }, desc: true }];
const inList = (field: string, values: readonly string[]) => ({ filter: { fieldName: field, inListFilter: { values: [...values] } } });
const beginsWith = (field: string, value: string) => ({ filter: { fieldName: field, stringFilter: { matchType: "BEGINS_WITH", value } } });
const notAdmin = { notExpression: beginsWith("pagePath", "/admin") };

const NOT_SET = new Set(["(not set)", "(other)", ""]);
function breakdown(rows: Row[], labelDim: string, metric: string, opts: { secondaryDim?: string } = {}): BreakdownRow[] {
  return rows
    .filter((r) => !NOT_SET.has(r[labelDim]))
    .map((r) => ({ label: r[labelDim], value: r.__m[metric] ?? 0, extra: opts.secondaryDim ? r[opts.secondaryDim] : undefined }));
}

const TOTAL_METRICS = ["totalUsers", "newUsers", "activeUsers", "screenPageViews", "sessions", "userEngagementDuration", "engagementRate"];

function totalsFrom(m: Record<string, number> | undefined): GA4Totals {
  const g = (k: string) => m?.[k] ?? 0;
  return {
    totalUsers: g("totalUsers"),
    newUsers: g("newUsers"),
    activeUsers: g("activeUsers"),
    pageViews: g("screenPageViews"),
    sessions: g("sessions"),
    avgEngagementSeconds: g("activeUsers") > 0 ? g("userEngagementDuration") / g("activeUsers") : 0,
    engagementRate: g("engagementRate"),
  };
}

function hourLabel(dateHour: string) {
  return `${dateHour.slice(8, 10)}:00`;
}
function dayLabel(date: string) {
  return `${date.slice(0, 4)}-${date.slice(4, 6)}-${date.slice(6, 8)}`;
}

// ---------- التقرير الرئيسي ----------

export async function fetchGA4Report(range: ResolvedRange): Promise<GA4Report> {
  const dateRanges = [{ startDate: range.start, endDate: range.end }];
  const withPrev = range.previous
    ? [...dateRanges, { startDate: range.previous.start, endDate: range.previous.end }]
    : dateRanges;
  const hourly = range.days === 1;
  const timeDim = hourly ? "dateHour" : "date";
  const base = { dateRanges, dimensionFilter: notAdmin };

  const batch1 = {
    requests: [
      { dateRanges: withPrev, metrics: TOTAL_METRICS.map(met), dimensionFilter: notAdmin },
      { ...base, dimensions: [dim(timeDim)], metrics: [met("activeUsers"), met("screenPageViews")], orderBys: [{ dimension: { dimensionName: timeDim } }], limit: 400 },
      { ...base, dimensions: [dim("newVsReturning")], metrics: [met("activeUsers")] },
      { ...base, dimensions: [dim("countryId")], metrics: [met("activeUsers")], orderBys: desc("activeUsers"), limit: 15 },
      { ...base, dimensions: [dim("city"), dim("countryId")], metrics: [met("activeUsers")], orderBys: desc("activeUsers"), limit: 15 },
    ],
  };
  const batch2 = {
    requests: [
      { ...base, dimensions: [dim("sessionDefaultChannelGroup")], metrics: [met("sessions")], orderBys: desc("sessions"), limit: 15 },
      { ...base, dimensions: [dim("sessionSource")], metrics: [met("sessions")], orderBys: desc("sessions"), limit: 15 },
      { ...base, dimensions: [dim("deviceCategory")], metrics: [met("activeUsers")], orderBys: desc("activeUsers") },
      { ...base, dimensions: [dim("browser")], metrics: [met("activeUsers")], orderBys: desc("activeUsers"), limit: 10 },
      { ...base, dimensions: [dim("pagePath"), dim("pageTitle")], metrics: [met("screenPageViews"), met("activeUsers")], orderBys: desc("screenPageViews"), limit: 20 },
    ],
  };
  const batch3 = {
    requests: [
      { dateRanges, dimensions: [dim("eventName")], metrics: [met("eventCount"), met("totalUsers")], dimensionFilter: inList("eventName", MUNJEZ_EVENT_NAMES) },
      { dateRanges, dimensions: [dim("pagePath"), dim("pageTitle")], metrics: [met("screenPageViews"), met("activeUsers")], dimensionFilter: beginsWith("pagePath", "/articles/"), orderBys: desc("screenPageViews"), limit: 25 },
      { dateRanges, dimensions: [dim("pagePath"), dim("eventName")], metrics: [met("eventCount")], dimensionFilter: inList("eventName", ["article_view", "article_complete"]), limit: 500 },
      { dateRanges, dimensions: [dim("pagePath"), dim("pageTitle")], metrics: [met("screenPageViews"), met("totalUsers")], dimensionFilter: beginsWith("pagePath", "/champions"), orderBys: desc("screenPageViews"), metricAggregations: ["TOTAL"], limit: 20 },
      { dateRanges, dimensions: [dim("pagePath"), dim("pageTitle"), dim("eventName")], metrics: [met("eventCount")], dimensionFilter: inList("eventName", ["podcast_play", "podcast_complete"]), limit: 200 },
    ],
  };

  const [r1, r2, r3] = await Promise.all([
    gaPost<{ reports: GAReport[] }>("batchRunReports", batch1),
    gaPost<{ reports: GAReport[] }>("batchRunReports", batch2),
    gaPost<{ reports: GAReport[] }>("batchRunReports", batch3),
  ]);
  const [totalsR, seriesR, nvrR, countryR, cityR] = r1.reports ?? [];
  const [channelR, sourceR, deviceR, browserR, pagesR] = r2.reports ?? [];
  const [eventsR, articlesR, funnelR, championsR, podcastR] = r3.reports ?? [];

  // الإجماليات: مع فترتين يضيف GA بُعد dateRange تلقائياً (date_range_0 / date_range_1)
  const totalsRows = rowsOf(totalsR);
  const cur = totalsRows.find((r) => r.dateRange === "date_range_0") ?? totalsRows[0];
  const prev = totalsRows.find((r) => r.dateRange === "date_range_1");

  const timeseries: SeriesPoint[] = rowsOf(seriesR).map((r) => ({
    key: r[timeDim],
    label: hourly ? hourLabel(r[timeDim]) : dayLabel(r[timeDim]),
    users: r.__m.activeUsers,
    pageViews: r.__m.screenPageViews,
  }));

  const nvr = { new: 0, returning: 0 };
  for (const r of rowsOf(nvrR)) {
    if (r.newVsReturning === "new") nvr.new = r.__m.activeUsers;
    if (r.newVsReturning === "returning") nvr.returning = r.__m.activeUsers;
  }

  const events: Record<string, { count: number; users: number }> = {};
  for (const name of MUNJEZ_EVENT_NAMES) events[name] = { count: 0, users: 0 };
  for (const r of rowsOf(eventsR)) events[r.eventName] = { count: r.__m.eventCount, users: r.__m.totalUsers };

  const funnel = new Map<string, { starts: number; completions: number }>();
  for (const r of rowsOf(funnelR)) {
    const f = funnel.get(r.pagePath) ?? { starts: 0, completions: 0 };
    if (r.eventName === "article_view") f.starts += r.__m.eventCount;
    if (r.eventName === "article_complete") f.completions += r.__m.eventCount;
    funnel.set(r.pagePath, f);
  }
  const articleMap = new Map<string, ArticleRow>();
  for (const r of rowsOf(articlesR)) {
    const existing = articleMap.get(r.pagePath);
    if (existing) {
      existing.views += r.__m.screenPageViews;
      existing.users += r.__m.activeUsers;
      continue;
    }
    const f = funnel.get(r.pagePath);
    articleMap.set(r.pagePath, {
      path: r.pagePath,
      title: cleanTitle(r.pageTitle),
      views: r.__m.screenPageViews,
      users: r.__m.activeUsers,
      starts: f?.starts ?? 0,
      completions: f?.completions ?? 0,
    });
  }

  const podcastMap = new Map<string, { path: string; title: string; plays: number; completes: number }>();
  for (const r of rowsOf(podcastR)) {
    const p = podcastMap.get(r.pagePath) ?? { path: r.pagePath, title: cleanTitle(r.pageTitle), plays: 0, completes: 0 };
    if (r.eventName === "podcast_play") p.plays += r.__m.eventCount;
    if (r.eventName === "podcast_complete") p.completes += r.__m.eventCount;
    podcastMap.set(r.pagePath, p);
  }

  return {
    configured: true,
    ok: true,
    totals: totalsFrom(cur?.__m),
    previousTotals: range.previous ? totalsFrom(prev?.__m) : null,
    granularity: hourly ? "hour" : "day",
    timeseries,
    newVsReturning: nvr,
    countries: breakdown(rowsOf(countryR), "countryId", "activeUsers"),
    cities: breakdown(rowsOf(cityR), "city", "activeUsers", { secondaryDim: "countryId" }),
    channels: breakdown(rowsOf(channelR), "sessionDefaultChannelGroup", "sessions"),
    sources: breakdown(rowsOf(sourceR), "sessionSource", "sessions"),
    devices: breakdown(rowsOf(deviceR), "deviceCategory", "activeUsers"),
    browsers: breakdown(rowsOf(browserR), "browser", "activeUsers"),
    topPages: rowsOf(pagesR).map((r) => ({ path: r.pagePath, title: cleanTitle(r.pageTitle), views: r.__m.screenPageViews, users: r.__m.activeUsers })),
    topArticles: [...articleMap.values()].sort((a, b) => b.views - a.views).slice(0, 15),
    munjez: {
      events,
      champions: {
        views: totalOf(championsR, "screenPageViews"),
        users: totalOf(championsR, "totalUsers"),
        pages: rowsOf(championsR).map((r) => ({ path: r.pagePath, title: cleanTitle(r.pageTitle), views: r.__m.screenPageViews })),
      },
      podcastEpisodes: [...podcastMap.values()].sort((a, b) => b.plays - a.plays).slice(0, 15),
    },
  };
}

function cleanTitle(title: string): string {
  return (title || "").replace(/\s*\|\s*رحلة مُنجِز.*$/, "").trim() || "(بدون عنوان)";
}

// ---------- المباشر + اليوم ----------

export async function fetchGA4Live(today: string): Promise<LiveResponse["ga4"]> {
  const [realtime, byPage, todayReport] = await Promise.all([
    gaPost<GAReport>("runRealtimeReport", {
      dimensions: [dim("countryId")],
      metrics: [met("activeUsers")],
      metricAggregations: ["TOTAL"],
      orderBys: desc("activeUsers"),
      limit: 10,
    }),
    gaPost<GAReport>("runRealtimeReport", {
      dimensions: [dim("unifiedScreenName")],
      metrics: [met("activeUsers")],
      orderBys: desc("activeUsers"),
      limit: 10,
    }),
    gaPost<GAReport>("runReport", {
      dateRanges: [{ startDate: today, endDate: today }],
      metrics: [met("totalUsers"), met("screenPageViews")],
      dimensionFilter: notAdmin,
    }),
  ]);
  const t = rowsOf(todayReport)[0]?.__m;
  return {
    configured: true,
    ok: true,
    activeUsers30m: totalOf(realtime, "activeUsers"),
    activeByCountry: breakdown(rowsOf(realtime), "countryId", "activeUsers"),
    activeByPage: rowsOf(byPage).map((r) => ({ label: cleanTitle(r.unifiedScreenName), value: r.__m.activeUsers })),
    todayUsers: t?.totalUsers ?? 0,
    todayPageViews: t?.screenPageViews ?? 0,
  };
}
