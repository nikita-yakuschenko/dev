// @vitest-environment node
import { afterAll, expect, it, vi } from "vitest";

const cookiesMap = vi.hoisted(() => new Map<string, string>());

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (cookiesMap.has(name) ? { value: cookiesMap.get(name) } : undefined),
  }),
}));

import { POST } from "@/app/api/admin/docs/route";
import { getDocsDb, resetDocsDbForTests } from "@/lib/docs/db";
import { session, sign } from "@/lib/session";

vi.stubEnv("DOCS_DB_PATH", "./data/admin-docs-route-test.sqlite");
vi.stubEnv("SESSION_SECRET", "s".repeat(32));

afterAll(() => {
  vi.unstubAllEnvs();
  resetDocsDbForTests();
});

function createSessionRow(isAdmin: boolean) {
  const id = "c".repeat(64);
  const now = Date.now();
  getDocsDb()
    .prepare(
      `INSERT INTO sessions
       (id, userId, b24Domain, createdAt, expiresAt, lastSeenAt, is_admin, admin_checked_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(id, "1", "example.bitrix24.ru", now, now + 3_600_000, now, isAdmin ? 1 : 0, now);
  cookiesMap.set(session, id + "." + sign("session", id).slice(65));
}

function newDocRequest() {
  return new Request("https://example.org/api/admin/docs", {
    method: "POST",
    body: JSON.stringify({
      title: "Тестовая страница",
      slug: `admin-route-test-${Date.now()}`,
      section: "1c-upp",
      navTitle: "Тест",
      order: 999,
      content: "# Тест",
    }),
  });
}

it("rejects doc creation for a non-admin session", async () => {
  getDocsDb().prepare("DELETE FROM sessions").run();
  createSessionRow(false);

  const res = await POST(newDocRequest());
  expect(res.status).toBe(403);
  await expect(res.json()).resolves.toEqual({ error: "Forbidden" });
});

it("allows doc creation for an admin session", async () => {
  getDocsDb().prepare("DELETE FROM sessions").run();
  createSessionRow(true);

  const res = await POST(newDocRequest());
  expect(res.status).toBe(201);
});
