import { getDocsDb } from "@/lib/docs/db";
import { verify } from "@/lib/session";

export const adminRefreshInterval = 5 * 60 * 1000;

export type SessionRole = "none" | "user" | "admin";

type SessionRow = {
  b24Domain: string;
  is_admin: number;
  admin_checked_at: number;
  access_token: string | null;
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

/** Persist the role and profile determined during login. */
export function rememberSessionRole(
  value: string | undefined,
  isAdmin: boolean,
  accessToken?: string | null,
  user?: { name?: string | null; photo?: string | null },
) {
  const id = verify("session", value);
  if (!id) return;
  getDocsDb()
    .prepare(
      `UPDATE sessions
       SET is_admin = ?, admin_checked_at = ?, access_token = COALESCE(?, access_token),
           user_name = COALESCE(?, user_name), user_photo = COALESCE(?, user_photo)
       WHERE id = ?`,
    )
    .run(
      isAdmin ? 1 : 0,
      Date.now(),
      accessToken ?? null,
      user?.name ?? null,
      user?.photo ?? null,
      id,
    );
}

/**
 * Resolve the current role and profile from the session row and re-check
 * Bitrix24 at most once every five minutes. Scope or network failures degrade
 * to a non-admin.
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
      `SELECT b24Domain, is_admin, admin_checked_at, access_token, user_name, user_photo
       FROM sessions WHERE id = ? AND revokedAt IS NULL AND expiresAt > ?`,
    )
    .get(id, now) as (SessionRow & { user_name: string | null; user_photo: string | null }) | undefined;
  if (!row) return { role: "none", name: null, photo: null };

  const profile = { name: row.user_name, photo: row.user_photo };

  if (now - row.admin_checked_at < adminRefreshInterval) {
    return { role: row.is_admin ? "admin" : "user", ...profile };
  }

  let isAdmin = false;
  if (row.access_token) {
    try {
      const result = await checkUserAdmin(row.b24Domain, row.access_token);
      isAdmin = result.isAdmin;
    } catch (error) {
      logAdminCheck(error instanceof Error ? error.name : "unknown");
    }
  }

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
