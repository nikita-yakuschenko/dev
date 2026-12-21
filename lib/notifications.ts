import { getDocsDb } from "@/lib/docs/db";

// shortcut: a viewer gets the latest 500 records; switch to SQL pagination when the feed outgrows it.
const feedLimit = 500;
const pageSize = 20;
const timeZone = "Europe/Moscow";

/** Password logins share one read marker; Bitrix24 users are keyed by user id. */
export const adminReadKey = "admin";

export type NotificationViewer = { key: string; isAdmin: boolean };

export type NotificationItem = { id: string; text: string; createdAt: number };

export type NotificationTab = "new" | "archive";

export type NotificationPage = {
  items: NotificationItem[];
  /** Records in the current tab. */
  total: number;
  page: number;
  pages: number;
  tab: NotificationTab;
  /** Records newer than the read marker, counted before the page updates it. */
  unread: number;
};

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
  createdAt: number;
};

function accessItems() {
  const rows = getDocsDb()
    .prepare(
      `SELECT id, kind, userId, userName, createdAt FROM access_events
       ORDER BY createdAt DESC, id DESC LIMIT ?`,
    )
    .all(feedLimit) as AccessEventRow[];

  const items: NotificationItem[] = [];
  for (const row of rows) {
    const title = accessTitles[row.kind as AccessEventKind];
    if (!title) continue;
    const name = row.userName ?? (row.userId ? `Пользователь ${row.userId}` : "неизвестно");
    items.push({ id: `access:${row.id}`, text: title(name), createdAt: row.createdAt });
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

function docItems() {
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
    return {
      id: `doc:${row.id}:${row.updated_at}`,
      text:
        row.slug === "changelog"
          ? "Changelog обновлён"
          : `Обновлена страница «${row.title}»`,
      createdAt,
    };
  });
}

/** The whole feed for the viewer: access events for admins, docs edits for everyone else. */
function allItems(viewer: NotificationViewer) {
  try {
    return viewer.isAdmin ? accessItems() : docItems();
  } catch {
    return [];
  }
}

/** How many records the viewer has not seen yet; drives the sidebar counter. */
export function notificationUnread(viewer: NotificationViewer) {
  try {
    const since = lastReadAt(viewer.key);
    return allItems(viewer).filter((item) => item.createdAt > since).length;
  } catch {
    return 0;
  }
}

/**
 * One tab of the viewer's feed. "Новые" are newer than the read marker and
 * "Архив" is everything else, so the caller must read this before it marks the
 * feed as read.
 */
export function notificationFeed(
  viewer: NotificationViewer,
  options: { tab?: NotificationTab; page?: number } = {},
): NotificationPage {
  const tab: NotificationTab = options.tab === "archive" ? "archive" : "new";
  try {
    const since = lastReadAt(viewer.key);
    const all = allItems(viewer);
    const fresh = all.filter((item) => item.createdAt > since);
    const bucket = tab === "archive" ? all.filter((item) => item.createdAt <= since) : fresh;
    const pages = Math.max(1, Math.ceil(bucket.length / pageSize));
    const requested = Math.floor(options.page ?? 1);
    const page = Math.min(Math.max(Number.isFinite(requested) ? requested : 1, 1), pages);
    return {
      items: bucket.slice((page - 1) * pageSize, page * pageSize),
      total: bucket.length,
      page,
      pages,
      tab,
      unread: fresh.length,
    };
  } catch {
    return { items: [], total: 0, page: 1, pages: 1, tab, unread: 0 };
  }
}
