import { NextResponse } from "next/server";
import { CSRF_COOKIE, SESSION_COOKIE, csrfCookieOptions, generateToken } from "@/server/cookies";
import { SECURITY_HEADERS } from "@/server/securityHeaders";

const PUBLIC_PATHS = ["/login", "/offline"];

function withHeaders(response) {
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) response.headers.set(name, value);
  return response;
}

export function proxy(request) {
  const { pathname } = request.nextUrl;

  // Quick check only; pages and APIs verify the session against the database.
  const isPublic = PUBLIC_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`));
  if (!isPublic && !pathname.startsWith("/api/") && !request.cookies.has(SESSION_COOKIE)) {
    // Remember where the user was going; login checks it is a safe local path.
    const target = new URL("/login", request.url);
    const params = new URLSearchParams(request.nextUrl.search);
    params.delete("_rsc");
    const query = params.toString();
    const wanted = query ? `${pathname}?${query}` : pathname;
    if (request.method === "GET" && pathname !== "/" && wanted.length <= 1000) target.searchParams.set("next", wanted);
    return withHeaders(NextResponse.redirect(target));
  }

  if (request.cookies.has(CSRF_COOKIE)) return withHeaders(NextResponse.next());

  // First visit: issue a CSRF token and expose it to this same render.
  const token = generateToken();
  request.cookies.set(CSRF_COOKIE, token);
  const response = NextResponse.next({ request: { headers: request.headers } });
  response.cookies.set(CSRF_COOKIE, token, csrfCookieOptions);
  return withHeaders(response);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|icons/|sw.js|manifest.webmanifest|.*\\.(?:png|svg|ico|js|css|txt)$).*)"],
};
