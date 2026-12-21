// @vitest-environment node
import { afterAll, beforeEach, expect, it, vi } from "vitest";

import { getDocsDb, resetDocsDbForTests } from "@/lib/docs/db";
import {
  markNotificationsRead,
  notificationFeed,
  notificationStamp,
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

  expect(feed.unread).toBe(4);
  expect(feed.items.map((item) => item.text)).toEqual([
    "Новый вход: Иван Петров, 21.12 14:36, 1.2.3.4",
    "Заблокирован вход: Иван Петров, 20.12 11:05",
    "Доступ закрыт: Пётр Сидоров, 20.12 11:04",
    "Доступ возвращён: Пётр Сидоров, 20.12 11:03",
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
    "Обновлена страница «Установка», 21.12 14:25",
    "Changelog обновлён, 21.12 14:20",
  ]);
  expect(feed.items.every((item) => item.unread)).toBe(true);
  expect(feed.items.some((item) => item.text.includes("Новый вход"))).toBe(false);
});

it("clears the counter after the feed is read", () => {
  addEvent("login", loginTime);

  expect(notificationFeed({ key: "1", isAdmin: true }).unread).toBe(1);
  expect(notificationFeed({ key: "2", isAdmin: true }).unread).toBe(1);

  markNotificationsRead("1");

  const read = notificationFeed({ key: "1", isAdmin: true });
  expect(read.unread).toBe(0);
  expect(read.items[0].unread).toBe(false);
  // Another viewer keeps their own marker.
  expect(notificationFeed({ key: "2", isAdmin: true }).unread).toBe(1);

  markNotificationsRead("1");
  expect(notificationFeed({ key: "1", isAdmin: true }).unread).toBe(0);
});

it("keeps the password admin marker separate from Bitrix24 users", () => {
  addEvent("login", loginTime);

  markNotificationsRead("admin");

  expect(notificationFeed({ key: "admin", isAdmin: true }).unread).toBe(0);
  expect(notificationFeed({ key: "1", isAdmin: true }).unread).toBe(1);
});

it("returns an empty feed when nothing is recorded", () => {
  expect(notificationFeed({ key: "1", isAdmin: true })).toEqual({ items: [], unread: 0 });
  expect(notificationFeed({ key: "1", isAdmin: false })).toEqual({ items: [], unread: 0 });
});

it("limits the feed to the latest thirty items", () => {
  for (let index = 0; index < 35; index++) addEvent("login", loginTime + index, { userId: String(index) });

  const feed = notificationFeed({ key: "900", isAdmin: true });

  expect(feed.items).toHaveLength(30);
  expect(feed.unread).toBe(30);
  expect(feed.items[0].unread).toBe(true);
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
