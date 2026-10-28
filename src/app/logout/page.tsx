"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";

/**
 * v2.5.2: Explicit logout destination.
 * It is deliberately separate from /login: v2.5.1 immediately redirects
 * already-authenticated users away from /login to /workspace.
 * This route never writes to application tables or modifies RLS policies.
 */
export default function LogoutPage() {
  const started = useRef(false);
  const [isWorking, setIsWorking] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  async function signOutCurrentSession() {
    setIsWorking(true);
    setErrorMessage(null);
    try {
      // Sign out of the current browser session; don't revoke other devices.
      const supabase = createClient();
      const { error } = await supabase.auth.signOut({ scope: "local" });
      if (error) throw error;

      // On success, force a fresh server request so Supabase SSR cookies and
      // Next.js protected-route checks see the logged-out state.
      window.location.replace("/login");
    } catch {
      setErrorMessage("Не удалось выйти. Проверьте подключение к интернету и повторите попытку.");
      setIsWorking(false);
    }
  }

  useEffect(() => {
    // In React Strict Mode the effect may run twice in development.
    if (started.current) return;
    started.current = true;
    void signOutCurrentSession();
    // Intentionally start sign-out once on entry to this explicit route.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#080d18] px-5 py-10 text-slate-100">
      <section className="w-full max-w-md rounded-2xl border border-white/10 bg-[#101b2d] p-8 shadow-xl">
        <div className="mb-7 flex items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-cyan-400 font-black text-slate-950">FX</span>
          <div>
            <p className="font-bold tracking-wide">FRICTION X-RAY</p>
            <p className="text-xs uppercase tracking-[.16em] text-cyan-300">Secure access</p>
          </div>
        </div>
        <h1 className="text-2xl font-bold">Выход из системы</h1>
        {isWorking ? (
          <p role="status" className="mt-4 text-sm text-slate-300">Завершаем текущий сеанс…</p>
        ) : (
          <div role="alert" className="mt-5 rounded-xl border border-rose-400/30 bg-rose-500/10 p-4">
            <p className="text-sm text-rose-200">{errorMessage}</p>
            <button
              type="button"
              onClick={() => void signOutCurrentSession()}
              className="mt-4 rounded-lg bg-cyan-400 px-4 py-2 font-semibold text-slate-950 hover:bg-cyan-300"
            >
              Повторить выход
            </button>
          </div>
        )}
        <Link href="/workspace" className="mt-6 inline-block text-sm text-cyan-300 underline underline-offset-4">
          Вернуться в рабочую область
        </Link>
      </section>
    </main>
  );
}
