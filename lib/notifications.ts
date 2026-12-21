import { getDocsDb } from "@/lib/docs/db";

const feedLimit = 30;
const timeZone = "Europe/Moscow";

/** Password logins share one read marker; Bitrix24 users are keyed by user id. */
export const adminReadKey = "admin";

export type NotificationViewer = { key: string; isAdmin: boolean };

export type NotificationItem = { id: string; text: string; createdAt: number; unread: boolean };

export type NotificationFeed = { items: NotificationItem[]; unread: number };

export type AccessEventKind = "login" | "blocked" | "access.block" | "access.unblock";

export type AccessEvent = {
  userId?: string | null;
  userName?: string | null;
  ip?: string | null;
  userAgent?: string | null;
};

/** Persist an access event. Never pass codes, tokens or secrets here. */
export function recordAccessEvent(kind: AccessEventKind, event: AccessEvent = {}) {
  getDocsDb()
    .prepare(
      `INSERT INTO access_events (kind, userId, userName, ip, userAgent, createdAt)
       VALUES (?, ?, ?, ?, ?, ?)`,
    )
    .run(
      kind,
      event.userId ?? null,
      event.userName ?? null,
      event.ip ?? null,
      event.userAgent ?? null,
      Date.now(),
    );
}

/** Day and time in the company timezone, e.g. "21.12 14:36". */
export function notificationStamp(ms: number) {
  const date = new Date(ms);
  const day = new Intl.DateTimeFormat("ru-RU", {
    day: "2-digit",
    month: "2-digit",
    timeZone,
  }).format(date);
  const time = new Intl.DateTimeFormat("ru-RU", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone,
  }).format(date);
  return `${day} ${time}`;
}

function lastReadAt(key: string) {
  const row = getDocsDb()
    .prepare("SELECT lastReadAt FROM notification_reads WHERE userId = ?")
    .get(key) as { lastReadAt: number } | undefined;
  return row?.lastReadAt ?? 0;
}

export function markNotificationsRead(key: string) {
  getDocsDb()
    .prepare(
      `INSERT INTO notification_reads (userId, lastReadAt) VALUES (?, ?)
       ON CONFLICT(userId) DO UPDATE SET lastReadAt = excluded.lastReadAt`,
    )
    .run(key, Date.now());
}

const accessTitles: Record<AccessEventKind, (name: string) => string> = {
  login: (name) => `Новый вход: ${name}`,
  blocked: (name) => `Заблокирован вход: ${name}`,
  "access.block": (name) => `Доступ закрыт: ${name}`,
  "access.unblock": (name) => `Доступ возвращён: ${name}`,
};

type AccessEventRow = {
  id: number;
  kind: string;
  userId: string | null;
  userName: string | null;
  ip: string | null;
  createdAt: number;
};

function accessItems(since: number) {
  const rows = getDocsDb()
    .prepare(
      `SELECT id, kind, userId, userName, ip, createdAt FROM access_events
       ORDER BY createdAt DESC, id DESC LIMIT ?`,
    )
    .all(feedLimit) as AccessEventRow[];

  const items: NotificationItem[] = [];
  for (const row of rows) {
    const title = accessTitles[row.kind as AccessEventKind];
    if (!title) continue;
    const name = row.userName ?? (row.userId ? `Пользователь ${row.userId}` : "неизвестно");
    const text = [title(name), notificationStamp(row.createdAt), row.ip ?? ""]
      .filter(Boolean)
      .join(", ");
    items.push({
      id: `access:${row.id}`,
      text,
      createdAt: row.createdAt,
      unread: row.createdAt > since,
    });
  }
  return items;
}

/** SQLite timestamps are UTC without a zone marker. */
function timestamp(value: string) {
  const normalized = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(value)
    ? `${value.replace(" ", "T")}Z`
    : value;
  const parsed = Date.parse(normalized);
  return Number.isNaN(parsed) ? 0 : parsed;
}

type DocRow = { id: number; title: string; slug: string; updated_at: string };

function docItems(since: number) {
  // Only pages edited after creation: the initial seed is not an announcement.
  const rows = getDocsDb()
    .prepare(
      `SELECT id, title, slug, updated_at FROM docs_pages
       WHERE updated_at <> created_at
       ORDER BY updated_at DESC, id DESC LIMIT ?`,
    )
    .all(feedLimit) as DocRow[];

  return rows.map((row): NotificationItem => {
    const createdAt = timestamp(row.updated_at);
    const stamp = notificationStamp(createdAt);
    return {
      id: `doc:${row.id}:${row.updated_at}`,
      text:
        row.slug === "changelog"
          ? `Changelog обновлён, ${stamp}`
          : `Обновлена страница «${row.title}», ${stamp}`,
      createdAt,
      unread: createdAt > since,
    };
  });
}

/** The feed for the current viewer: access events for admins, docs edits for everyone else. */
export function notificationFeed(viewer: NotificationViewer): NotificationFeed {
  try {
    const since = lastReadAt(viewer.key);
    const items = viewer.isAdmin ? accessItems(since) : docItems(since);
    return { items, unread: items.filter((item) => item.unread).length };
  } catch {
    return { items: [], unread: 0 };
  }
}
