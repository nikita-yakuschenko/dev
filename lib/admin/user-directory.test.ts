// @vitest-environment node
import { afterAll, beforeEach, expect, it, vi } from "vitest";

import {
  blockUser,
  isUserBlocked,
  listPortalUsers,
  unblockUser,
} from "@/lib/admin/user-directory";
import { getDocsDb, resetDocsDbForTests } from "@/lib/docs/db";
import { userGetSelect } from "@/lib/bitrix-user";

vi.stubEnv("DOCS_DB_PATH", "./data/user-directory-test.sqlite");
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
  getDocsDb().prepare("DELETE FROM access_blocks").run();
  getDocsDb().prepare("DELETE FROM access_events").run();
});

type SessionInput = {
  id: string;
  userId: string;
  isAdmin?: boolean;
  accessToken?: string | null;
  name?: string | null;
  photo?: string | null;
  lastSeenAt?: number;
};

function createSession(input: SessionInput) {
  const now = Date.now();
  getDocsDb()
    .prepare(
      `INSERT INTO sessions
       (id, userId, b24Domain, createdAt, expiresAt, lastSeenAt, is_admin, admin_checked_at,
        access_token, user_name, user_photo)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      input.id,
      input.userId,
      "example.bitrix24.ru",
      now,
      now + 3_600_000,
      input.lastSeenAt ?? now,
      input.isAdmin ? 1 : 0,
      now,
      input.accessToken ?? null,
      input.name ?? null,
      input.photo ?? null,
    );
}

function adminSession(overrides: Partial<SessionInput> = {}) {
  createSession({
    id: "a".repeat(64),
    userId: "900",
    isAdmin: true,
    accessToken: "admin-token",
    name: "Админ Портал",
    ...overrides,
  });
}

function directoryResponse(users: Record<string, unknown>[], start = "0") {
  const fields = String(start);
  return Response.json({ result: fields === "0" ? users : [], total: users.length });
}

it("lists every active directory user once and merges local visits", async () => {
  const lastSeen = Date.now() - 60_000;
  adminSession();
  createSession({
    id: "b".repeat(64),
    userId: "1",
    lastSeenAt: lastSeen,
    name: "Старое Имя",
    photo: "https://example.org/old.jpg",
  });

  const pageOne = Array.from({ length: 49 }, (_, index) => ({
    ID: String(100 + index),
    NAME: "Сотрудник",
    LAST_NAME: `Номер ${index}`,
    USER_TYPE: "employee",
    PERSONAL_PHOTO: index === 0 ? "/upload/photo.jpg" : "",
  }));
  pageOne.unshift({
    ID: "1",
    NAME: "Иван",
    SECOND_NAME: "Иванович",
    LAST_NAME: "Иванов",
    LOGIN: "ivan",
    USER_TYPE: "employee",
    PERSONAL_PHOTO: { url: "https://cdn.example.org/ivan.jpg" },
  });
  // A page of exactly the page size asks for the next page; the second page stops there.
  pageOne.push({ ID: "", NAME: "Без идентификатора" });
  pageOne.push({ ID: "777", NAME: "Внешний", LAST_NAME: "Партнёр", USER_TYPE: "extranet" });

  const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
    const body = new URLSearchParams(String(init?.body));
    return directoryResponse(pageOne, body.get("start") ?? "0");
  });
  vi.stubGlobal("fetch", fetchMock);

  const directory = await listPortalUsers();

  expect(directory.fromBitrix24).toBe(true);
  expect(fetchMock).toHaveBeenCalledTimes(2);
  const url = String(fetchMock.mock.calls[0][0]);
  expect(url).toBe("https://example.bitrix24.ru/rest/user.get.json");
  const body = new URLSearchParams(String(fetchMock.mock.calls[0][1]?.body));
  expect(body.get("auth")).toBe("admin-token");
  expect(body.get("FILTER[ACTIVE]")).toBe("true");
  expect(userGetSelect).toEqual(expect.arrayContaining([body.get("select[1]")]));
  expect(body.get("select[0]")).toBe("NAME");

  const users = directory.users;
  const self = users.filter((user) => user.userId === "1");
  expect(self).toHaveLength(1);
  // Имя и фамилия only: SECOND_NAME is not part of the label.
  expect(self[0].name).toBe("Иван Иванов");
  expect(self[0].lastSeenAt).toBe(lastSeen);
  expect(self[0].isAdmin).toBe(false);
  expect(self[0].photo).toBe("https://cdn.example.org/ivan.jpg");

  expect(users.find((user) => user.userId === "100")?.photo).toBe(
    "https://example.bitrix24.ru/upload/photo.jpg",
  );
  expect(users.find((user) => user.userId === "101")?.photo).toBeNull();
  expect(users.find((user) => user.userId === "100")?.lastSeenAt).toBeNull();
  expect(users.some((user) => user.userId === "777")).toBe(false);
  expect(users.some((user) => user.name === "Без идентификатора")).toBe(false);
});

it("marks the local admin and keeps visitors that left the directory", async () => {
  adminSession();
  createSession({ id: "b".repeat(64), userId: "1", isAdmin: true, name: "Иван Петров" });
  createSession({ id: "c".repeat(64), userId: "2", name: "Пётр Сидоров" });

  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ result: [{ ID: "1", NAME: "Иван", LAST_NAME: "Петров", USER_TYPE: "employee" }] })));

  const { users } = await listPortalUsers();

  expect(users).toHaveLength(3);
  expect(users.find((user) => user.userId === "1")?.isAdmin).toBe(true);
  expect(users.find((user) => user.userId === "2")?.name).toBe("Пётр Сидоров");
  expect(users.map((user) => user.name)).toEqual(["Админ Портал", "Иван Петров", "Пётр Сидоров"]);
});

it("falls back to the local sessions when no admin token is available", async () => {
  createSession({ id: "b".repeat(64), userId: "1", name: "Иван Петров", lastSeenAt: 5000 });
  createSession({ id: "c".repeat(64), userId: "1", name: "Иван Петров", lastSeenAt: 9000 });
  createSession({ id: "d".repeat(64), userId: "2", name: null, lastSeenAt: 3000 });
  const fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);

  const directory = await listPortalUsers();

  expect(fetchMock).not.toHaveBeenCalled();
  expect(directory.fromBitrix24).toBe(false);
  expect(directory.users).toEqual([
    { userId: "1", name: "Иван Петров", photo: null, isAdmin: false, lastSeenAt: 9000, blocked: false },
    { userId: "2", name: "Пользователь 2", photo: null, isAdmin: false, lastSeenAt: 3000, blocked: false },
  ]);
});

it("keeps the newest local profile and the maximum last visit", async () => {
  createSession({ id: "b".repeat(64), userId: "1", name: "Свежее Имя", lastSeenAt: 9000 });
  createSession({ id: "c".repeat(64), userId: "1", name: "Старое Имя", lastSeenAt: 1000 });

  const { users } = await listPortalUsers();

  expect(users).toHaveLength(1);
  expect(users[0].name).toBe("Свежее Имя");
  expect(users[0].lastSeenAt).toBe(9000);
});

it.each([
  ["network", () => Promise.reject(new Error("network down"))],
  ["scope", async () => Response.json({ error: "insufficient_scope" })],
  ["http", async () => new Response("bad gateway", { status: 502 })],
  ["payload", async () => new Response("not json", { status: 200 })],
])("survives a %s directory failure", async (_name, response) => {
  adminSession();
  createSession({ id: "b".repeat(64), userId: "1", name: "Иван Петров" });
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.stubGlobal("fetch", vi.fn(response));

  const directory = await listPortalUsers();

  expect(directory.fromBitrix24).toBe(false);
  expect(directory.users).toHaveLength(2);
  expect(directory.users.map((user) => user.name)).toContain("Иван Петров");
  expect(warn).toHaveBeenCalledWith("b24.user.directory", { reason: expect.any(String) });
});

it("blocks a user, revokes sessions and unblocks again", async () => {
  adminSession();
  createSession({ id: "b".repeat(64), userId: "1", name: "Иван Петров" });
  const info = vi.spyOn(console, "info").mockImplementation(() => {});

  blockUser("1", "Иван Петров", "900");

  expect(isUserBlocked("1")).toBe(true);
  expect(isUserBlocked("2")).toBe(false);
  const revoked = getDocsDb()
    .prepare("SELECT COUNT(*) as count FROM sessions WHERE userId = '1' AND revokedAt IS NOT NULL")
    .get() as { count: number };
  expect(revoked.count).toBe(1);
  expect(info).toHaveBeenCalledWith("access.block", { userId: "1", blockedBy: "900" });
  expect(
    getDocsDb()
      .prepare("SELECT kind, userId, userName FROM access_events ORDER BY id DESC LIMIT 1")
      .get(),
  ).toEqual({ kind: "access.block", userId: "1", userName: "Иван Петров" });

  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ result: [{ ID: "1", NAME: "Иван", LAST_NAME: "Петров", USER_TYPE: "employee" }] })));
  const blocked = await listPortalUsers();
  expect(blocked.users.find((user) => user.userId === "1")?.blocked).toBe(true);

  unblockUser("1");

  expect(isUserBlocked("1")).toBe(false);
  expect(info).toHaveBeenCalledWith("access.unblock", { userId: "1" });
  expect(
    getDocsDb()
      .prepare("SELECT kind, userId, userName FROM access_events ORDER BY id DESC LIMIT 1")
      .get(),
  ).toEqual({ kind: "access.unblock", userId: "1", userName: "Иван Петров" });
  const restored = await listPortalUsers();
  expect(restored.users.find((user) => user.userId === "1")?.blocked).toBe(false);
});

it("re-blocking keeps a single block row", () => {
  vi.spyOn(console, "info").mockImplementation(() => {});
  blockUser("1", "Иван Петров", "900");
  blockUser("1", "Иван Иванов", "admin");

  const rows = getDocsDb()
    .prepare("SELECT userId, blocked_name FROM access_blocks")
    .all() as { userId: string; blocked_name: string }[];
  expect(rows).toEqual([{ userId: "1", blocked_name: "Иван Иванов" }]);
});
