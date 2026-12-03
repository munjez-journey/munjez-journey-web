"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Analytics, type BeforeSendEvent } from "@vercel/analytics/next";
import {
  GA_MEASUREMENT_ID,
  GA_READY_EVENT,
  MUNJEZ_EVENTS,
  applyOptoutQueryParam,
  getConsent,
  isAdminPath,
  isOptedOut,
  isProductionHost,
  setConsent,
  trackEvent,
  type ConsentState,
} from "@/lib/analytics/client";

/**
 * Vercel Web Analytics: بلا ملفات ارتباط ولا بيانات شخصية، فلا يحتاج موافقة.
 * نستبعد صفحات الإدارة والأجهزة المستبعدة، ونحذف معاملات الرابط (query)
 * حتى لا تُخزَّن أي قيم قد تحمل بيانات (مثل رموز الدخول في روابط الاستعادة).
 */
function vercelBeforeSend(event: BeforeSendEvent): BeforeSendEvent | null {
  try {
    const url = new URL(event.url);
    if (isAdminPath(url.pathname) || url.pathname.startsWith("/auth/")) return null;
    if (isOptedOut()) return null;
    url.search = "";
    url.hash = "";
    return { ...event, url: url.toString() };
  } catch {
    return event;
  }
}

let gaLoaded = false;

function loadGoogleAnalytics() {
  if (gaLoaded || !GA_MEASUREMENT_ID) return;
  gaLoaded = true;

  window.dataLayer = window.dataLayer || [];
  // gtag يتطلّب كائن arguments الأصلي وليس مصفوفة
  window.gtag = function gtag() {
    // eslint-disable-next-line prefer-rest-params
    window.dataLayer!.push(arguments);
  };
  window.gtag("consent", "default", {
    ad_storage: "denied",
    ad_user_data: "denied",
    ad_personalization: "denied",
    analytics_storage: "granted",
  });
  window.gtag("js", new Date());
  // page_view الأول يُرسَل هنا، وتنقّلات Next.js اللاحقة يلتقطها GA4 تلقائياً
  // عبر «Enhanced measurement → Page changes based on browser history events»
  // (مفعّل افتراضياً). لا نرسل page_view يدوياً حتى لا تتكرر المشاهدات.
  window.gtag("config", GA_MEASUREMENT_ID, { allow_google_signals: false, allow_ad_personalization_signals: false });

  const script = document.createElement("script");
  script.async = true;
  script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(GA_MEASUREMENT_ID)}`;
  document.head.appendChild(script);
  window.dispatchEvent(new Event(GA_READY_EVENT));
}

function useAppDownloadClicks() {
  useEffect(() => {
    function onClick(event: MouseEvent) {
      const target = event.target as Element | null;
      const anchor = target?.closest?.("a[href], [data-analytics='app-download']") as HTMLElement | null;
      if (!anchor) return;
      const href = anchor.getAttribute("href") ?? "";
      let store: string | null = null;
      if (anchor.dataset.analytics === "app-download") store = anchor.dataset.store ?? "other";
      else if (/apps\.apple\.com|testflight\.apple\.com/.test(href)) store = "app_store";
      else if (/play\.google\.com/.test(href)) store = "google_play";
      if (!store) return;
      trackEvent(MUNJEZ_EVENTS.appDownloadClick, { store, link_url: href.slice(0, 200) });
    }
    document.addEventListener("click", onClick, { capture: true });
    return () => document.removeEventListener("click", onClick, { capture: true });
  }, []);
}

function ConsentBanner({ onChoice }: { onChoice: (value: ConsentState) => void }) {
  return (
    <div className="consent-banner" role="dialog" aria-live="polite" aria-label="الموافقة على ملفات القياس">
      <p>
        نستخدم Google Analytics لفهم كيفية استخدام الموقع وتحسين المحتوى، ولا يُفعَّل إلا بموافقتك.{" "}
        <Link href="/cookies">سياسة ملفات الارتباط</Link>
      </p>
      <div className="consent-actions">
        <button type="button" className="consent-accept" onClick={() => onChoice("granted")}>
          موافق
        </button>
        <button type="button" className="consent-decline" onClick={() => onChoice("denied")}>
          رفض
        </button>
      </div>
    </div>
  );
}

export default function AnalyticsProvider() {
  const pathname = usePathname() ?? "/";
  const [consent, setConsentState] = useState<ConsentState>(null);
  const [ready, setReady] = useState(false);
  const onAdmin = isAdminPath(pathname);

  useAppDownloadClicks();

  useEffect(() => {
    applyOptoutQueryParam();
    setConsentState(getConsent());
    setReady(true);
    const onConsent = (e: Event) => setConsentState((e as CustomEvent<ConsentState>).detail);
    window.addEventListener("munjez:consent", onConsent);
    return () => window.removeEventListener("munjez:consent", onConsent);
  }, []);

  // تحميل GA4 فقط بعد الموافقة، وفي الإنتاج، وخارج لوحة الإدارة
  useEffect(() => {
    if (!ready || !GA_MEASUREMENT_ID) return;
    const blocked = onAdmin || isOptedOut() || !isProductionHost();
    // علامة التعطيل الرسمية من Google: توقف أي إرسال وإن كان السكربت محمّلاً
    window[`ga-disable-${GA_MEASUREMENT_ID}`] = blocked || consent !== "granted";
    if (!blocked && consent === "granted") loadGoogleAnalytics();
    if (gaLoaded && consent === "denied") {
      window.gtag?.("consent", "update", { analytics_storage: "denied" });
    }
  }, [ready, consent, onAdmin]);

  const showBanner = ready && Boolean(GA_MEASUREMENT_ID) && consent === null && !onAdmin && !isOptedOut();

  return (
    <>
      <Analytics beforeSend={vercelBeforeSend} />
      {showBanner && (
        <ConsentBanner
          onChoice={(value) => {
            setConsent(value);
            setConsentState(value);
          }}
        />
      )}
    </>
  );
}
