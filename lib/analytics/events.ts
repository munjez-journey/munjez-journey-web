/** أسماء أحداث رحلة مُنجِز في GA4 — مشتركة بين المتصفح والخادم. */
export const MUNJEZ_EVENTS = {
  articleView: "article_view",
  articleComplete: "article_complete",
  championView: "champion_view",
  podcastPlay: "podcast_play",
  podcastComplete: "podcast_complete",
  newsletterSubscribe: "newsletter_subscribe",
  appDownloadClick: "app_download_click",
  signUp: "sign_up",
} as const;

export type MunjezEventName = (typeof MUNJEZ_EVENTS)[keyof typeof MUNJEZ_EVENTS];

export const MUNJEZ_EVENT_NAMES = Object.values(MUNJEZ_EVENTS) as readonly MunjezEventName[];
