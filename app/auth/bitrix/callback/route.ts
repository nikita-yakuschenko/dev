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
  const denied = new NextResponse("Access denied", {status:403});
  if (!domain || !code || !consume(params.get("state") ?? "", req.cookies.get(stateCookie)?.value))
    return denied;

  try {
    const token = await post("https://oauth.bitrix.info/oauth/token/", {
      grant_type:"authorization_code", code, client_id:process.env.B24_CLIENT_ID!,
      client_secret:process.env.B24_CLIENT_SECRET!, redirect_uri:process.env.B24_REDIRECT_URI!,
    });
    const auth = token?.access_token;
    if (!auth) return denied;
    // token.domain may identify the OAuth server instead of the portal.
    const base = token.client_endpoint;
    if (base !== `https://${domain}/rest/`) return denied;
    const {result:user} = await post(base + "user.current.json", {auth});
    if (user?.ACTIVE !== true || !/^[1-9]\d*$/.test(user.ID)) return denied;
    // user.current omits USER_TYPE. Check the same account in the directory.
    const id = String(user.ID);
    const {result} = await post(base + "user.get.json", {auth, "FILTER[ID]":id});
    if (!Array.isArray(result) || !result.some(u => String(u.ID) === id &&
        u.ACTIVE === true && u.USER_TYPE === "employee")) return denied;

    const res = new NextResponse(null, {status:302, headers:{Location:"/", "Cache-Control":"no-store"}});
    res.cookies.set(session, issue(id, domain, req.headers), {...options, maxAge:ttl});
    res.cookies.set(stateCookie, "", {...options, maxAge:0});
    return res;
  } catch {
    return new NextResponse("OAuth unavailable", {status:502});
  }
}
