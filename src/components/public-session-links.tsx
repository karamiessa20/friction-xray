"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";

type SessionStatus = "checking" | "signed-in" | "signed-out";

/**
 * Small public-header UX component, NOT a permissions gate.
 * All protected data is still checked by the existing server guard and RLS.
 * /logout is the explicit logout route installed in v2.5.2.
 */
export default function PublicSessionLinks({ placement = "header" }: { placement?: "header" | "footer" }) {
  const [status, setStatus] = useState<SessionStatus>("checking");
  const supabase = useMemo(() => createClient(), []);

  useEffect(() => {
    let active = true;
    let eventReceived = false;
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "INITIAL_SESSION" || event === "SIGNED_IN" || event === "SIGNED_OUT" || event === "TOKEN_REFRESHED") {
        eventReceived = true;
        if (active) setStatus(session ? "signed-in" : "signed-out");
      }
    });
    void supabase.auth.getSession().then(({ data, error }) => {
      if (active && !eventReceived) setStatus(!error && data.session ? "signed-in" : "signed-out");
    }).catch(() => {
      if (active && !eventReceived) setStatus("signed-out");
    });
    return () => { active = false; subscription.unsubscribe(); };
  }, [supabase]);

  if (placement === "footer") {
    if (status === "checking") return null;
    return status === "signed-in" ? (
      <Link href="/logout" className="rounded-xl border border-white/25 px-6 py-3 text-sm font-semibold hover:bg-white/10">Выйти из системы</Link>
    ) : (
      <Link href="/login" className="rounded-xl border border-white/25 px-6 py-3 text-sm font-semibold hover:bg-white/10">Войти в аккаунт</Link>
    );
  }

  return (
    <div className="flex flex-wrap items-center gap-2" aria-label="Аккаунт">
      {status !== "signed-in" && status !== "checking" && (
        <Link href="/login" className="rounded-xl border border-white/20 px-4 py-2.5 text-sm font-semibold transition hover:bg-white/10">Войти</Link>
      )}
      <Link href="/workspace" className="rounded-xl bg-cyan-400 px-4 py-2.5 text-sm font-bold text-slate-950 transition hover:bg-cyan-300">Рабочая область <span aria-hidden="true">↗</span></Link>
      {status === "signed-in" && (
        <Link href="/logout" className="rounded-xl border border-white/20 px-4 py-2.5 text-sm font-semibold transition hover:bg-rose-400/10">Выйти из системы</Link>
      )}
    </div>
  );
}
