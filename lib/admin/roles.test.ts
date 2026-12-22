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

function createSession(overrides: { accessToken?: string | null; refreshToken?: string | null } = {}) {
  const id = "a".repeat(64);
  const now = Date.now();
  getDocsDb()
    .prepare(
      `INSERT INTO sessions
       (id, userId, b24Domain, createdAt, expiresAt, lastSeenAt, access_token, refresh_token)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      id,
      "1",
      "example.bitrix24.ru",
      now,
      now + 3_600_000,
      now,
      overrides.accessToken === undefined ? "token" : overrides.accessToken,
      overrides.refreshToken ?? "refresh",
    );
  return id + "." + sign("session", id).slice(65);
}

it("caches the Bitrix24 admin flag for five minutes and stores the profile", async () => {
  const value = createSession();
  rememberSessionRole(value, true, { accessToken: "token", refreshToken: "refresh" }, {
    name: "Иван Петров",
    photo: "https://example.org/p.jpg",
  });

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
  rememberSessionRole(value, true, { accessToken: "token" });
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

it("refreshes the expired Bitrix24 token and keeps the admin role", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.stubEnv("B24_CLIENT_ID", "client");
  vi.stubEnv("B24_CLIENT_SECRET", "secret");
  const value = createSession();
  rememberSessionRole(value, true, { accessToken: "old-token", refreshToken: "refresh" });
  vi.setSystemTime(Date.now() + 5 * 60 * 1000 + 1);

  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    if (url.startsWith("https://oauth.bitrix.info/oauth/token/"))
      return Response.json({
        access_token: "new-token",
        refresh_token: "new-refresh",
        client_endpoint: "https://example.bitrix24.ru/rest/",
      });
    // The stale token is refused the way Bitrix24 answers an expired one.
    if (new URLSearchParams(String(init?.body)).get("auth") === "old-token")
      return Response.json({ error: "expired_token" }, { status: 401 });
    return Response.json({ result: true });
  });
  vi.stubGlobal("fetch", fetchMock);

  await expect(sessionRole(value)).resolves.toBe("admin");
  const refreshUrl = new URL(String(fetchMock.mock.calls[1][0]));
  expect(refreshUrl.searchParams.get("grant_type")).toBe("refresh_token");
  expect(refreshUrl.searchParams.get("refresh_token")).toBe("refresh");
  const row = getDocsDb().prepare("SELECT access_token, refresh_token FROM sessions").get() as {
    access_token: string;
    refresh_token: string;
  };
  expect(row).toEqual({ access_token: "new-token", refresh_token: "new-refresh" });
  vi.useRealTimers();
});

it("keeps the role when the refreshed pair was rotated by a parallel tab", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  const value = createSession();
  rememberSessionRole(value, true, { accessToken: "old-token", refreshToken: "refresh" });
  vi.setSystemTime(Date.now() + 5 * 60 * 1000 + 1);

  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    if (url.startsWith("https://oauth.bitrix.info/oauth/token/")) {
      // The other tab already exchanged this refresh token, so ours is refused.
      getDocsDb().prepare("UPDATE sessions SET access_token = 'tab-token'").run();
      return Response.json({ error: "invalid_grant" }, { status: 400 });
    }
    if (new URLSearchParams(String(init?.body)).get("auth") === "tab-token")
      return Response.json({ result: true });
    return Response.json({ error: "expired_token" }, { status: 401 });
  });
  vi.stubGlobal("fetch", fetchMock);

  await expect(sessionRole(value)).resolves.toBe("admin");
  vi.useRealTimers();
});

it("keeps the stored role when the token cannot be refreshed", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.stubEnv("B24_CLIENT_ID", "client");
  vi.stubEnv("B24_CLIENT_SECRET", "secret");
  const value = createSession();
  rememberSessionRole(value, true, { accessToken: "old-token", refreshToken: "refresh-abc123" });
  vi.setSystemTime(Date.now() + 5 * 60 * 1000 + 1);

  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) =>
      url.startsWith("https://oauth.bitrix.info/oauth/token/")
        ? Response.json({ error: "invalid_grant" }, { status: 400 })
        : Response.json({ error: "expired_token" }, { status: 401 }),
    ),
  );
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

  await expect(sessionRole(value)).resolves.toBe("admin");
  expect(JSON.stringify(warn.mock.calls)).not.toContain("old-token");
  expect(JSON.stringify(warn.mock.calls)).not.toContain("refresh-abc123");
  vi.useRealTimers();
});

it("keeps the role on a network failure instead of demoting the owner", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  const value = createSession();
  rememberSessionRole(value, true, { accessToken: "token" });
  vi.setSystemTime(Date.now() + 5 * 60 * 1000 + 1);

  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("connect ECONNREFUSED")));
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

  await expect(sessionRole(value)).resolves.toBe("admin");
  expect(warn).toHaveBeenCalledWith("b24.admin.check", { reason: "Error" });
  vi.useRealTimers();
});

it("demotes an admin only when Bitrix24 answers that the right is gone", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  const value = createSession();
  rememberSessionRole(value, true, { accessToken: "token" });
  vi.setSystemTime(Date.now() + 5 * 60 * 1000 + 1);

  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ result: false })));

  await expect(sessionRole(value)).resolves.toBe("user");
  vi.useRealTimers();
});

it("keeps the role on a scope error", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  const value = createSession();
  rememberSessionRole(value, true, { accessToken: "token" });
  vi.setSystemTime(Date.now() + 5 * 60 * 1000 + 1);

  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue(Response.json({ error: "insufficient_scope" })),
  );
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

  await expect(sessionRole(value)).resolves.toBe("admin");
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
