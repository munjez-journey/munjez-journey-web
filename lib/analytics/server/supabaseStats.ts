import { createServiceClient } from "@/lib/supabase/serviceClient";
import { riyadhDayEndMs, riyadhDayStartMs, type ResolvedRange } from "../ranges";
import type { CountTriple, SupabaseReport } from "../types";

/**
 * أرقام دقيقة من قاعدة بيانات الموقع نفسها (ليست تقديرات أدوات القياس):
 * - الحسابات الجديدة: من Supabase Auth (auth.users.created_at).
 * - مشتركو النشرة: من جدول المشتركين إن وُجد.
 * تعمل بمفتاح service_role على الخادم فقط.
 */

const NEWSLETTER_TABLE = process.env.NEWSLETTER_TABLE?.trim() || "newsletter_subscribers";

function inWindow(ts: string | undefined, startMs: number, endMs: number) {
  if (!ts) return false;
  const t = Date.parse(ts);
  return t >= startMs && t <= endMs;
}

export function isSupabaseStatsConfigured() {
  return Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY);
}

export async function fetchSupabaseStats(range: ResolvedRange): Promise<SupabaseReport> {
  const supabase = createServiceClient();
  const start = riyadhDayStartMs(range.start);
  const end = riyadhDayEndMs(range.end);
  const pStart = range.previous ? riyadhDayStartMs(range.previous.start) : 0;
  const pEnd = range.previous ? riyadhDayEndMs(range.previous.end) : 0;
  const notes: string[] = [];

  // الحسابات: نمرّ على كل الصفحات (الموقع صغير؛ حد أقصى 20 ألف حساب احتياطاً)
  let total = 0;
  let inRange = 0;
  let previous = 0;
  for (let page = 1; page <= 20; page++) {
    const { data, error } = await supabase.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) throw new Error(`Supabase Auth: ${error.message}`);
    const users = data.users ?? [];
    total += users.length;
    for (const u of users) {
      if (inWindow(u.created_at, start, end)) inRange++;
      if (range.previous && inWindow(u.created_at, pStart, pEnd)) previous++;
    }
    if (users.length < 1000) break;
  }
  const accounts: CountTriple = { inRange, previous: range.previous ? previous : null, total };

  // النشرة البريدية
  let newsletter: CountTriple | null = null;
  const countSince = async (from?: number, to?: number) => {
    let q = supabase.from(NEWSLETTER_TABLE).select("*", { count: "exact", head: true });
    if (from !== undefined && to !== undefined) {
      q = q.gte("created_at", new Date(from).toISOString()).lte("created_at", new Date(to).toISOString());
    }
    const { count, error } = await q;
    if (error) throw error;
    return count ?? 0;
  };
  try {
    const [nTotal, nRange, nPrev] = await Promise.all([
      countSince(),
      countSince(start, end),
      range.previous ? countSince(pStart, pEnd) : Promise.resolve(null),
    ]);
    newsletter = { inRange: nRange, previous: nPrev, total: nTotal };
  } catch {
    notes.push(`تعذر قراءة جدول النشرة (${NEWSLETTER_TABLE}). اضبط NEWSLETTER_TABLE إن كان اسمه مختلفاً.`);
  }

  return { configured: true, ok: true, accounts, newsletter, notes };
}
