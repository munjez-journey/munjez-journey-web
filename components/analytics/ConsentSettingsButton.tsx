"use client";

import { useEffect, useState } from "react";
import { getConsent, setConsent, type ConsentState } from "@/lib/analytics/client";

const LABELS: Record<"granted" | "denied" | "none", string> = {
  granted: "موافق على ملفات القياس",
  denied: "رافض لملفات القياس",
  none: "لم تُحدّد بعد",
};

/** يعرض اختيار الزائر الحالي ويتيح تغييره (إعادة إظهار شريط الموافقة). */
export default function ConsentSettingsButton() {
  const [consent, setConsentState] = useState<ConsentState>(null);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setConsentState(getConsent());
    setMounted(true);
  }, []);

  if (!mounted) return null;

  return (
    <p>
      اختيارك الحالي: <b>{LABELS[consent ?? "none"]}</b>
      <br />
      <button
        type="button"
        className="consent-settings-button"
        onClick={() => {
          setConsent(null);
          setConsentState(null);
          // إعادة التحميل تضمن إيقاف GA إن كان محمّلاً، وإظهار شريط الاختيار من جديد
          window.location.reload();
        }}
      >
        تغيير اختياري
      </button>
    </p>
  );
}
