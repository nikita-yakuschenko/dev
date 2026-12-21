import { loginPath, nextCookie } from "@/lib/login-path";
import { NextRequest, NextResponse } from "next/server";
import { newState, options, stateCookie } from "@/lib/session";

export function GET(req: NextRequest) {
  const {B24_DOMAIN: domain, B24_CLIENT_ID: client_id, B24_REDIRECT_URI: redirect_uri} = process.env;
  if (!domain || !/^[a-z0-9-]+\.bitrix24\.ru$/.test(domain) || !client_id ||
      !redirect_uri?.startsWith("https://") || !process.env.B24_CLIENT_SECRET ||
      Buffer.byteLength(process.env.SESSION_SECRET ?? "") < 32)
    return new NextResponse("OAuth unavailable", {status: 503});

  const state = newState();
  const url = new URL(`https://${domain}/oauth/authorize/`);
  url.search = new URLSearchParams({client_id, redirect_uri, response_type:"code", state}).toString();
  const res = NextResponse.redirect(url, 302);
  res.headers.set("Cache-Control", "no-store");
  res.cookies.set(stateCookie, state, {...options, maxAge: 600});
  const path = loginPath(req.nextUrl.searchParams.get("next"));
  res.cookies.set(nextCookie, path, {...options, maxAge:600});
  return res;
}
