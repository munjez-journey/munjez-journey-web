/**
 * الفترات الزمنية للوحة الإحصائيات — كل التواريخ بتوقيت الرياض (Asia/Riyadh).
 * ملف مشترك بين الواجهة والخادم (لا أسرار هنا).
 */

export const ANALYTICS_TIMEZONE = "Asia/Riyadh";
/** أقدم تاريخ يقبله GA4 Data API؛ يُستخدم لخيار «منذ بداية جمع البيانات». */
export const GA_EARLIEST_DATE = "2015-08-14";

export type RangeKey = "today" | "yesterday" | "7d" | "30d" | "90d" | "all" | "custom";

export const RANGE_OPTIONS: { key: RangeKey; label: string }[] = [
  { key: "today", label: "اليوم" },
  { key: "yesterday", label: "أمس" },
  { key: "7d", label: "آخر 7 أيام" },
  { key: "30d", label: "آخر 30 يومًا" },
  { key: "90d", label: "آخر 90 يومًا" },
  { key: "all", label: "منذ البداية" },
  { key: "custom", label: "فترة مخصصة" },
];

export type ResolvedRange = {
  key: RangeKey;
  start: string; // YYYY-MM-DD
  end: string;
  /** الفترة السابقة المماثلة للمقارنة، أو null لخيار «منذ البداية» */
  previous: { start: string; end: string } | null;
  days: number;
};

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function todayInRiyadh(now = new Date()): string {
  // en-CA يعطي الصيغة YYYY-MM-DD مباشرة
  return new Intl.DateTimeFormat("en-CA", { timeZone: ANALYTICS_TIMEZONE }).format(now);
}

export function addDays(date: string, delta: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toISOString().slice(0, 10);
}

export function diffDays(start: string, end: string): number {
  return Math.round((Date.parse(`${end}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`)) / 86_400_000) + 1;
}

export function isValidDate(value: string | null | undefined): value is string {
  return Boolean(value && DATE_RE.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`)));
}

export function resolveRange(key: string | null, from?: string | null, to?: string | null, now = new Date()): ResolvedRange | { error: string } {
  const today = todayInRiyadh(now);
  const rel = (startOffset: number, endOffset = 0) => ({ start: addDays(today, -startOffset), end: addDays(today, -endOffset) });

  let start: string;
  let end: string;
  let k = (key ?? "30d") as RangeKey;

  switch (k) {
    case "today":
      ({ start, end } = rel(0));
      break;
    case "yesterday":
      ({ start, end } = rel(1, 1));
      break;
    case "7d":
      ({ start, end } = rel(6));
      break;
    case "30d":
      ({ start, end } = rel(29));
      break;
    case "90d":
      ({ start, end } = rel(89));
      break;
    case "all":
      return { key: "all", start: GA_EARLIEST_DATE, end: today, previous: null, days: diffDays(GA_EARLIEST_DATE, today) };
    case "custom": {
      if (!isValidDate(from) || !isValidDate(to)) return { error: "حدد تاريخ البداية والنهاية بصيغة صحيحة." };
      if (from > to) return { error: "تاريخ البداية بعد تاريخ النهاية." };
      if (to > today) return { error: "لا يمكن اختيار تاريخ في المستقبل." };
      if (from < GA_EARLIEST_DATE) return { error: "تاريخ البداية أقدم من المسموح." };
      start = from;
      end = to;
      break;
    }
    default:
      k = "30d";
      ({ start, end } = rel(29));
  }

  const days = diffDays(start, end);
  const previous = { start: addDays(start, -days), end: addDays(start, -1) };
  return { key: k, start, end, previous, days };
}

/** بداية/نهاية اليوم بتوقيت الرياض بالمللي ثانية (لواجهات تعمل بالطوابع الزمنية). */
export function riyadhDayStartMs(date: string): number {
  return Date.parse(`${date}T00:00:00+03:00`);
}
export function riyadhDayEndMs(date: string): number {
  return Date.parse(`${date}T23:59:59.999+03:00`);
}
