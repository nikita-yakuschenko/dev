// @vitest-environment node
import { afterAll, beforeEach, expect, it, vi } from "vitest";

import { getDocsDb, resetDocsDbForTests } from "@/lib/docs/db";
import {
  markNotificationsRead,
  notificationFeed,
  notificationStamp,
  notificationUnread,
  recordAccessEvent,
} from "@/lib/notifications";

vi.stubEnv("DOCS_DB_PATH", "./data/notifications-test.sqlite");

afterAll(() => {
  vi.unstubAllEnvs();
  resetDocsDbForTests();
});

beforeEach(() => {
  getDocsDb().prepare("DELETE FROM access_events").run();
  getDocsDb().prepare("DELETE FROM notification_reads").run();
  getDocsDb().prepare("DELETE FROM docs_pages").run();
});

const loginTime = Date.UTC(2026, 11, 21, 11, 36);
const blockTime = Date.UTC(2026, 11, 20, 8, 5);

function addEvent(
  kind: string,
  createdAt: number,
  values: { userId?: string; userName?: string; ip?: string | null } = {},
) {
  getDocsDb()
    .prepare(
      `INSERT INTO access_events (kind, userId, userName, ip, userAgent, createdAt)
       VALUES (?, ?, ?, ?, ?, ?)`,
    )
    .run(
      kind,
      values.userId ?? "1",
      values.userName ?? "Иван Петров",
      values.ip === undefined ? "1.2.3.4" : values.ip,
      null,
      createdAt,
    );
}

function setMarker(key: string, lastReadAt: number) {
  getDocsDb()
    .prepare("INSERT OR REPLACE INTO notification_reads (userId, lastReadAt) VALUES (?, ?)")
    .run(key, lastReadAt);
}

function addDoc(title: string, slug: string, updatedAt: string, createdAt: string) {
  getDocsDb()
    .prepare(
      `INSERT INTO docs_pages (title, slug, section, nav_title, sort_order, content, created_at, updated_at)
       VALUES (?, ?, '1c-upp', ?, 0, '#', ?, ?)`,
    )
    .run(title, slug, title, createdAt, updatedAt);
}

it("shows access events to admins", () => {
  addEvent("login", loginTime);
  addEvent("blocked", blockTime, { ip: null });
  addEvent("access.block", blockTime - 60_000, { userName: "Пётр Сидоров", ip: null });
  addEvent("access.unblock", blockTime - 120_000, { userName: "Пётр Сидоров", ip: null });
  addEvent("something-else", blockTime);
  addDoc("Установка", "install", "2026-12-21 11:20:00", "2026-12-01 10:00:00");

  const feed = notificationFeed({ key: "900", isAdmin: true });

  expect(feed.tab).toBe("new");
  expect(feed.unread).toBe(4);
  expect(feed.items.map((item) => item.text)).toEqual([
    "Новый вход: Иван Петров",
    "Заблокирован вход: Иван Петров",
    "Доступ закрыт: Пётр Сидоров",
    "Доступ возвращён: Пётр Сидоров",
  ]);
  expect(feed.items.map((item) => notificationStamp(item.createdAt))).toEqual([
    "21.12 14:36",
    "20.12 11:05",
    "20.12 11:04",
    "20.12 11:03",
  ]);
  expect(feed.items.some((item) => item.text.includes("Установка"))).toBe(false);
});

it("shows documentation changes to regular users without access events", () => {
  addEvent("login", loginTime);
  addDoc("Установка", "install", "2026-12-21 11:25:00", "2026-12-01 10:00:00");
  addDoc("Changelog", "changelog", "2026-12-21 11:20:00", "2026-12-01 10:00:00");
  // A seeded page that was never edited is not an announcement.
  addDoc("Обзор", "overview", "2026-12-01 10:00:00", "2026-12-01 10:00:00");

  const feed = notificationFeed({ key: "1", isAdmin: false });

  expect(feed.items.map((item) => item.text)).toEqual([
    "Обновлена страница «Установка»",
    "Changelog обновлён",
  ]);
  expect(feed.unread).toBe(2);
  expect(feed.items.some((item) => item.text.includes("Новый вход"))).toBe(false);
});

