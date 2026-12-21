import { render, screen } from "@testing-library/react";
import { afterAll, beforeEach, expect, it, vi } from "vitest";

const cookiesMap = vi.hoisted(() => new Map<string, string>());

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (cookiesMap.has(name) ? { value: cookiesMap.get(name) } : undefined),
  }),
}));

import NotificationsPage from "@/app/notifications/page";
import { ADMIN_SESSION_COOKIE, createAdminSessionValue } from "@/lib/admin/auth";
import { getDocsDb, resetDocsDbForTests } from "@/lib/docs/db";

vi.stubEnv("DOCS_DB_PATH", "./data/notifications-page-test.sqlite");

afterAll(() => {
  vi.unstubAllEnvs();
  resetDocsDbForTests();
});

beforeEach(() => {
  cookiesMap.clear();
  cookiesMap.set(ADMIN_SESSION_COOKIE, createAdminSessionValue());
  getDocsDb().prepare("DELETE FROM access_events").run();
  getDocsDb().prepare("DELETE FROM notification_reads").run();
  getDocsDb().prepare("DELETE FROM docs_pages").run();
});

function addEvent(createdAt: number, userName = "Иван Петров") {
  getDocsDb()
    .prepare(
      `INSERT INTO access_events (kind, userId, userName, ip, userAgent, createdAt)
       VALUES ('login', '1', ?, NULL, NULL, ?)`,
    )
    .run(userName, createdAt);
}

it("renders the new records as compact rows with time on the left", async () => {
  addEvent(Date.UTC(2026, 11, 21, 11, 36));

  render(await NotificationsPage({ searchParams: Promise.resolve({}) }));

  expect(screen.getByRole("heading", { name: "Уведомления" })).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Новые" })).toHaveAttribute(
    "href",
    "/notifications?tab=new",
  );
  expect(screen.getByRole("link", { name: "Архив" })).toHaveAttribute(
    "href",
    "/notifications?tab=archive",
  );
  expect(screen.getByRole("link", { name: "Новые" })).toHaveAttribute("aria-current", "page");
  expect(screen.getByText("Новый вход: Иван Петров")).toBeInTheDocument();
  expect(screen.getByText("21.12 14:36")).toBeInTheDocument();
});

it("moves read records to the archive", async () => {
  addEvent(Date.UTC(2026, 11, 21, 11, 36));
  getDocsDb()
    .prepare("INSERT INTO notification_reads (userId, lastReadAt) VALUES ('admin', ?)")
    .run(Date.now());

  render(await NotificationsPage({ searchParams: Promise.resolve({ tab: "archive" }) }));

  expect(screen.getByRole("link", { name: "Архив" })).toHaveAttribute("aria-current", "page");
  expect(screen.getByText("Новый вход: Иван Петров")).toBeInTheDocument();
  expect(screen.getByText("21.12 14:36")).toBeInTheDocument();
});

it("shows one empty line instead of a blank feed", async () => {
  render(await NotificationsPage({ searchParams: Promise.resolve({ tab: "new" }) }));

  expect(screen.getByText("Пока ничего нет")).toBeInTheDocument();
});
