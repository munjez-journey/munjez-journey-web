import type { ResolvedRange } from "./ranges";

/** أنواع مشتركة بين واجهة لوحة الإحصائيات وواجهة الخادم. لا أسرار هنا. */

export type BreakdownRow = { label: string; value: number; secondary?: number; extra?: string };

export type SourceStatus = {
  /** هل أُدخلت متغيرات البيئة اللازمة لهذا المصدر؟ */
  configured: boolean;
  ok: boolean;
  error?: string;
  /** ملاحظات تظهر بجانب المصدر (حدود الخطة، نطاق البيانات...) */
  notes?: string[];
};

export type GA4Totals = {
  totalUsers: number;
  newUsers: number;
  activeUsers: number;
  pageViews: number;
  sessions: number;
  /** متوسط مدة التفاعل لكل مستخدم نشط بالثواني */
  avgEngagementSeconds: number;
  engagementRate: number;
};

export type SeriesPoint = { key: string; label: string; users: number; pageViews: number };

export type ArticleRow = { path: string; title: string; views: number; users: number; starts: number; completions: number };

export type GA4Report = SourceStatus & {
  totals?: GA4Totals;
  previousTotals?: GA4Totals | null;
  granularity?: "day" | "hour";
  timeseries?: SeriesPoint[];
  newVsReturning?: { new: number; returning: number };
  countries?: BreakdownRow[];
  cities?: BreakdownRow[];
  channels?: BreakdownRow[];
  sources?: BreakdownRow[];
  devices?: BreakdownRow[];
  browsers?: BreakdownRow[];
  topPages?: { path: string; title: string; views: number; users: number }[];
  topArticles?: ArticleRow[];
  munjez?: {
    events: Record<string, { count: number; users: number }>;
    champions: { views: number; users: number; pages: { path: string; title: string; views: number }[] };
    podcastEpisodes: { path: string; title: string; plays: number; completes: number }[];
  };
};

export type VercelTotals = { pageViews: number; visitors: number };

export type VercelReport = SourceStatus & {
  totals?: VercelTotals;
  previousTotals?: VercelTotals | null;
  timeseries?: { key: string; label: string; pageViews: number }[];
  pages?: BreakdownRow[];
  referrers?: BreakdownRow[];
  countries?: BreakdownRow[];
  devices?: BreakdownRow[];
  browsers?: BreakdownRow[];
  os?: BreakdownRow[];
};

export type CountTriple = { inRange: number; previous: number | null; total: number };

export type SupabaseReport = SourceStatus & {
  accounts?: CountTriple;
  newsletter?: CountTriple | null;
};

export type AnalyticsResponse = {
  range: ResolvedRange;
  generatedAt: string;
  ga4: GA4Report;
  vercel: VercelReport;
  supabase: SupabaseReport;
};

export type LiveResponse = {
  generatedAt: string;
  ga4: SourceStatus & {
    activeUsers30m?: number;
    todayUsers?: number;
    todayPageViews?: number;
    activeByCountry?: BreakdownRow[];
    activeByPage?: BreakdownRow[];
  };
  vercel: SourceStatus & { todayPageViews?: number; todayVisitors?: number };
};
