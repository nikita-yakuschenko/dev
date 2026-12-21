import { NextRequest, NextResponse } from "next/server";
import { ADMIN_SESSION_COOKIE, createAdminSessionValue } from "@/lib/admin/auth";
import { check, session, options, ttl } from "@/lib/session";

export function proxy(req: NextRequest) {
  const path = req.nextUrl.pathname;
  if (/^\/(auth|_next|assets)\//.test(path) ||
    ["/login", "/api/health", "/favicon.ico", "/admin/login", "/api/admin/login"].includes(path))
    return NextResponse.next();

  const admin = req.cookies.get(ADMIN_SESSION_COOKIE)?.value;
  const value = req.cookies.get(session)?.value;
  const status = admin && admin === createAdminSessionValue() ? "valid" : check(value);
  if (status) {
    const res = NextResponse.next();
    res.headers.set("Cache-Control", "private, no-store");
    if (status === "renew" && value) res.cookies.set(session, value, {...options, maxAge: ttl});
    return res;
  }

  // The documentation UI itself lives under /api.
  const api = path.startsWith("/api/") && !/^\/api\/1c-upp(\/|$)/.test(path);
  if (api || req.method !== "GET" || req.headers.get("accept")?.includes("json"))
    return NextResponse.json({error: "Unauthorized"}, {status: 401});
  // Absolute Location: in Next 16 a relative one crashes the proxy adapter with ERR_INVALID_URL.
  const login = new URL("/login", req.url);
  if (path !== "/") login.searchParams.set("next", path);
  return NextResponse.redirect(login, 302);
}
