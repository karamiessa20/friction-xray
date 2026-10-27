import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Проверка серверного доступа | Friction X-Ray",
  robots: { index: false, follow: false },
};

// Dynamic, request-specific work stays inside a Suspense boundary.
// Do not cache cookies, session claims, or authenticated database results.
async function AuthCheckContent() {
  const client = await createServerSupabaseClient();
  const { data, error } = await client.auth.getClaims();
  if (error || !data?.claims?.sub) redirect("/login");

  // Uses the signed-in user's session and PostgreSQL RLS.
  const { count, error: databaseError } = await client
    .from("processes")
    .select("id", { count: "exact", head: true });

  return (
    <main className="min-h-screen bg-[#080d18] px-6 py-14 text-slate-100">
      <section className="mx-auto max-w-xl rounded-3xl border border-white/10 bg-[#101b2d] p-8">
        <div className="mb-5 inline-flex rounded-xl bg-cyan-400 px-3 py-2 font-bold text-slate-950">FX</div>
        <h1 className="text-2xl font-bold">Проверка доступа на сервере</h1>
        <p className="mt-3 text-sm text-emerald-300">Сессия проверена на сервере (getClaims).</p>
        {databaseError ? (
          <p role="alert" className="mt-5 rounded-xl bg-red-950/40 p-4 text-sm text-red-200">
            Ошибка проверки базы: {databaseError.message}
          </p>
        ) : (
          <p className="mt-5 rounded-xl bg-emerald-950/30 p-4 text-sm text-emerald-200">
            Чтение через PostgreSQL RLS выполнено. Доступных процессов: {count ?? 0}
          </p>
        )}
        <p className="mt-5 text-xs text-slate-400">
          Этот тест не подтверждает доступ ко всем данным команды: совместные права проверяются отдельно.
        </p>
        <Link className="mt-6 inline-block rounded-lg border border-cyan-400/30 px-4 py-2 text-sm text-cyan-200" href="/">
          Вернуться к аналитике
        </Link>
      </section>
    </main>
  );
}

// Prerender a harmless fallback, then render session-sensitive data per request.
export default function AuthCheckPage() {
  return (
    <Suspense
      fallback={
        <main className="min-h-screen bg-[#080d18] px-6 py-14 text-slate-100">
          <p role="status" className="mx-auto max-w-xl text-sm text-slate-300">
            Проверка серверной сессии...
          </p>
        </main>
      }
    >
      <AuthCheckContent />
    </Suspense>
  );
}
