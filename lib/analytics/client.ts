"use client";

/**
 * طبقة التتبّع في المتصفح (Google Analytics 4 فقط للأحداث المخصّصة).
 *
 * قواعد صارمة:
 * - لا شيء يُرسَل خارج بيئة الإنتاج الحقيقية (النطاق munjez-journey.com).
 * - لا شيء يُرسَل من صفحات /admin ولا من جهاز عليه علامة الاستبعاد
 *   (تُضبط تلقائياً عند دخول المدير إلى اللوحة).
 * - GA4 لا يُحمَّل أصلاً قبل موافقة الزائر على ملفات القياس.
 * - كل حدث «مرة واحدة» يُحمى بمفتاح في sessionStorage لمنع التكرار عند
 *   إعادة تحميل الصفحة أو الرجوع إليها في الجلسة نفسها.
 */

export const GA_MEASUREMENT_ID = process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID ?? "";

const PRODUCTION_HOSTS = new Set(["munjez-journey.com", "www.munjez-journey.com"]);
const OPTOUT_KEY = "munjez_analytics_optout";
const CONSENT_KEY = "munjez_analytics_consent";
const ONCE_PREFIX = "munjez_evt:";

export type ConsentState = "granted" | "denied" | null;

import { MUNJEZ_EVENTS, type MunjezEventName } from "./events";
export { MUNJEZ_EVENTS, type MunjezEventName };

type Gtag = (...args: unknown[]) => void;

declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: Gtag;
    [key: `ga-disable-${string}`]: boolean | undefined;
  }
}

function safeGet(storage: "local" | "session", key: string): string | null {
  try {
    return (storage === "local" ? window.localStorage : window.sessionStorage).getItem(key);
  } catch {
    return null;
  }
}

function safeSet(storage: "local" | "session", key: string, value: string | null) {
  try {
    const s = storage === "local" ? window.localStorage : window.sessionStorage;
    if (value === null) s.removeItem(key);
    else s.setItem(key, value);
  } catch {
    // التخزين محجوب (تصفح خاص مثلاً) — نتجاهل بهدوء
  }
}

export function isProductionHost(): boolean {
  if (typeof window === "undefined") return false;
  return PRODUCTION_HOSTS.has(window.location.hostname);
}

export function isAdminPath(pathname: string): boolean {
  return pathname === "/admin" || pathname.startsWith("/admin/");
}

export function isOptedOut(): boolean {
  if (typeof window === "undefined") return true;
  return safeGet("local", OPTOUT_KEY) === "1";
}

/** يستدعى من لوحة الإدارة بعد التحقق من صلاحية المدير. */
export function markDeviceAsAdmin() {
  safeSet("local", OPTOUT_KEY, "1");
  if (GA_MEASUREMENT_ID) window[`ga-disable-${GA_MEASUREMENT_ID}`] = true;
}

/**
 * ?munjez_optout=1 يستبعد هذا الجهاز من الإحصائيات، و=0 يعيده.
 * مفيد لأجهزة الفريق التي لا تدخل لوحة الإدارة.
 */
export function applyOptoutQueryParam() {
  if (typeof window === "undefined") return;
  const value = new URLSearchParams(window.location.search).get("munjez_optout");
  if (value === "1") safeSet("local", OPTOUT_KEY, "1");
  if (value === "0") safeSet("local", OPTOUT_KEY, null);
}

export function getConsent(): ConsentState {
  if (typeof window === "undefined") return null;
  const v = safeGet("local", CONSENT_KEY);
  return v === "granted" || v === "denied" ? v : null;
}

export function setConsent(value: ConsentState) {
  safeSet("local", CONSENT_KEY, value);
  window.dispatchEvent(new CustomEvent("munjez:consent", { detail: value }));
}

/** هل يُسمح بإرسال أي شيء إلى GA4 الآن؟ */
export function canSendToGA(pathname = typeof window !== "undefined" ? window.location.pathname : "/"): boolean {
  return (
    Boolean(GA_MEASUREMENT_ID) &&
    isProductionHost() &&
    !isAdminPath(pathname) &&
    !isOptedOut() &&
    getConsent() === "granted" &&
    typeof window.gtag === "function"
  );
}

export const GA_READY_EVENT = "munjez:ga-ready";

/**
 * ينفّذ cb فور توفّر GA4 (الآن إن كان جاهزاً، أو بعد الموافقة/التحميل).
 * ضروري لأن مؤثّرات المكوّنات الفرعية تعمل قبل مؤثّر المزوّد في الجذر.
 */
export function onAnalyticsReady(cb: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  if (canSendToGA()) {
    cb();
    return () => {};
  }
  const handler = () => {
    if (canSendToGA()) cb();
  };
  window.addEventListener(GA_READY_EVENT, handler, { once: true });
  return () => window.removeEventListener(GA_READY_EVENT, handler);
}

export function trackEvent(name: MunjezEventName, params: Record<string, string | number | undefined> = {}) {
  if (typeof window === "undefined") return;
  if (process.env.NODE_ENV !== "production" && safeGet("local", "munjez_analytics_debug") === "1") {
    console.info("[munjez-analytics]", name, params);
  }
  if (!canSendToGA()) return;
  window.gtag!("event", name, params);
}

/**
 * يرسل الحدث مرة واحدة فقط لكل (اسم + مفتاح) في الجلسة.
 * لا تُسجَّل العلامة إن لم يُسمح بالإرسال، حتى يُحتسب لاحقاً بعد الموافقة.
 */
export function trackEventOnce(
  name: MunjezEventName,
  key: string,
  params: Record<string, string | number | undefined> = {}
) {
  if (typeof window === "undefined") return;
  const storageKey = `${ONCE_PREFIX}${name}:${key}`;
  if (safeGet("session", storageKey)) return;
  if (!canSendToGA()) return;
  safeSet("session", storageKey, "1");
  trackEvent(name, params);
}