it("splits new records from the archive by the read marker", () => {
  const marker = Date.now();
  addEvent("login", marker - 1000);
  addEvent("access.block", marker + 1000, { userName: "Пётр Сидоров" });
  setMarker("900", marker);

  const fresh = notificationFeed({ key: "900", isAdmin: true });
  expect(fresh.tab).toBe("new");
  expect(fresh.items.map((item) => item.text)).toEqual(["Доступ закрыт: Пётр Сидоров"]);
  expect(fresh.total).toBe(1);
  expect(fresh.unread).toBe(1);

  const archive = notificationFeed({ key: "900", isAdmin: true, }, { tab: "archive" });
  expect(archive.tab).toBe("archive");
  expect(archive.items.map((item) => item.text)).toEqual(["Новый вход: Иван Петров"]);
  expect(archive.total).toBe(1);

  const empty = notificationFeed({ key: "900", isAdmin: false }, { tab: "archive" });
  expect(empty.items).toEqual([]);
  expect(notificationUnread({ key: "900", isAdmin: true })).toBe(1);
});

it("clears the counter after the feed is read", () => {
  addEvent("login", loginTime);

  expect(notificationUnread({ key: "1", isAdmin: true })).toBe(1);
  expect(notificationUnread({ key: "2", isAdmin: true })).toBe(1);

  markNotificationsRead("1");

  expect(notificationUnread({ key: "1", isAdmin: true })).toBe(0);
  expect(notificationFeed({ key: "1", isAdmin: true }).items).toEqual([]);
  // The record moves to the archive as soon as it is no longer new.
  expect(notificationFeed({ key: "1", isAdmin: true }, { tab: "archive" }).items).toHaveLength(1);
  // Another viewer keeps their own marker.
  expect(notificationUnread({ key: "2", isAdmin: true })).toBe(1);
});

it("keeps the password admin marker separate from Bitrix24 users", () => {
  addEvent("login", loginTime);

  markNotificationsRead("admin");

  expect(notificationUnread({ key: "admin", isAdmin: true })).toBe(0);
  expect(notificationUnread({ key: "1", isAdmin: true })).toBe(1);
});

it("returns an empty feed when nothing is recorded", () => {
  expect(notificationFeed({ key: "1", isAdmin: true })).toEqual({
    items: [],
    total: 0,
    page: 1,
    pages: 1,
    tab: "new",
    unread: 0,
  });
  expect(notificationFeed({ key: "1", isAdmin: false }, { tab: "archive" })).toMatchObject({
    items: [],
    total: 0,
    tab: "archive",
  });
});

it("pages twenty records per tab and clamps the page number", () => {
  for (let index = 0; index < 45; index++) {
    addEvent("login", loginTime + index, { userId: String(index) });
  }

  const first = notificationFeed({ key: "900", isAdmin: true }, { page: 1 });
  expect(first.pages).toBe(3);
  expect(first.total).toBe(45);
  expect(first.items).toHaveLength(20);

  const third = notificationFeed({ key: "900", isAdmin: true }, { page: 3 });
  expect(third.page).toBe(3);
  expect(third.items).toHaveLength(5);

  expect(notificationFeed({ key: "900", isAdmin: true }, { page: 99 }).page).toBe(3);
  expect(notificationFeed({ key: "900", isAdmin: true }, { page: 0 }).page).toBe(1);
  expect(notificationFeed({ key: "900", isAdmin: true }, { page: Number.NaN }).page).toBe(1);
});

it("formats timestamps in the company timezone", () => {
  expect(notificationStamp(loginTime)).toBe("21.12 14:36");
});

it("records an event without secrets", () => {
  recordAccessEvent("login", {
    userId: "1",
    userName: "Иван Петров",
    ip: "1.2.3.4",
    userAgent: "vitest",
  });

  const row = getDocsDb()
    .prepare("SELECT * FROM access_events ORDER BY id DESC LIMIT 1")
    .get() as Record<string, unknown>;
  expect(row).toMatchObject({
    kind: "login",
    userId: "1",
    userName: "Иван Петров",
    ip: "1.2.3.4",
    userAgent: "vitest",
  });
  expect(JSON.stringify(row)).not.toContain("token");
});
