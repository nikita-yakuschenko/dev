import { loginPath, nextCookie } from "@/lib/login-path";
import { NextRequest, NextResponse } from "next/server";
import { consume, issue, options, session, stateCookie, ttl } from "@/lib/session";

async function post(url: string, fields: Record<string,string>) {
  const res = await fetch(url, {method:"POST", body:new URLSearchParams(fields),
    redirect:"error", cache:"no-store", signal:AbortSignal.timeout(10000)});
  if (!res.ok) throw new Error("OAuth request failed");
  return res.json();
}

export async function GET(req: NextRequest) {
  const params = req.nextUrl.searchParams;
  const code = params.get("code");
  const domain = process.env.B24_DOMAIN;
  function denied(error: "state" | "oauth" | "not_employee") {
    const res = NextResponse.redirect(new URL("/login?error=" + error, req.url), 303);
    res.headers.set("Cache-Control", "no-store");
    return res;
  }

  try {
    if (!consume(params.get("state") ?? "", req.cookies.get(stateCookie)?.value))
      return denied("state");
    if (!domain || !code) return denied("oauth");
    const token = await post("https://oauth.bitrix.info/oauth/token/", {
      grant_type:"authorization_code", code, client_id:process.env.B24_CLIENT_ID!,
      client_secret:process.env.B24_CLIENT_SECRET!, redirect_uri:process.env.B24_REDIRECT_URI!,
    });
    const auth = token?.access_token;
    if (!auth) return denied("oauth");
    // token.domain may identify the OAuth server instead of the portal.
    const base = token.client_endpoint;
    if (base !== `https://${domain}/rest/`) return denied("oauth");
    const {result:user} = await post(base + "user.current.json", {auth});
    if (user?.ACTIVE !== true || !/^[1-9]\d*$/.test(user.ID)) return denied("oauth");
    // user.current omits USER_TYPE. Check the same account in the directory.
    const id = String(user.ID);
    const {result} = await post(base + "user.get.json", {auth, "FILTER[ID]":id});
    const account = Array.isArray(result) && result.find(u => String(u.ID) === id);
    if (account?.ACTIVE !== true) return denied("oauth");
    if (account.USER_TYPE !== "employee") return denied("not_employee");

    const path = loginPath(req.cookies.get(nextCookie)?.value);
    const res = NextResponse.redirect(new URL(path, req.url), 302);
    res.headers.set("Cache-Control", "no-store");
    res.cookies.set(nextCookie, "", {...options, maxAge:0});
    res.cookies.set(session, issue(id, domain, req.headers), {...options, maxAge:ttl});
    res.cookies.set(stateCookie, "", {...options, maxAge:0});
    return res;
  } catch {
    return denied("oauth");
  }
}
