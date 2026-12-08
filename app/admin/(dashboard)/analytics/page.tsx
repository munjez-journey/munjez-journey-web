"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { RANGE_OPTIONS, todayInRiyadh, addDays, type RangeKey } from "@/lib/analytics/ranges";
import type { AnalyticsResponse, LiveResponse } from "@/lib/analytics/types";
import {
  BarList,
  BreakdownCard,
  Card,
  CardTitle,
  CREAM,
  GREEN,
  KpiCard,
  SectionHeading,
  SourceNotice,
  SourceTag,
  SplitBar,
  Table,
  TrafficChart,
} from "./_components/ui";
import { channelName, countryName, deviceName, fmt, fmtDuration, fmtPct, sourceName } from "./_lib/format";
import { buildCsv, downloadCsv } from "./_lib/csv";

const LIVE_REFRESH_MS = 60_000;

type ChartKey = "ga4-users" | "ga4-views" | "vercel-views";

function pct(part: number, whole: number) {
  return whole > 0 ? (part / whole) * 100 : 0;
}

export default function AnalyticsPage() {
  const today = todayInRiyadh();
  const [range, setRange] = useState<RangeKey>("30d");
  const [from, setFrom] = useState(addDays(today, -13));
  const [to, setTo] = useState(today);
  const [data, setData] = useState<AnalyticsResponse | null>(null);
  const [live, setLive] = useState<LiveResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [chart, setChart] = useState<ChartKey>("ga4-users");
  const [pageSource, setPageSource] = useState<"ga4" | "vercel">("ga4");

  const load = useCallback(
    async (refresh = false) => {
      setLoading(true);
      setError(null);
      const qs = new URLSearchParams({ range });
      if (range === "custom") {
        qs.set("from", from);
        qs.set("to", to);
      }
      if (refresh) qs.set("refresh", "1");
      try {
        const res = await fetch(`/api/admin/analytics?${qs}`, { cache: "no-store" });
        const json = await res.json();
        if (!res.ok) throw new Error(json.error ?? `HTTP ${res.status}`);
        setData(json as AnalyticsResponse);
      } catch (e) {
        setError(e instanceof Error ? e.message : "تعذر تحميل الإحصائيات.");
      } finally {
        setLoading(false);
      }
    },
    [range, from, to]
  );

  const loadLive = useCallback(async () => {
    try {
      const res = await fetch("/api/admin/analytics/live", { cache: "no-store" });
      if (res.ok) setLive((await res.json()) as LiveResponse);
    } catch {
      // نتجاهل: سيُعاد المحاولة في الدورة التالية
    }
  }, []);

  useEffect(() => {
    if (range !== "custom") load();
  }, [range, load]);

  useEffect(() => {
    loadLive();
    const id = setInterval(() => {
      if (document.visibilityState === "visible") loadLive();
    }, LIVE_REFRESH_MS);
    return () => clearInterval(id);
  }, [loadLive]);

  const ga4 = data?.ga4;
  const vercel = data?.vercel;
  const supa = data?.supabase;
  const t = ga4?.totals;
  const pt = ga4?.previousTotals ?? null;
  const ev = ga4?.munjez?.events ?? {};
  const evCount = (name: string) => ev[name]?.count ?? 0;

  const chartOptions: { key: ChartKey; label: string; enabled: boolean }[] = [
    { key: "ga4-users", label: "الزوار · GA4", enabled: Boolean(ga4?.ok) },
    { key: "ga4-views", label: "المشاهدات · GA4", enabled: Boolean(ga4?.ok) },
    { key: "vercel-views", label: "المشاهدات · Vercel", enabled: Boolean(vercel?.ok) },
  ];
  const activeChart: ChartKey = chartOptions.find((o) => o.key === chart && o.enabled)?.key ?? chartOptions.find((o) => o.enabled)?.key ?? chart;

  const chartData = useMemo(() => {
    const chart = activeChart;
    if (chart === "vercel-views") return (vercel?.timeseries ?? []).map((p) => ({ label: p.label, value: p.pageViews }));
    return (ga4?.timeseries ?? []).map((p) => ({ label: p.label, value: chart === "ga4-users" ? p.users : p.pageViews }));
  }, [activeChart, ga4, vercel]);

  function exportCsv() {
    if (!data) return;
    downloadCsv(`munjez-analytics_${data.range.start}_${data.range.end}.csv`, buildCsv(data, live));
  }

  const nothingConfigured = data && !ga4?.configured && !vercel?.configured;

  return (
    <div className="mx-auto max-w-7xl" style={{ ["--mj-green" as string]: GREEN }}>
      {/* الرأس وأدوات التصفية */}
      <div className="-mx-4 -mt-4 mb-6 border-b border-[#E4DCCD] px-4 pb-5 pt-4 md:-mx-10 md:-mt-10 md:px-10 md:pt-8" style={{ background: CREAM }}>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold" style={{ color: GREEN }}>
              الإحصائيات
            </h1>
            <p className="mt-1 text-xs text-[#6b6458]">
              نمو المنصة وسلوك الزوار وأداء المحتوى — كل رقم موسوم بمصدره، ولا تُجمع أرقام المنصات معاً.
            </p>
          </div>
          <div className="flex gap-2">
            <button
              onClick={() => load(true)}
              disabled={loading}
              className="border px-3 py-2 text-xs transition-opacity hover:opacity-80 disabled:opacity-50"
              style={{ borderColor: GREEN, color: GREEN }}
            >
              {loading ? "جارٍ التحميل…" : "تحديث"}
            </button>
            <button
              onClick={exportCsv}
              disabled={!data || loading}
              className="px-3 py-2 text-xs transition-opacity hover:opacity-90 disabled:opacity-50"
              style={{ background: GREEN, color: CREAM }}
            >
              تصدير CSV
            </button>
          </div>
        </div>

        <div className="mt-5 flex flex-wrap items-center gap-2">
          <div className="flex max-w-full flex-wrap border border-[#d8ccb6] bg-white" role="radiogroup" aria-label="الفترة الزمنية">
            {RANGE_OPTIONS.map((o) => (
              <button
                key={o.key}
                role="radio"
                aria-checked={range === o.key}
                onClick={() => setRange(o.key)}
                className="px-3 py-2 text-xs transition-colors"
                style={range === o.key ? { background: GREEN, color: CREAM } : { color: "#4a4438" }}
              >
                {o.label}
              </button>
            ))}
          </div>
          {range === "custom" && (
            <form
              className="flex flex-wrap items-center gap-2 text-xs"
              onSubmit={(e) => {
                e.preventDefault();
                load();
              }}
            >
              <label className="flex items-center gap-1">
                من
                <input type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} className="border border-[#d8ccb6] bg-white px-2 py-1.5" dir="ltr" />
              </label>
              <label className="flex items-center gap-1">
                إلى
                <input type="date" value={to} min={from} max={today} onChange={(e) => setTo(e.target.value)} className="border border-[#d8ccb6] bg-white px-2 py-1.5" dir="ltr" />
              </label>
              <button type="submit" className="px-3 py-1.5" style={{ background: GREEN, color: CREAM }}>
                عرض
              </button>
            </form>
          )}
          {data && (
            <span className="text-[11px] text-[#6b6458]">
              {data.range.key === "all" ? (
                <>
                  حتى <bdi>{data.range.end}</bdi>
                </>
              ) : (
                <>
                  من <bdi>{data.range.start}</bdi> إلى <bdi>{data.range.end}</bdi>
                </>
              )}
              {data.range.previous && (
                <>
                  {" "}· مقارنة بـ <bdi>{data.range.previous.start}</bdi> إلى <bdi>{data.range.previous.end}</bdi>
                </>
              )}
            </span>
          )}
        </div>
      </div>

      {error && <p className="mb-6 border border-[#e8c4c4] bg-[#fdf3f3] p-3 text-sm text-[#9B2C2C]">{error}</p>}
      {!data && loading && <p className="py-20 text-center text-sm text-[#6b6458]">جارٍ تحميل الإحصائيات…</p>}

      {data && (
        <div className={loading ? "opacity-60 transition-opacity" : "transition-opacity"}>
          {nothingConfigured && (
            <div className="mb-6 border p-4 text-sm leading-relaxed" style={{ borderColor: GREEN, background: "#fff" }}>
              لم يُربط أي مصدر إحصائيات بعد. أضف متغيرات البيئة الموضحة أدناه في Vercel ثم أعد النشر. لا تعرض هذه الصفحة أي أرقام
              تجريبية.
            </div>
          )}

          {/* مباشر واليوم */}
          <SectionHeading title="الآن واليوم" description="يتحدّث تلقائياً كل دقيقة. «اليوم» بتوقيت الرياض ولا يتأثر بالفترة المختارة." />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="flex min-h-[118px] flex-col justify-between border p-4" style={{ background: GREEN, borderColor: GREEN, color: CREAM }}>
              <div className="flex items-center justify-between">
                <p className="flex items-center gap-2 text-xs">
                  <span className="relative inline-flex size-2">
                    <span className="absolute inline-flex size-full animate-ping rounded-full bg-[#9fd17a] opacity-75" />
                    <span className="relative inline-flex size-2 rounded-full bg-[#9fd17a]" />
                  </span>
                  المتواجدون الآن (آخر 30 دقيقة)
                </p>
                <span className="border px-1.5 py-0.5 text-[10px] leading-none" style={{ borderColor: "rgba(245,240,232,.4)" }} dir="ltr">
                  GA4
                </span>
              </div>
              <p className="mt-2 text-4xl font-semibold tabular-nums">{live?.ga4.ok ? fmt(live.ga4.activeUsers30m) : "—"}</p>
              <p className="text-[11px] opacity-75">
                {live?.ga4.ok ? (live.ga4.activeByCountry ?? []).slice(0, 3).map((c) => `${countryName(c.label)} ${c.value}`).join(" · ") || "لا أحد الآن" : live?.ga4.error ?? "يتطلب ربط GA4"}
              </p>
            </div>
            <KpiCard label="زوار اليوم" source="ga4" value={live?.ga4.ok ? fmt(live.ga4.todayUsers) : "—"} hint={live?.ga4.ok ? `${fmt(live.ga4.todayPageViews)} مشاهدة` : undefined} />
            <KpiCard label="زوار اليوم" source="vercel" value={live?.vercel.ok ? fmt(live.vercel.todayVisitors) : "—"} hint={live?.vercel.ok ? `${fmt(live.vercel.todayPageViews)} مشاهدة` : live?.vercel.error} />
          </div>

          {/* المؤشرات الرئيسية — GA4 */}
          <SectionHeading title="المؤشرات الرئيسية" description="نسبة النمو مقارنة بفترة سابقة مماثلة الطول." />
          <SourceNotice
            source="ga4"
            status={ga4!}
            setup={
              <p>
                أضف في Vercel: <code dir="ltr">NEXT_PUBLIC_GA_MEASUREMENT_ID</code> و<code dir="ltr">GA4_PROPERTY_ID</code> و
                <code dir="ltr">GA4_SERVICE_ACCOUNT_KEY</code>، وامنح حساب الخدمة صلاحية «Viewer» على الموقع في GA4.
              </p>
            }
          />
          {ga4?.ok && t && (
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <KpiCard accent label="إجمالي الزوار" source="ga4" value={fmt(t.totalUsers)} />
              <KpiCard label="مشاهدات الصفحات" source="ga4" value={fmt(t.pageViews)} current={t.pageViews} previous={pt?.pageViews} />
              <KpiCard label="زوار جدد" source="ga4" value={fmt(t.newUsers)} current={t.newUsers} previous={pt?.newUsers} />
              <KpiCard label="الجلسات" source="ga4" value={fmt(t.sessions)} current={t.sessions} previous={pt?.sessions} />
              <KpiCard label="متوسط مدة التفاعل" source="ga4" value={fmtDuration(t.avgEngagementSeconds)} current={t.avgEngagementSeconds} previous={pt?.avgEngagementSeconds} hint="لكل زائر نشط" />
              <KpiCard label="معدل التفاعل" source="ga4" value={fmtPct(t.engagementRate * 100)} current={t.engagementRate} previous={pt?.engagementRate} />
              <KpiCard label="نمو الزوار" source="ga4" value={pt ? (pt.totalUsers ? fmtPct(((t.totalUsers - pt.totalUsers) / pt.totalUsers) * 100) : "—") : "—"} current={t.totalUsers} previous={pt?.totalUsers} hint={pt ? `السابق: ${fmt(pt.totalUsers)}` : "لا مقارنة لخيار «منذ البداية»"} />
              <KpiCard label="الزوار النشطون" source="ga4" value={fmt(t.activeUsers)} current={t.activeUsers} previous={pt?.activeUsers} />
            </div>
          )}

          {/* Vercel */}
          <div className="mt-3">
            <SourceNotice
              source="vercel"
              status={vercel!}
              setup={
                <p>
                  فعّل Web Analytics من لوحة Vercel، ثم أضف <code dir="ltr">VERCEL_ANALYTICS_TOKEN</code> و<code dir="ltr">VERCEL_ANALYTICS_PROJECT_ID</code>{" "}
                  (و<code dir="ltr">VERCEL_ANALYTICS_TEAM_ID</code> إن كان المشروع ضمن فريق).
                </p>
              }
            />
            {vercel?.ok && vercel.totals && (
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <KpiCard label="الزوار (بدون ملفات ارتباط)" source="vercel" value={fmt(vercel.totals.visitors)} current={vercel.totals.visitors} previous={vercel.previousTotals?.visitors} />
                <KpiCard label="مشاهدات الصفحات" source="vercel" value={fmt(vercel.totals.pageViews)} current={vercel.totals.pageViews} previous={vercel.previousTotals?.pageViews} />
              </div>
            )}
          </div>

          {/* حركة الزوار */}
          <SectionHeading title="حركة الزوار" />
          <Card>
            <CardTitle
              title={ga4?.granularity === "hour" || data.range.days === 1 ? "حسب الساعة" : "حسب اليوم"}
              right={
                <div className="flex flex-wrap border border-[#E4DCCD] text-[11px]" role="tablist">
                  {chartOptions
                    .filter((o) => o.enabled)
                    .map((o) => (
                      <button
                        key={o.key}
                        role="tab"
                        aria-selected={activeChart === o.key}
                        onClick={() => setChart(o.key)}
                        className="px-2.5 py-1"
                        style={activeChart === o.key ? { background: GREEN, color: CREAM } : { color: "#4a4438" }}
                      >
                        {o.label}
                      </button>
                    ))}
                </div>
              }
            />
            <TrafficChart data={chartData} label={chartOptions.find((o) => o.key === activeChart)?.label ?? ""} />
          </Card>

          {/* الجمهور */}
          <SectionHeading title="الجمهور" />
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
            <Card>
              <CardTitle title="الزوار الجدد والعائدون" source="ga4" />
              {ga4?.ok ? (
                <SplitBar a={{ label: "جدد", value: ga4.newVsReturning?.new ?? 0 }} b={{ label: "عائدون", value: ga4.newVsReturning?.returning ?? 0 }} />
              ) : (
                <p className="text-xs text-[#8a8273]">يتطلب ربط GA4.</p>
              )}
            </Card>
            <BreakdownCard
              title="أنواع الأجهزة"
              options={[
                { source: "ga4", rows: ga4?.devices, format: deviceName },
                { source: "vercel", rows: vercel?.devices, format: deviceName },
              ]}
            />
            <BreakdownCard
              title="المتصفحات"
              options={[
                { source: "ga4", rows: ga4?.browsers },
                { source: "vercel", rows: vercel?.browsers },
              ]}
            />
          </div>

          {/* الجغرافيا */}
          <SectionHeading title="من أين يأتي الزوار" />
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
            <BreakdownCard
              title="الدول"
              options={[
                { source: "ga4", rows: ga4?.countries, format: countryName },
                { source: "vercel", rows: vercel?.countries, format: countryName },
              ]}
            />
            <BreakdownCard
              title="المدن"
              options={[{ source: "ga4", rows: ga4?.cities, format: (l, r) => (r.extra ? `${l} — ${countryName(r.extra)}` : l) }]}
            />
          </div>

          {/* المصادر */}
          <SectionHeading title="مصادر الزيارات" description="GA4 يصنّف الجلسات (بحث، تواصل، مباشر…)، وVercel يعرض الموقع المُحيل كما هو." />
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
            <BreakdownCard title="نوع المصدر" options={[{ source: "ga4", rows: ga4?.channels, format: channelName }]} />
            <BreakdownCard title="المصدر التفصيلي" options={[{ source: "ga4", rows: ga4?.sources, format: sourceName }]} />
            <BreakdownCard title="المواقع المُحيلة" options={[{ source: "vercel", rows: vercel?.referrers, note: "الزيارات المباشرة لا تظهر هنا لأنها بلا مُحيل." }]} />
          </div>

          {/* الصفحات */}
          <SectionHeading title="الصفحات الأكثر زيارة" />
          <Card>
            <CardTitle
              title="الصفحات"
              right={
                <div className="flex border border-[#E4DCCD] text-[11px]" role="tablist">
                  {(["ga4", "vercel"] as const).map((s) => (
                    <button
                      key={s}
                      role="tab"
                      aria-selected={pageSource === s}
                      onClick={() => setPageSource(s)}
                      className="px-2.5 py-1"
                      style={pageSource === s ? { background: GREEN, color: CREAM } : { color: "#4a4438" }}
                      dir="ltr"
                    >
                      {s === "ga4" ? "GA4" : "Vercel"}
                    </button>
                  ))}
                </div>
              }
            />
            {pageSource === "ga4" ? (
              <Table
                head={["الصفحة", "المشاهدات", "الزوار"]}
                rows={(ga4?.topPages ?? []).map((p) => [
                  <div key={p.path} className="min-w-0">
                    <div className="truncate">{p.title}</div>
                    <div className="truncate text-right text-[11px] text-[#8a8273]"><bdi>{p.path}</bdi></div>
                  </div>,
                  fmt(p.views),
                  fmt(p.users),
                ])}
              />
            ) : (
              <BarList rows={vercel?.pages ?? []} format={(l) => decodeURIComponentSafe(l)} />
            )}
          </Card>

          {/* إحصائيات رحلة مُنجِز */}
          <SectionHeading
            title="إحصائيات رحلة مُنجِز"
            description="أحداث مخصّصة تُسجَّل في GA4 بعد موافقة الزائر، مرة واحدة لكل زائر في الجلسة لكل محتوى. أرقام «قاعدة البيانات» فعلية من Supabase وتشمل الجميع."
          />
          {ga4?.ok ? (
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <KpiCard label="قراءات المقالات" source="ga4" value={fmt(evCount("article_view"))} hint={`${fmt(ev.article_view?.users)} قارئ`} />
              <KpiCard label="الوصول إلى نهاية المقال" source="ga4" value={fmtPct(pct(evCount("article_complete"), evCount("article_view")))} hint={`${fmt(evCount("article_complete"))} إكمال`} />
              <KpiCard label="زيارات قسم أبطال الرحلة" source="ga4" value={fmt(ga4.munjez?.champions.views)} hint={`${fmt(ga4.munjez?.champions.users)} زائر · ${fmt(evCount("champion_view"))} قصة فُتحت`} />
              <KpiCard label="تشغيل حلقات البودكاست" source="ga4" value={fmt(evCount("podcast_play"))} hint={`${fmt(evCount("podcast_complete"))} استماع حتى النهاية`} />
              <KpiCard label="اشتراكات النشرة البريدية" source="ga4" value={fmt(evCount("newsletter_subscribe"))} hint="من الزوار الموافقين فقط" />
              <KpiCard label="نقرات تحميل التطبيق" source="ga4" value={fmt(evCount("app_download_click"))} hint="تُحتسب عند إضافة روابط المتاجر" />
              <KpiCard label="تسجيل حسابات جديدة" source="ga4" value={fmt(evCount("sign_up"))} hint="من الزوار الموافقين فقط" />
            </div>
          ) : (
            <p className="text-xs text-[#8a8273]">تظهر بعد ربط GA4.</p>
          )}

          <div className="mt-3 grid grid-cols-2 gap-3 lg:grid-cols-4">
            {supa?.ok ? (
              <>
                <KpiCard label="حسابات جديدة (فعلي)" source="supabase" value={fmt(supa.accounts?.inRange)} current={supa.accounts?.inRange} previous={supa.accounts?.previous} hint={`الإجمالي: ${fmt(supa.accounts?.total)}`} />
                {supa.newsletter && (
                  <KpiCard label="مشتركون جدد في النشرة (فعلي)" source="supabase" value={fmt(supa.newsletter.inRange)} current={supa.newsletter.inRange} previous={supa.newsletter.previous} hint={`الإجمالي: ${fmt(supa.newsletter.total)}`} />
                )}
              </>
            ) : (
              <div className="col-span-2 lg:col-span-4">
                <SourceNotice source="supabase" status={supa!} setup={<p>يتطلب <code dir="ltr">SUPABASE_SERVICE_ROLE_KEY</code> في بيئة الخادم.</p>} />
              </div>
            )}
          </div>
          {supa?.notes?.map((n) => (
            <p key={n} className="mt-2 text-[11px] text-[#8a8273]">{n}</p>
          ))}

          {ga4?.ok && (
            <div className="mt-3 grid grid-cols-1 gap-3 lg:grid-cols-2">
              <Card>
                <CardTitle title="المقالات الأكثر قراءة" source="ga4" />
                <Table
                  head={["المقال", "المشاهدات", "بدء القراءة", "الإكمال"]}
                  rows={(ga4.topArticles ?? []).map((a) => [
                    <div key={a.path} className="max-w-[260px] truncate" title={a.title}>{a.title}</div>,
                    fmt(a.views),
                    fmt(a.starts),
                    a.starts ? fmtPct(pct(a.completions, a.starts)) : "—",
                  ])}
                />
              </Card>
              <Card>
                <CardTitle title="حلقات البودكاست" source="ga4" />
                <Table
                  head={["الحلقة", "التشغيل", "حتى النهاية"]}
                  rows={(ga4.munjez?.podcastEpisodes ?? []).map((p) => [
                    <div key={p.path} className="max-w-[260px] truncate" title={p.title}>{p.title}</div>,
                    fmt(p.plays),
                    fmt(p.completes),
                  ])}
                />
              </Card>
            </div>
          )}

          {/* المنهجية */}
          <div className="mt-10 border-t border-[#E4DCCD] pt-5 text-[11px] leading-relaxed text-[#6b6458]">
            <p className="mb-2 font-semibold text-[#4a4438]">كيف تُقرأ هذه الأرقام؟</p>
            <ul className="list-disc space-y-1 ps-5">
              <li>
                <SourceTag source="vercel" /> يعمل دون ملفات ارتباط فيقيس كل الزوار تقريباً، لكنه لا يعرف الزائر العائد ولا مدة التفاعل. خطة Hobby
                المجانية تحتفظ ببيانات شهر واحد.
              </li>
              <li>
                <SourceTag source="ga4" /> يعمل فقط لمن وافق على ملفات القياس، لذا أرقامه أقل من Vercel عادة، لكنه أغنى في التفاصيل. لا
                تجمع الرقمين معاً.
              </li>
              <li>
                <SourceTag source="supabase" /> أرقام فعلية من قاعدة بيانات الموقع (حسابات، مشتركون) وليست تقديرات.
              </li>
              <li>تُستبعد صفحات الإدارة، وأجهزة المدير (تلقائياً بعد دخول اللوحة)، وبيئات التطوير والمعاينة.</li>
            </ul>
            <p className="mt-2" dir="ltr">
              {new Date(data.generatedAt).toLocaleString("en-GB", { timeZone: "Asia/Riyadh" })} (Riyadh)
            </p>
          </div>
        </div>
      )}
    </div>
  );
}

function decodeURIComponentSafe(s: string) {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}
