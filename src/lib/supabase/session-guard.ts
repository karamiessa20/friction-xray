import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

/**
 * Refresh Supabase SSR cookies, then block app pages when no verified JWT exists.
 * DB authorization is enforced separately by PostgreSQL RLS and save functions.
 */
export async function updateSessionAndGuard(request: NextRequest) {
  let response = NextResponse.next({ request });
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

  if (!url || !key) {
    // Misconfiguration should not expose a private dashboard.
    return new NextResponse("Application authentication is not configured.", { status: 503 });
  }

  const supabase = createServerClient(url, key, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => {
          response.cookies.set(name, value, options);
        });
      },
    },
  });

  // getClaims validates the JWT; getSession() alone must NOT authorize a route.
  const { data, error } = await supabase.auth.getClaims();
  const authorized = !error && Boolean(data?.claims?.sub);
  const pathname = request.nextUrl.pathname;
  const isPublic = pathname === "/" || pathname === "/login" || pathname === "/auth/callback";

  if (!authorized && !isPublic) {
    const destination = request.nextUrl.clone();
    destination.pathname = "/login";
    destination.search = "";
    const redirect = NextResponse.redirect(destination);
    // Preserve refreshed/cleared auth cookies even across redirects.
    response.cookies.getAll().forEach((cookie) => redirect.cookies.set(cookie));
    redirect.headers.set("Cache-Control", "no-store");
    return redirect;
  }

  response.headers.set("Cache-Control", "private, no-store");
  response.headers.set("X-Content-Type-Options", "nosniff");
  response.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  return response;
}
