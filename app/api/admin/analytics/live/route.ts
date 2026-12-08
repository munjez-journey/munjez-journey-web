import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/analytics/server/requireAdmin";
import { fetchGA4Live, isGA4Configured } from "@/lib/analytics/server/ga4";
import { fetchVercelToday, isVercelConfigured } from "@/lib/analytics/server/vercel";
import { cached, errorMessage } from "@/lib/analytics/server/cache";
import { todayInRiyadh } from "@/lib/analytics/ranges";
import type { LiveResponse } from "@/lib/analytics/types";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const NO_STORE = { "Cache-Control": "private, no-store" };
const TTL = 45 * 1000;

export async function GET() {
  const auth = await requireAdmin();
  if (!auth.ok) return NextResponse.json({ error: auth.message }, { status: auth.status, headers: NO_STORE });

  const today = todayInRiyadh();
  const [ga4, vercel] = await Promise.all([
    isGA4Configured()
      ? cached<LiveResponse["ga4"]>(`ga4-live:${today}`, TTL, () => fetchGA4Live(today)).catch(
          (e): LiveResponse["ga4"] => ({ configured: true, ok: false, error: errorMessage(e) })
        )
      : Promise.resolve<LiveResponse["ga4"]>({ configured: false, ok: false }),
    isVercelConfigured()
      ? cached<LiveResponse["vercel"]>(`vercel-today:${today}`, TTL, () => fetchVercelToday(today)).catch(
          (e): LiveResponse["vercel"] => ({ configured: true, ok: false, error: errorMessage(e) })
        )
      : Promise.resolve<LiveResponse["vercel"]>({ configured: false, ok: false }),
  ]);

  const body: LiveResponse = { generatedAt: new Date().toISOString(), ga4, vercel };
  return NextResponse.json(body, { headers: NO_STORE });
}
