// @vitest-environment node
import { afterAll, beforeEach, expect, it, vi } from "vitest";

import { getDocsDb, resetDocsDbForTests } from "@/lib/docs/db";
import { rememberSessionRole, sessionRole, sessionView } from "@/lib/admin/roles";
import { sign } from "@/lib/session";

vi.stubEnv("DOCS_DB_PATH", "./data/roles-test.sqlite");
vi.stubEnv("SESSION_SECRET", "s".repeat(32));

afterAll(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  resetDocsDbForTests();
});

beforeEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  getDocsDb().prepare("DELETE FROM sessions").run();
});

function createSession(overrides: { accessToken?: string | null } = {}) {
  const id = "a".repeat(64);
  const now = Date.now();
  getDocsDb()
    .prepare(
      `INSERT INTO sessions
       (id, userId, b24Domain, createdAt, expiresAt, lastSeenAt, access_token)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(id, "1", "example.bitrix24.ru", now, now + 3_600_000, now, overrides.accessToken ?? "token");
  return id + "." + sign("session", id).slice(65);
}

it("caches the Bitrix24 admin flag for five minutes and stores the profile", async () => {
  const value = createSession();
  rememberSessionRole(value, true, "token", { name: "Иван Петров", photo: "https://example.org/p.jpg" });

  const fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);

  await expect(sessionRole(value)).resolves.toBe("admin");
  await expect(sessionView(value)).resolves.toEqual({
    role: "admin",
    name: "Иван Петров",
    photo: "https://example.org/p.jpg",
  });
  expect(fetchMock).not.toHaveBeenCalled();
});

it("re-checks user.admin when the cached flag is older than five minutes", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  const value = createSession();
  rememberSessionRole(value, true, "token");
  vi.setSystemTime(Date.now() + 5 * 60 * 1000 + 1);

  const fetchMock = vi.fn().mockResolvedValue(Response.json({ result: false }));
  vi.stubGlobal("fetch", fetchMock);

  await expect(sessionRole(value)).resolves.toBe("user");
  expect(fetchMock).toHaveBeenCalledTimes(1);
  expect(String(fetchMock.mock.calls[0][0])).toBe("https://example.bitrix24.ru/rest/user.admin");
  expect(fetchMock.mock.calls[0][1]).toMatchObject({ method: "POST", body: expect.any(URLSearchParams) });

  // The fresh value is cached, so the next check does not hit REST again.
  await expect(sessionRole(value)).resolves.toBe("user");
  expect(fetchMock).toHaveBeenCalledTimes(1);
  vi.useRealTimers();
});

it("degrades to non-admin and logs b24.admin.check on a scope error", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  const value = createSession();
  rememberSessionRole(value, true, "token");
  vi.setSystemTime(Date.now() + 5 * 60 * 1000 + 1);

  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue(Response.json({ error: "insufficient_scope" })),
  );
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

  await expect(sessionRole(value)).resolves.toBe("user");
  expect(warn).toHaveBeenCalledWith("b24.admin.check", { reason: "insufficient_scope" });
  vi.useRealTimers();
});

it("returns none for missing or revoked sessions", async () => {
  await expect(sessionRole(undefined)).resolves.toBe("none");
  const value = createSession();
  getDocsDb()
    .prepare("UPDATE sessions SET revokedAt = ?")
    .run(Date.now());
  await expect(sessionRole(value)).resolves.toBe("none");
  await expect(sessionView(value)).resolves.toEqual({ role: "none", name: null, photo: null });
});
