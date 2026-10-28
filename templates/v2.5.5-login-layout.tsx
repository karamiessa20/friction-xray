"use client";

import { useEffect, useMemo, type ReactNode } from "react";
import { createClient } from "@/lib/supabase/client";

/**
 * v2.5.5: Navigation-only login redirect.
 * Auth authorization stays in the existing server proxy and Supabase RLS.
 * The destination (/) is the public homepage, not a privileged route.
 */
export default function LoginLayout({ children }: { children: ReactNode }) {
  const supabase = useMemo(() => createClient(), []);

  useEffect(() => {
    let mounted = true;
    let redirectStarted = false;
    let checkRunning = false;

    const openHomepage = () => {
      if (!mounted || redirectStarted) return;
      redirectStarted = true;
      window.location.replace("/");
    };

    // Only decide where to navigate; this is NOT an authorization check.
    const checkForSession = async () => {
      if (!mounted || redirectStarted || checkRunning) return;
      checkRunning = true;
      try {
        const { data, error } = await supabase.auth.getSession();
        if (!error && data.session?.access_token && mounted) {
          openHomepage();
        }
      } catch {
        // Keep the login form usable if Supabase cannot be reached.
      } finally {
        checkRunning = false;
      }
    };

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (!session?.access_token) return;
      if (event !== "SIGNED_IN" && event !== "INITIAL_SESSION" && event !== "TOKEN_REFRESHED") return;
      // Supabase recommends not awaiting other auth calls inside this callback.
      // Schedule outside the callback to allow cookie storage to finish.
      window.setTimeout(() => {
        if (mounted) openHomepage();
      }, 100);
    });

    void checkForSession();
    // Fallback for auth state updated by a different browser Supabase client.
    const interval = window.setInterval(() => { void checkForSession(); }, 1200);

    return () => {
      mounted = false;
      window.clearInterval(interval);
      subscription.unsubscribe();
    };
  }, [supabase]);

  return <>{children}</>;
}
