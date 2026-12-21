import { bitrixPhotoUrl, bitrixUserName, userGetSelect } from "@/lib/bitrix-user";
import { getDocsDb } from "@/lib/docs/db";
import { recordAccessEvent } from "@/lib/notifications";

// A live Bitrix24 admin token may read the directory while its admin check is fresh.
const adminTokenFreshness = 5 * 60 * 1000;
const directoryPageSize = 50;
const directoryMaxPages = 40;

/** Admin users page pages the directory 20 rows at a time. */
export const usersPageSize = 20;

export type PortalUser = {
  userId: string;
  name: string;
  photo: string | null;
  isAdmin: boolean;
  lastSeenAt: number | null;
  blocked: boolean;
};

export type UserDirectory = { users: PortalUser[]; fromBitrix24: boolean };

/** Who is looking at the list: their role is the only verified Bitrix24 admin role. */
export type DirectoryViewer = { userId?: string | null; isAdmin?: boolean };

export type UsersPage = { rows: PortalUser[]; page: number; pages: number; total: number };

/** Server-side search and paging over the already loaded directory. */
export function pagePortalUsers(
  users: PortalUser[],
  { q, page: requestedPage }: { q?: string; page?: number } = {},
): UsersPage {
  const needle = (q ?? "").trim().toLocaleLowerCase("ru");
  const matched = needle
    ? users.filter((user) => user.name.toLocaleLowerCase("ru").includes(needle))
    : users;
  const pages = Math.max(1, Math.ceil(matched.length / usersPageSize));
  const requested = Math.floor(requestedPage ?? 1);
  const page = Math.min(Math.max(Number.isFinite(requested) ? requested : 1, 1), pages);
  return {
    rows: matched.slice((page - 1) * usersPageSize, page * usersPageSize),
    page,
    pages,
    total: matched.length,
  };
}

type LocalUserRow = {
  userId: string;
  lastSeenAt: number;
  is_admin: number;
  user_name: string | null;
  user_photo: string | null;
};

type AdminSessionRow = { b24Domain: string; access_token: string };

/**
 * Access blocks, sessions and the Bitrix24 directory meet by user id. SQLite and
 * REST hand it back as different types, so every comparison uses this one key.
 */
export function userKey(value: unknown) {
  return String(value ?? "").trim();
}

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
  return new Set(rows.map((row) => userKey(row.userId)));
}

/** Fold session rows into one entry per user; rows arrive newest first. */
function localEntries(blocked: Set<string>) {
  const users = new Map<string, PortalUser>();
  for (const row of localUsers()) {
    const userId = userKey(row.userId);
    if (!userId) continue;
    const known = users.get(userId);
    if (known) {
      known.isAdmin ||= row.is_admin === 1;
      continue;
    }
    users.set(userId, {
      userId,
      name: row.user_name?.trim() || `Пользователь ${userId}`,
      photo: row.user_photo,
      isAdmin: row.is_admin === 1,
      lastSeenAt: row.lastSeenAt,
      blocked: blocked.has(userId),
    });
  }
  return users;
}

function sorted(users: PortalUser[]) {
  // Open access first; inside a group the list stays alphabetical.
  return users.sort(
    (a, b) => Number(a.blocked) - Number(b.blocked) || a.name.localeCompare(b.name, "ru"),
  );
}

/** Only the viewer's own row may carry a verified admin role; everybody else is staff. */
function withViewerRole(users: PortalUser[], viewer: DirectoryViewer) {
  const viewerId = userKey(viewer.userId);
  for (const user of users) user.isAdmin = !!viewer.isAdmin && user.userId === viewerId;
  return users;
}

/**
 * Every portal user from the Bitrix24 directory, with role and visits from the
 * local sessions. Falls back to the users who have signed in when the directory
 * is unavailable, so the admin page never fails.
 */
export async function listPortalUsers(viewer: DirectoryViewer = {}): Promise<UserDirectory> {
  const blocked = blockedIds();
  const local = localEntries(blocked);
  const adminSession = liveAdminSession();

  if (adminSession) {
    try {
      const directory = await fetchDirectory(adminSession.b24Domain, adminSession.access_token);
      const users = new Map<string, PortalUser>();
      for (const entry of directory) {
        const userId = userKey(entry.ID);
        if (!userId) continue;
        if (entry.USER_TYPE && entry.USER_TYPE !== "employee") continue;
        const known = local.get(userId);
        const name = bitrixUserName(entry, known?.name ?? "");
        // A row without a name is a technical login, not a colleague.
        if (!name) continue;
        users.set(userId, {
          userId,
          name,
          photo: bitrixPhotoUrl(entry.PERSONAL_PHOTO, adminSession.b24Domain) ?? known?.photo ?? null,
          isAdmin: false,
          lastSeenAt: known?.lastSeenAt ?? null,
          blocked: blocked.has(userId),
        });
      }
      // Only active employees: a session without a directory entry is not staff.
      return { users: withViewerRole(sorted([...users.values()]), viewer), fromBitrix24: true };
    } catch (error) {
      console.warn("b24.user.directory", {
        reason: error instanceof Error ? error.message : "unknown",
      });
    }
  }

  return { users: withViewerRole(sorted([...local.values()]), viewer), fromBitrix24: false };
}

export function isUserBlocked(userId: string) {
  // trim(): rows written before the key was normalized may carry stray spaces.
  return !!getDocsDb()
    .prepare("SELECT 1 FROM access_blocks WHERE trim(userId) = ?")
    .get(userKey(userId));
}

/** Close access and drop every live session of the user. */
export function blockUser(userId: string, name: string, blockedBy: string) {
  const db = getDocsDb();
  const key = userKey(userId);
  const now = Date.now();
  db.transaction(() => {
    db.prepare(
      `INSERT INTO access_blocks (userId, blockedAt, blockedBy, blocked_name)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(userId) DO UPDATE SET
         blockedAt = excluded.blockedAt, blockedBy = excluded.blockedBy,
         blocked_name = excluded.blocked_name`,
    ).run(key, now, blockedBy, name);
    db.prepare("UPDATE sessions SET revokedAt = ? WHERE userId = ? AND revokedAt IS NULL").run(
      now,
      key,
    );
  })();
  recordAccessEvent("access.block", { userId: key, userName: name });
  console.info("access.block", { userId: key, blockedBy });
}

export function unblockUser(userId: string) {
  const db = getDocsDb();
  const key = userKey(userId);
  const row = db
    .prepare("SELECT blocked_name FROM access_blocks WHERE trim(userId) = ?")
    .get(key) as { blocked_name: string | null } | undefined;
  db.prepare("DELETE FROM access_blocks WHERE trim(userId) = ?").run(key);
  recordAccessEvent("access.unblock", { userId: key, userName: row?.blocked_name ?? null });
  console.info("access.unblock", { userId: key });
}
