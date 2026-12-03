import type { AnalyticsResponse, LiveResponse } from "@/lib/analytics/types";

type Line = [section: string, source: string, label: string, value: string | number, extra?: string | number];

function esc(v: string | number | undefined): string {
  const s = v === undefined ? "" : String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** تقرير CSV واحد يحوي كل الأقسام، مع BOM ليقرأ Excel العربية بشكل صحيح. */
export function buildCsv(data: AnalyticsResponse, live: LiveResponse | null): string {
  const { ga4, vercel, supabase, range } = data;
  const L: Line[] = [];
  const period = `${range.start} → ${range.end}`;
  L.push(["الفترة", "-", period, range.key]);
  if (range.previous) L.push(["فترة المقارنة", "-", `${range.previous.start} → ${range.previous.end}`, ""]);

  if (live?.ga4.ok) {
    L.push(["مباشر", "GA4", "المتواجدون الآن (آخر 30 دقيقة)", live.ga4.activeUsers30m ?? 0]);
    L.push(["اليوم", "GA4", "زوار اليوم", live.ga4.todayUsers ?? 0]);
  }
  if (live?.vercel.ok) L.push(["اليوم", "Vercel", "زوار اليوم", live.vercel.todayVisitors ?? 0]);

  if (ga4.ok && ga4.totals) {
    const t = ga4.totals;
    const p = ga4.previousTotals;
    const kpi = (label: string, v: number, pv?: number) => L.push(["مؤشرات رئيسية", "GA4", label, Math.round(v * 100) / 100, pv === undefined ? "" : Math.round(pv * 100) / 100]);
    kpi("إجمالي الزوار", t.totalUsers, p?.totalUsers);
    kpi("زوار جدد", ga4.newVsReturning?.new ?? 0);
    kpi("زوار عائدون", ga4.newVsReturning?.returning ?? 0);
    kpi("مشاهدات الصفحات", t.pageViews, p?.pageViews);
    kpi("الجلسات", t.sessions, p?.sessions);
    kpi("متوسط مدة التفاعل (ثانية)", t.avgEngagementSeconds, p?.avgEngagementSeconds);
    kpi("معدل التفاعل", t.engagementRate, p?.engagementRate);
    ga4.timeseries?.forEach((r) => L.push(["حركة الزوار", "GA4", r.label, r.users, r.pageViews]));
    ga4.countries?.forEach((r) => L.push(["الدول", "GA4", r.label, r.value]));
    ga4.cities?.forEach((r) => L.push(["المدن", "GA4", r.label, r.value, r.extra]));
    ga4.channels?.forEach((r) => L.push(["مصادر الزيارات", "GA4", r.label, r.value]));
    ga4.sources?.forEach((r) => L.push(["المصدر التفصيلي", "GA4", r.label, r.value]));
    ga4.devices?.forEach((r) => L.push(["الأجهزة", "GA4", r.label, r.value]));
    ga4.browsers?.forEach((r) => L.push(["المتصفحات", "GA4", r.label, r.value]));
    ga4.topPages?.forEach((r) => L.push(["الصفحات الأكثر زيارة", "GA4", `${r.title} (${r.path})`, r.views, r.users]));
    ga4.topArticles?.forEach((r) => L.push(["المقالات", "GA4", `${r.title} (${r.path})`, r.views, `${r.starts}/${r.completions}`]));
    if (ga4.munjez) {
      Object.entries(ga4.munjez.events).forEach(([name, v]) => L.push(["أحداث مُنجِز", "GA4", name, v.count, v.users]));
      L.push(["أبطال الرحلة", "GA4", "مشاهدات القسم", ga4.munjez.champions.views, ga4.munjez.champions.users]);
      ga4.munjez.podcastEpisodes.forEach((r) => L.push(["البودكاست", "GA4", `${r.title} (${r.path})`, r.plays, r.completes]));
    }
  }

  if (vercel.ok && vercel.totals) {
    L.push(["مؤشرات رئيسية", "Vercel", "الزوار", vercel.totals.visitors, vercel.previousTotals?.visitors ?? ""]);
    L.push(["مؤشرات رئيسية", "Vercel", "مشاهدات الصفحات", vercel.totals.pageViews, vercel.previousTotals?.pageViews ?? ""]);
    vercel.timeseries?.forEach((r) => L.push(["حركة الزوار", "Vercel", r.label, r.pageViews]));
    vercel.pages?.forEach((r) => L.push(["الصفحات الأكثر زيارة", "Vercel", r.label, r.value, r.secondary]));
    vercel.referrers?.forEach((r) => L.push(["مصادر الزيارات", "Vercel", r.label, r.value]));
    vercel.countries?.forEach((r) => L.push(["الدول", "Vercel", r.label, r.value]));
    vercel.devices?.forEach((r) => L.push(["الأجهزة", "Vercel", r.label, r.value]));
    vercel.browsers?.forEach((r) => L.push(["المتصفحات", "Vercel", r.label, r.value]));
    vercel.os?.forEach((r) => L.push(["أنظمة التشغيل", "Vercel", r.label, r.value]));
  }

  if (supabase.ok) {
    if (supabase.accounts) L.push(["قاعدة البيانات", "Supabase", "حسابات جديدة", supabase.accounts.inRange, supabase.accounts.total]);
    if (supabase.newsletter) L.push(["قاعدة البيانات", "Supabase", "مشتركون جدد في النشرة", supabase.newsletter.inRange, supabase.newsletter.total]);
  }

  const header = "القسم,المصدر,البند,القيمة,قيمة إضافية";
  return "﻿" + [header, ...L.map((l) => l.map(esc).join(","))].join("\r\n");
}

export function downloadCsv(filename: string, content: string) {
  const blob = new Blob([content], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
