import { checkUserAdmin, rememberSessionRole } from "@/lib/admin/roles";
import { isUserBlocked } from "@/lib/admin/user-directory";
import { bitrixPhotoUrl, bitrixUserName, userGetSelect } from "@/lib/bitrix-user";
import { loginPath, nextCookie } from "@/lib/login-path";
import { recordAccessEvent } from "@/lib/notifications";
import { publicUrl } from "@/lib/public-url";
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
  function denied(
    error: "state" | "oauth" | "not_employee" | "blocked",
    stage: "state" | "token" | "endpoint" | "user" | "account" | "access" | "exception",
    detail?: string,
  ) {
    // Never log code, access tokens or client secrets.
    console.warn("b24.auth.denied",
      detail ? { reason: error, stage, error: detail } : { reason: error, stage });
    const res = NextResponse.redirect(publicUrl("/login?error=" + error, req), 303);
    res.headers.set("Cache-Control", "no-store");
    return res;
  }

  try {
    if (!consume(params.get("state") ?? "", req.cookies.get(stateCookie)?.value))
      return denied("state", "state");
    if (!domain || !code) return denied("oauth", "token");
    const token = await post("https://oauth.bitrix.info/oauth/token/", {
      grant_type:"authorization_code", code, client_id:process.env.B24_CLIENT_ID!,
      client_secret:process.env.B24_CLIENT_SECRET!, redirect_uri:process.env.B24_REDIRECT_URI!,
    });
    const auth = token?.access_token;
    if (!auth) return denied("oauth", "token");
    // token.domain may identify the OAuth server instead of the portal.
    const base = token.client_endpoint;
    if (base !== `https://${domain}/rest/`) return denied("oauth", "endpoint");
    const {result:user} = await post(base + "user.current.json", {auth});
    if (user?.ACTIVE !== true || !/^[1-9]\d*$/.test(user.ID)) return denied("oauth", "user");
    // user.current omits USER_TYPE. Check the same account in the directory.
    const id = String(user.ID);
    const fields: Record<string, string> = {
      auth, "FILTER[ID]": id, IMAGE_RESIZE: "medium",
    };
    userGetSelect.forEach((field, i) => { fields[`select[${i}]`] = field; });
    const {result} = await post(base + "user.get.json", fields);
    const account = Array.isArray(result) && result.find(u => String(u.ID) === id);
    if (account?.ACTIVE !== true) return denied("oauth", "account");
    if (account.USER_TYPE !== "employee") return denied("not_employee", "account");
    const name = bitrixUserName(account as Record<string, unknown>, `Пользователь ${id}`);
    const ip = req.headers.get("x-forwarded-for")?.split(",")[0] ?? null;
    const userAgent = req.headers.get("user-agent");
    // Blocking revokes sessions, so the block is re-checked before a new session is issued.
    if (isUserBlocked(id)) {
      recordAccessEvent("blocked", { userId: id, userName: name, ip, userAgent });
      return denied("blocked", "access");
    }

    // Bitrix24 admins may edit documentation. Scope failures degrade to non-admin.
    let isAdmin = false;
    try {
      isAdmin = (await checkUserAdmin(domain, auth)).isAdmin;
    } catch (error) {
      console.warn("b24.admin.check", { reason: error instanceof Error ? error.name : "unknown" });
    }

    const path = loginPath(req.cookies.get(nextCookie)?.value);
    const value = issue(id, domain, req.headers);
    recordAccessEvent("login", { userId: id, userName: name, ip, userAgent });
    rememberSessionRole(value, isAdmin, {
      accessToken: auth,
      refreshToken: token.refresh_token,
    }, {
      name,
      photo: bitrixPhotoUrl((account as Record<string, unknown>).PERSONAL_PHOTO, domain),
    });
    const res = NextResponse.redirect(publicUrl(path, req), 302);
    res.headers.set("Cache-Control", "no-store");
    res.cookies.set(nextCookie, "", {...options, maxAge:0});
    res.cookies.set(session, value, {...options, maxAge:ttl});
    res.cookies.set(stateCookie, "", {...options, maxAge:0});
    return res;
  } catch (error) {
    return denied("oauth", "exception", error instanceof Error ? error.message : "unknown");
  }
}
