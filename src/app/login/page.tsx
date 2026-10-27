"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import type { User } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/client";

export default function LoginPage() {
  const supabase = useMemo(() => createClient(), []);

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [user, setUser] = useState<User | null>(null);
  const [checking, setChecking] = useState(true);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    let active = true;

    supabase.auth.getUser().then(({ data }) => {
      if (active) setUser(data.user);
    }).finally(() => {
      if (active) setChecking(false);
    });

    const { data: { subscription } } =
      supabase.auth.onAuthStateChange((_event, session) => {
        if (active) setUser(session?.user ?? null);
      });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [supabase]);

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    setMessage("");

    try {
      const { data, error } =
        await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });

      if (error) throw error;

      setUser(data.user);
      setPassword("");
      setMessage("Вход выполнен успешно.");
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Не удалось выполнить вход."
      );
    } finally {
      setLoading(false);
    }
  }

  async function testDatabase() {
    setLoading(true);
    setMessage("");

    try {
      const { count, error } = await supabase
        .from("processes")
        .select("id", { count: "exact", head: true });

      if (error) throw error;

      setMessage(
        "Доступ к базе данных подтверждён. " +
        "Ваших процессов: " + (count ?? 0)
      );
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Ошибка доступа к базе данных."
      );
    } finally {
      setLoading(false);
    }
  }

  async function signOut() {
    setLoading(true);
    const { error } = await supabase.auth.signOut();

    if (error) {
      setMessage(error.message);
    } else {
      setUser(null);
      setMessage("Вы вышли из системы.");
    }

    setLoading(false);
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#080d18] px-5 py-12 text-white">
      <div className="w-full max-w-md rounded-3xl border border-white/10 bg-[#111b2d] p-8 shadow-2xl">
        <div className="mb-8 flex items-center gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-cyan-400 font-black text-slate-950">
            FX
          </div>
          <div>
            <h1 className="text-xl font-bold">FRICTION X-RAY</h1>
            <p className="text-xs tracking-widest text-cyan-400">
              SECURE ACCESS
            </p>
          </div>
        </div>

        <h2 className="text-2xl font-bold">
          Вход в систему
        </h2>
        <p className="mt-2 text-sm text-slate-400">
          Авторизация через Supabase
        </p>

        {checking ? (
          <p className="mt-8 text-slate-400">
            Проверка сессии...
          </p>
        ) : user ? (
          <div className="mt-8 space-y-5">
            <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4">
              <p className="font-semibold text-emerald-300">
                Авторизация успешна
              </p>
              <p className="mt-2 text-sm text-slate-300">
                Пользователь подключён к Supabase Auth.
              </p>
            </div>

            <button
              onClick={testDatabase}
              disabled={loading}
              className="w-full cursor-pointer rounded-xl bg-cyan-400 px-5 py-3 font-bold text-slate-950 disabled:opacity-50"
            >
              Проверить базу данных
            </button>

            <a
              href="/"
              className="block text-center text-sm text-cyan-300 underline"
            >
              Открыть аналитику
            </a>

            <button
              onClick={signOut}
              disabled={loading}
              className="w-full cursor-pointer rounded-xl border border-white/20 px-5 py-3 disabled:opacity-50"
            >
              Выйти из системы
            </button>
          </div>
        ) : (
          <form onSubmit={signIn} className="mt-8 space-y-5">
            <label className="block text-sm">
              Электронная почта
              <input
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="example@email.com"
                className="mt-2 w-full rounded-xl border border-white/10 bg-[#080d18] px-4 py-3 text-white outline-none focus:border-cyan-400"
              />
            </label>

            <label className="block text-sm">
              Пароль
              <input
                type="password"
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="mt-2 w-full rounded-xl border border-white/10 bg-[#080d18] px-4 py-3 text-white outline-none focus:border-cyan-400"
              />
            </label>

            <button
              type="submit"
              disabled={loading}
              className="w-full cursor-pointer rounded-xl bg-cyan-400 px-5 py-3 font-bold text-slate-950 transition hover:bg-cyan-300 disabled:opacity-50"
            >
              {loading ? "Подождите..." : "Войти"}
            </button>
          </form>
        )}

        {message && (
          <p
            role="status"
            className="mt-6 break-words rounded-xl border border-white/10 bg-[#080d18] p-4 text-sm text-slate-200"
          >
            {message}
          </p>
        )}

        <p className="mt-8 text-center text-xs text-slate-500">
          Friction X-Ray · University IT Project
        </p>
      </div>
    </main>
  );
}