// @vitest-environment node
import { afterAll, beforeEach, expect, it, vi } from "vitest";

const cookiesMap = vi.hoisted(() => new Map<string, string>());

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (cookiesMap.has(name) ? { value: cookiesMap.get(name) } : undefined),
  }),
}));

import { POST } from "@/app/api/admin/users/route";
import { getDocsDb, resetDocsDbForTests } from "@/lib/docs/db";
import { session, sign } from "@/lib/session";

vi.stubEnv("DOCS_DB_PATH", "./data/admin-users-route-test.sqlite");
vi.stubEnv("SESSION_SECRET", "s".repeat(32));

afterAll(() => {
  vi.unstubAllEnvs();
  resetDocsDbForTests();
});

beforeEach(() => {
  vi.restoreAllMocks();
  getDocsDb().prepare("DELETE FROM sessions").run();
  getDocsDb().prepare("DELETE FROM access_blocks").run();
  cookiesMap.clear();
  vi.spyOn(console, "info").mockImplementation(() => {});
});

/** Signs in the admin (userId 900) or the blocked target (userId 1). */
function createSession(id: string, userId: string, isAdmin = false) {
  const now = Date.now();
  getDocsDb()
    .prepare(
      `INSERT INTO sessions
       (id, userId, b24Domain, createdAt, expiresAt, lastSeenAt, is_admin, admin_checked_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(id, userId, "example.bitrix24.ru", now, now + 3_600_000, now, isAdmin ? 1 : 0, now);
  return id + "." + sign("session", id).slice(65);
}

function formRequest(fields: Record<string, string>) {
  return new Request("https://example.org/api/admin/users", {
    method: "POST",
    body: new URLSearchParams(fields),
    headers: { accept: "application/json" },
  });
}

it("refuses guests and non-admins", async () => {
  expect((await POST(formRequest({ action: "block", userId: "1" }))).status).toBe(403);

  cookiesMap.set(session, createSession("b".repeat(64), "1"));
  expect((await POST(formRequest({ action: "block", userId: "2" }))).status).toBe(403);
  expect(getDocsDb().prepare("SELECT COUNT(*) as count FROM access_blocks").get()).toEqual({
    count: 0,
  });
});

it("blocks a user, revokes the sessions and answers with the new state", async () => {
  cookiesMap.set(session, createSession("a".repeat(64), "900", true));
  createSession("c".repeat(64), "1");

  const res = await POST(formRequest({ action: "block", userId: "1", name: "Иван Петров" }));

  expect(res.status).toBe(200);
  expect(await res.json()).toEqual({ ok: true, userId: "1", blocked: true });
  expect(
    getDocsDb().prepare("SELECT userId, blockedBy FROM access_blocks").all(),
  ).toEqual([{ userId: "1", blockedBy: "900" }]);
  const revoked = getDocsDb()
    .prepare("SELECT COUNT(*) as count FROM sessions WHERE userId = '1' AND revokedAt IS NOT NULL")
    .get() as { count: number };
  expect(revoked.count).toBe(1);
});

it("refuses to let an admin close their own access", async () => {
  cookiesMap.set(session, createSession("a".repeat(64), "900", true));

  const res = await POST(formRequest({ action: "block", userId: "900" }));

  expect(res.status).toBe(409);
  expect(await res.json()).toMatchObject({ ok: false, error: "self" });
  expect(
    getDocsDb().prepare("SELECT COUNT(*) as count FROM access_blocks").get(),
  ).toEqual({ count: 0 });
  const own = getDocsDb()
    .prepare("SELECT revokedAt FROM sessions WHERE userId = '900'")
    .get() as { revokedAt: number | null };
  expect(own.revokedAt).toBeNull();
});

it("returns access and refuses an unknown user id or action", async () => {
  cookiesMap.set(session, createSession("a".repeat(64), "900", true));
  getDocsDb()
    .prepare("INSERT INTO access_blocks (userId, blockedAt, blockedBy) VALUES (?, ?, ?)")
    .run("1", Date.now(), "900");

  const res = await POST(formRequest({ action: "unblock", userId: "1" }));
  expect(res.status).toBe(200);
  expect(await res.json()).toEqual({ ok: true, userId: "1", blocked: false });
  expect(
    getDocsDb().prepare("SELECT COUNT(*) as count FROM access_blocks").get(),
  ).toEqual({ count: 0 });

  const invalid = await POST(formRequest({ action: "block", userId: "" }));
  expect(invalid.status).toBe(400);
  expect(await invalid.json()).toMatchObject({ ok: false, error: "user" });

  const action = await POST(formRequest({ action: "drop", userId: "1" }));
  expect(action.status).toBe(400);
  expect(await action.json()).toMatchObject({ ok: false, error: "action" });
});
