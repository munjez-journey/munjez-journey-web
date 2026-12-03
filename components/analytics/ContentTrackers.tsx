"use client";

import { useEffect, useRef } from "react";
import { MUNJEZ_EVENTS, onAnalyticsReady, trackEventOnce } from "@/lib/analytics/client";

/**
 * يُوضع مباشرة بعد نص المقال:
 * - article_view عند فتح المقال (مرة لكل مقال في الجلسة).
 * - article_complete عند ظهور نهاية النص في الشاشة (مرة لكل مقال في الجلسة).
 */
export function ArticleTracker({ articleId, title }: { articleId: string | number; title: string }) {
  const endRef = useRef<HTMLDivElement>(null);
  const key = String(articleId);

  useEffect(() => {
    const params = { article_id: key, article_title: title.slice(0, 100) };
    const stopReady = onAnalyticsReady(() => trackEventOnce(MUNJEZ_EVENTS.articleView, key, params));

    const el = endRef.current;
    let observer: IntersectionObserver | null = null;
    if (el && "IntersectionObserver" in window) {
      observer = new IntersectionObserver(
        (entries) => {
          if (!entries.some((e) => e.isIntersecting)) return;
          // لا نحتسب الوصول للنهاية إن كان المقال قصيراً يظهر كاملاً دون تمرير
          if (window.scrollY < 200) return;
          trackEventOnce(MUNJEZ_EVENTS.articleComplete, key, params);
        },
        { threshold: 0 }
      );
      observer.observe(el);
    }

    return () => {
      stopReady();
      observer?.disconnect();
    };
  }, [key, title]);

  return <div ref={endRef} aria-hidden="true" style={{ height: 1 }} />;
}

/** champion_view عند فتح قصة بطل (مرة لكل قصة في الجلسة). */
export function ChampionTracker({ slug, name }: { slug: string; name: string }) {
  useEffect(() => {
    return onAnalyticsReady(() =>
      trackEventOnce(MUNJEZ_EVENTS.championView, slug, { champion_slug: slug, champion_name: name.slice(0, 100) })
    );
  }, [slug, name]);
  return null;
}

/** sign_up بعد أول دخول بحساب Google جديد (أُنشئ قبل أقل من 3 دقائق). */
export function trackOAuthSignUpIfNew(user: { id: string; created_at?: string } | null | undefined) {
  if (!user?.created_at) return;
  const ageMs = Date.now() - new Date(user.created_at).getTime();
  if (ageMs > 3 * 60 * 1000) return;
  onAnalyticsReady(() => trackEventOnce(MUNJEZ_EVENTS.signUp, user.id, { method: "google" }));
}
