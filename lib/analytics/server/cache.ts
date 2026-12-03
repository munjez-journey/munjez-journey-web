/**
 * ذاكرة مؤقتة بسيطة داخل الخادم لتقليل استهلاك حصص GA4 وVercel عند
 * تحديث اللوحة المتكرر. لا تحتوي إلا أرقاماً إجمالية.
 */
const store = new Map<string, { at: number; value: unknown }>();

export async function cached<T>(key: string, ttlMs: number, load: () => Promise<T>): Promise<T> {
  const hit = store.get(key);
  if (hit && Date.now() - hit.at < ttlMs) return hit.value as T;
  const value = await load();
  store.set(key, { at: Date.now(), value });
  if (store.size > 200) {
    const oldest = [...store.entries()].sort((a, b) => a[1].at - b[1].at)[0]?.[0];
    if (oldest) store.delete(oldest);
  }
  return value;
}

export function errorMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  return "خطأ غير معروف";
}
