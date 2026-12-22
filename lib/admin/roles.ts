import { getDocsDb } from "@/lib/docs/db";
import { verify } from "@/lib/session";

export const adminRefreshInterval = 5 * 60 * 1000;

// oauth.bitrix.info is the authorization server the login callback already uses.
const oauthTokenUrl = "https://oauth.bitrix.info/oauth/token/";
// Bitrix24 access tokens live one hour; these answers mean the stored pair needs a refresh.
const staleTokenErrors = new Set(["expired_token", "invalid_token", "NO_AUTH_FOUND"]);

export type SessionRole = "none" | "user" | "admin";

type SessionRow = {
  b24Domain: string;
  is_admin: number;
  admin_checked_at: number;
  access_token: string | null;
  refresh_token: string | null;
  user_name: string | null;
  user_photo: string | null;
};

type AdminCheck = { isAdmin: boolean; reason?: string };

export async function checkUserAdmin(domain: string, token: string): Promise<AdminCheck> {
  const res = await fetch(`https://${domain}/rest/user.admin`, {
    method: "POST",
    body: new URLSearchParams({ auth: token }),
    cache: "no-store",
    signal: AbortSignal.timeout(10000),
  });
  const payload = (await res.json().catch(() => null)) as
    | { result?: unknown; error?: string; error_description?: string }
    | null;

  if (!res.ok) {
    const reason = payload?.error ?? `http_${res.status}`;
    logAdminCheck(reason);
    return { isAdmin: false, reason };
  }
  if (payload?.error) {
    logAdminCheck(payload.error);
    return { isAdmin: false, reason: payload.error };
  }
  return { isAdmin: payload?.result === true };
}

function logAdminCheck(reason: string) {
  console.warn("b24.admin.check", { reason });
}

/**
 * Exchange the stored refresh token for a new pair and keep it instead of the
 * old one. Returns the access token now stored for the session: a parallel tab
 * may have rotated the pair first, so the session row wins over our response.
 */
async function refreshAccessToken(id: string, stale: SessionRow) {
  const db = getDocsDb();
  const stored = () =>
    (db.prepare("SELECT access_token FROM sessions WHERE id=?").get(id) as
      | { access_token: string | null }
      | undefined)?.access_token;

  if (!stale.refresh_token) return;
  const query = new URLSearchParams({
    grant_type: "refresh_token",
    client_id: process.env.B24_CLIENT_ID ?? "",
    client_secret: process.env.B24_CLIENT_SECRET ?? "",
    refresh_token: stale.refresh_token,
  });
  let payload: { access_token?: string; refresh_token?: string; client_endpoint?: string; error?: string } | null = null;
  try {
    const res = await fetch(oauthTokenUrl + "?" + query, {
      cache: "no-store",
      signal: AbortSignal.timeout(10000),
    });
    payload = await res.json().catch(() => null);
  } catch (error) {
    console.warn("b24.token.refresh", { reason: error instanceof Error ? error.name : "unknown" });
  }

  if (!payload?.access_token) {
    // Never log the pair itself, only the reason the exchange was refused.
    if (payload?.error) console.warn("b24.token.refresh", { reason: payload.error });
    const current = stored();
    return current && current !== stale.access_token ? current : undefined;
  }
  // The token is only usable against the portal this session was issued for.
  if (payload.client_endpoint !== `https://${stale.b24Domain}/rest/`) {
    console.warn("b24.token.refresh", { reason: "endpoint" });
    return;
  }

  db.prepare(
    `UPDATE sessions SET access_token = ?, refresh_token = COALESCE(?, refresh_token)
     WHERE id = ? AND access_token IS ?`,
  ).run(payload.access_token, payload.refresh_token ?? null, id, stale.access_token);

  // Whatever the row holds now is the pair the next call has to use.
  return stored() ?? payload.access_token;
}

/** Persist the role and profile determined during login. */
export function rememberSessionRole(
  value: string | undefined,
  isAdmin: boolean,
  tokens: { accessToken?: string | null; refreshToken?: string | null } = {},
  user?: { name?: string | null; photo?: string | null },
) {
  const id = verify("session", value);
  if (!id) return;
  getDocsDb()
    .prepare(
      `UPDATE sessions
       SET is_admin = ?, admin_checked_at = ?,
           access_token = COALESCE(?, access_token),
           refresh_token = COALESCE(?, refresh_token),
           user_name = COALESCE(?, user_name), user_photo = COALESCE(?, user_photo)
       WHERE id = ?`,
    )
    .run(
      isAdmin ? 1 : 0,
      Date.now(),
      tokens.accessToken ?? null,
      tokens.refreshToken ?? null,
      user?.name ?? null,
      user?.photo ?? null,
      id,
    );
}

/**
 * Resolve the current role and profile from the session row and re-check
 * Bitrix24 at most once every five minutes. A stale access token is refreshed
 * before giving up, and a check that got no definite answer keeps the role
 * stored at login instead of demoting the owner.
 */
export async function sessionView(
  value?: string,
): Promise<{ role: SessionRole; name: string | null; photo: string | null }> {
  const id = verify("session", value);
  if (!id) return { role: "none", name: null, photo: null };

  const db = getDocsDb();
  const now = Date.now();
  const row = db
    .prepare(
      `SELECT b24Domain, is_admin, admin_checked_at, access_token, refresh_token,
              user_name, user_photo
       FROM sessions WHERE id = ? AND revokedAt IS NULL AND expiresAt > ?`,
    )
    .get(id, now) as SessionRow | undefined;
  if (!row) return { role: "none", name: null, photo: null };

  const profile = { name: row.user_name, photo: row.user_photo };

  if (now - row.admin_checked_at < adminRefreshInterval) {
    return { role: row.is_admin ? "admin" : "user", ...profile };
  }

  const ask = async (token: string) => {
    try {
      return await checkUserAdmin(row.b24Domain, token);
    } catch (error) {
      logAdminCheck(error instanceof Error ? error.name : "unknown");
      return undefined;
    }
  };

  let answer = row.access_token ? await ask(row.access_token) : undefined;
  if (answer?.reason && staleTokenErrors.has(answer.reason)) {
    const token = await refreshAccessToken(id, row);
    if (token) answer = await ask(token);
  }

  const isAdmin = answer && !answer.reason ? answer.isAdmin : row.is_admin === 1;
  db.prepare("UPDATE sessions SET is_admin = ?, admin_checked_at = ? WHERE id = ?").run(
    isAdmin ? 1 : 0,
    Date.now(),
    id,
  );
  return { role: isAdmin ? "admin" : "user", ...profile };
}

export async function sessionRole(value?: string): Promise<SessionRole> {
  return (await sessionView(value)).role;
}
