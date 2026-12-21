import { bitrixPhotoUrl, bitrixUserName, userGetSelect } from "@/lib/bitrix-user";
import { getDocsDb } from "@/lib/docs/db";
import { recordAccessEvent } from "@/lib/notifications";

// A live Bitrix24 admin token may read the directory while its admin check is fresh.
const adminTokenFreshness = 5 * 60 * 1000;
const directoryPageSize = 50;
const directoryMaxPages = 40;

export type PortalUser = {
  userId: string;
  name: string;
  photo: string | null;
  isAdmin: boolean;
  lastSeenAt: number | null;
  blocked: boolean;
};

export type UserDirectory = { users: PortalUser[]; fromBitrix24: boolean };

type LocalUserRow = {
  userId: string;
  lastSeenAt: number;
  is_admin: number;
  user_name: string | null;
  user_photo: string | null;
};

type AdminSessionRow = { b24Domain: string; access_token: string };

/** The freshest admin session token, or nothing when no admin has visited recently. */
function liveAdminSession() {
  const now = Date.now();
  return getDocsDb()
    .prepare(
      `SELECT b24Domain, access_token FROM sessions
       WHERE is_admin = 1 AND revokedAt IS NULL AND expiresAt > ? AND access_token IS NOT NULL
         AND admin_checked_at > ?
       ORDER BY admin_checked_at DESC, lastSeenAt DESC LIMIT 1`,
    )
    .get(now, now - adminTokenFreshness) as AdminSessionRow | undefined;
}

async function fetchDirectory(domain: string, token: string) {
  const users: Record<string, unknown>[] = [];
  for (let page = 0; page < directoryMaxPages; page++) {
    const fields = new URLSearchParams({
      auth: token,
      start: String(page * directoryPageSize),
      "PARAMS[NAV_PARAMS][perpage]": String(directoryPageSize),
      "FILTER[ACTIVE]": "true",
    });
    userGetSelect.forEach((field, index) => fields.set(`select[${index}]`, field));
    const res = await fetch(`https://${domain}/rest/user.get.json`, {
      method: "POST",
      body: fields,
      cache: "no-store",
      signal: AbortSignal.timeout(10000),
    });
    const payload = (await res.json().catch(() => null)) as
      | { result?: unknown; error?: string }
      | null;
    if (!res.ok || !payload || payload.error) {
      throw new Error(payload?.error ?? `http_${res.status}`);
    }
    const batch = Array.isArray(payload?.result) ? (payload.result as Record<string, unknown>[]) : [];
    users.push(...batch);
    if (batch.length < directoryPageSize) break;
  }
  return users;
}

function localUsers() {
  return getDocsDb()
    .prepare(
      `SELECT userId, lastSeenAt, is_admin, user_name, user_photo
       FROM sessions ORDER BY lastSeenAt DESC`,
    )
    .all() as LocalUserRow[];
}

function blockedIds() {
  const rows = getDocsDb().prepare("SELECT userId FROM access_blocks").all() as { userId: string }[];
  return new Set(rows.map((row) => row.userId));
}

/** Fold session rows into one entry per user; rows arrive newest first. */
function localEntries(blocked: Set<string>) {
  const users = new Map<string, PortalUser>();
  for (const row of localUsers()) {
    const known = users.get(row.userId);
    if (known) {
      known.isAdmin ||= row.is_admin === 1;
      continue;
    }
    users.set(row.userId, {
      userId: row.userId,
      name: row.user_name ?? `Пользователь ${row.userId}`,
      photo: row.user_photo,
      isAdmin: row.is_admin === 1,
      lastSeenAt: row.lastSeenAt,
      blocked: blocked.has(row.userId),
    });
  }
  return users;
}

function sorted(users: PortalUser[]) {
  return users.sort((a, b) => a.name.localeCompare(b.name, "ru"));
}

/**
 * Every portal user from the Bitrix24 directory, with roles and visits from the
 * local sessions. Falls back to the users who have signed in when the directory
 * is unavailable, so the admin page never fails.
 */
export async function listPortalUsers(): Promise<UserDirectory> {
  const blocked = blockedIds();
  const local = localEntries(blocked);
  const adminSession = liveAdminSession();

  if (adminSession) {
    try {
      const directory = await fetchDirectory(adminSession.b24Domain, adminSession.access_token);
      const users = new Map<string, PortalUser>();
      for (const entry of directory) {
        const userId = String(entry.ID ?? "");
        if (!userId) continue;
        if (entry.USER_TYPE && entry.USER_TYPE !== "employee") continue;
        const known = local.get(userId);
        users.set(userId, {
          userId,
          name: bitrixUserName(entry, known?.name ?? `Пользователь ${userId}`),
          photo: bitrixPhotoUrl(entry.PERSONAL_PHOTO, adminSession.b24Domain) ?? known?.photo ?? null,
          isAdmin: known?.isAdmin ?? false,
          lastSeenAt: known?.lastSeenAt ?? null,
          blocked: blocked.has(userId),
        });
      }
      // Portal visitors missing from the directory stay visible.
      for (const [userId, known] of local) {
        if (!users.has(userId)) users.set(userId, known);
      }
      return { users: sorted([...users.values()]), fromBitrix24: true };
    } catch (error) {
      console.warn("b24.user.directory", {
        reason: error instanceof Error ? error.message : "unknown",
      });
    }
  }

  return { users: sorted([...local.values()]), fromBitrix24: false };
}

export function isUserBlocked(userId: string) {
  return !!getDocsDb().prepare("SELECT 1 FROM access_blocks WHERE userId = ?").get(userId);
}

/** Close access and drop every live session of the user. */
export function blockUser(userId: string, name: string, blockedBy: string) {
  const db = getDocsDb();
  const now = Date.now();
  db.transaction(() => {
    db.prepare(
      `INSERT INTO access_blocks (userId, blockedAt, blockedBy, blocked_name)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(userId) DO UPDATE SET
         blockedAt = excluded.blockedAt, blockedBy = excluded.blockedBy,
         blocked_name = excluded.blocked_name`,
    ).run(userId, now, blockedBy, name);
    db.prepare("UPDATE sessions SET revokedAt = ? WHERE userId = ? AND revokedAt IS NULL").run(
      now,
      userId,
    );
  })();
  recordAccessEvent("access.block", { userId, userName: name });
  console.info("access.block", { userId, blockedBy });
}

export function unblockUser(userId: string) {
  const row = getDocsDb()
    .prepare("SELECT blocked_name FROM access_blocks WHERE userId = ?")
    .get(userId) as { blocked_name: string | null } | undefined;
  getDocsDb().prepare("DELETE FROM access_blocks WHERE userId = ?").run(userId);
  recordAccessEvent("access.unblock", { userId, userName: row?.blocked_name ?? null });
  console.info("access.unblock", { userId });
}
