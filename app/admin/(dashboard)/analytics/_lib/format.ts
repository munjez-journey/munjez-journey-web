const nf = new Intl.NumberFormat("ar-SA-u-nu-latn");
const pf = new Intl.NumberFormat("ar-SA-u-nu-latn", { maximumFractionDigits: 1 });

export const fmt = (n: number | null | undefined) => (n === null || n === undefined ? "—" : nf.format(Math.round(n)));
export const fmtPct = (n: number) => `${pf.format(n)}٪`;

export function fmtDuration(seconds: number): string {
  if (!seconds || seconds < 0) return "0 ث";
  const m = Math.floor(seconds / 60);
  const s = Math.round(seconds % 60);
  return m > 0 ? `${m} د ${s} ث` : `${s} ث`;
}

/** نسبة النمو مقارنة بالفترة السابقة. null = لا يمكن المقارنة. */
export function growth(current: number | undefined, previous: number | undefined | null): number | null {
  if (current === undefined || previous === undefined || previous === null) return null;
  if (previous === 0) return current === 0 ? 0 : null;
  return ((current - previous) / previous) * 100;
}

let regionNames: Intl.DisplayNames | null = null;
export function countryName(code: string): string {
  if (!code || code.length !== 2) return code || "غير معروف";
  try {
    regionNames ??= new Intl.DisplayNames(["ar"], { type: "region" });
    return regionNames.of(code.toUpperCase()) ?? code;
  } catch {
    return code;
  }
}

const DEVICE: Record<string, string> = { desktop: "كمبيوتر", mobile: "جوال", tablet: "جهاز لوحي", smarttv: "تلفاز", ["smart tv"]: "تلفاز" };
export const deviceName = (d: string) => DEVICE[d.toLowerCase()] ?? d;

const CHANNEL: Record<string, string> = {
  Direct: "زيارات مباشرة",
  "Organic Search": "محركات البحث (Google وغيره)",
  "Paid Search": "بحث مدفوع",
  "Organic Social": "مواقع التواصل",
  "Paid Social": "تواصل مدفوع",
  Referral: "مواقع أخرى (إحالة)",
  Email: "البريد الإلكتروني",
  "Organic Video": "منصات الفيديو",
  "Organic Shopping": "منصات التسوق",
  Display: "إعلانات العرض",
  Affiliates: "شركاء",
  "Cross-network": "شبكات متعددة",
  "Mobile Push Notifications": "إشعارات الجوال",
  SMS: "رسائل SMS",
  Audio: "منصات صوتية",
  Unassigned: "غير مصنف",
};
export const channelName = (c: string) => CHANNEL[c] ?? c;

export function sourceName(s: string): string {
  if (s === "(direct)") return "مباشر";
  return s;
}
