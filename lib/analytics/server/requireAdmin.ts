import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";

if (typeof window !== "undefined") {
  throw new Error("requireAdmin يعمل على الخادم فقط.");
}

export type AdminCheck =
  | { ok: true; userId: string }
  | { ok: false; status: 401 | 403 | 503; message: string };

/**
 * التحقق من صلاحية المدير على الخادم لكل طلب إحصائيات — لا نثق بالواجهة.
 * نفس منطق middleware.ts: جلسة Supabase صالحة + profiles.role = 'admin'.
 */
export async function requireAdmin(): Promise<AdminCheck> {
  const cookieStore = await cookies();
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll() {
          // طلبات القراءة هنا لا تحتاج تحديث ملفات الجلسة
        },
      },
    }
  );

  try {
    const { data, error } = await supabase.auth.getUser();
    if (!data.user) {
      const explicit = !error || error.name === "AuthSessionMissingError" || error.status === 401 || error.status === 403;
      return explicit
        ? { ok: false, status: 401, message: "يلزم تسجيل الدخول." }
        : { ok: false, status: 503, message: "تعذر التحقق من الجلسة." };
    }
    const { data: profile, error: profileError } = await supabase
      .from("profiles")
      .select("role")
      .eq("id", data.user.id)
      .maybeSingle();
    if (profileError) return { ok: false, status: 503, message: "تعذر التحقق من الصلاحية." };
    if (profile?.role !== "admin") return { ok: false, status: 403, message: "هذه الصفحة للمدير فقط." };
    return { ok: true, userId: data.user.id };
  } catch {
    return { ok: false, status: 503, message: "تعذر التحقق من الصلاحية." };
  }
}
