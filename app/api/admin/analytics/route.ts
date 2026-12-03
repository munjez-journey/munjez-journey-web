import { NextResponse, type NextRequest } from "next/server";
import { requireAdmin } from "@/lib/analytics/server/requireAdmin";
import { fetchGA4Report, isGA4Configured } from "@/lib/analytics/server/ga4";
import { fetchVercelReport, isVercelConfigured } from "@/lib/analytics/server/vercel";
import { fetchSupabaseStats, isSupabaseStatsConfigured } from "@/lib/analytics/server/supabaseStats";
import { cached, errorMessage } from "@/lib/analytics/server/cache";
import { resolveRange } from "@/lib/analytics/ranges";
import type { AnalyticsResponse, GA4Report, SupabaseReport, VercelReport } from "@/lib/analytics/types";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const NO_STORE = { "Cache-Control": "private, no-store" };
const TTL = 5 * 60 * 1000;

export async function GET(request: NextRequest) {
  const auth = await requireAdmin();
  if (!auth.ok) return NextResponse.json({ error: auth.message }, { status: auth.status, headers: NO_STORE });

  const sp = request.nextUrl.searchParams;
  const range = resolveRange(sp.get("range"), sp.get("from"), sp.get("to"));
  if ("error" in range) return NextResponse.json({ error: range.error }, { status: 400, headers: NO_STORE });

  const fresh = sp.get("refresh") === "1";
  const key = `${range.start}:${range.end}:${range.key}`;
  const ttl = fresh ? 0 : TTL;

  const [ga4, vercel, supabase] = await Promise.all([
    isGA4Configured()
      ? cached<GA4Report>(`ga4:${key}`, ttl, () => fetchGA4Report(range)).catch(
          (e): GA4Report => ({ configured: true, ok: false, error: errorMessage(e) })
        )
      : Promise.resolve<GA4Report>({ configured: false, ok: false }),
    isVercelConfigured()
      ? cached<VercelReport>(`vercel:${key}`, ttl, () => fetchVercelReport(range)).catch(
          (e): VercelReport => ({ configured: true, ok: false, error: errorMessage(e) })
        )
      : Promise.resolve<VercelReport>({ configured: false, ok: false }),
    isSupabaseStatsConfigured()
      ? cached<SupabaseReport>(`supabase:${key}`, ttl, () => fetchSupabaseStats(range)).catch(
          (e): SupabaseReport => ({ configured: true, ok: false, error: errorMessage(e) })
        )
      : Promise.resolve<SupabaseReport>({ configured: false, ok: false }),
  ]);

  const body: AnalyticsResponse = { range, generatedAt: new Date().toISOString(), ga4, vercel, supabase };
  return NextResponse.json(body, { headers: NO_STORE });
}
