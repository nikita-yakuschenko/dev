// @vitest-environment node
import { afterAll, beforeEach, expect, it, vi } from "vitest";

import {
  blockUser,
  isUserBlocked,
  listPortalUsers,
  pagePortalUsers,
  unblockUser,
  userKey,
  type PortalUser,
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
  return Response.json({ result: start === "0" ? users : [], total: users.length });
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

  const pageOne: Record<string, unknown>[] = Array.from({ length: 49 }, (_, index) => ({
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
  expect(self[0].blocked).toBe(false);
  expect(self[0].photo).toBe("https://cdn.example.org/ivan.jpg");

  expect(users.find((user) => user.userId === "100")?.photo).toBe(
    "https://example.bitrix24.ru/upload/photo.jpg",
  );
  expect(users.find((user) => user.userId === "101")?.photo).toBeNull();
  expect(users.find((user) => user.userId === "100")?.lastSeenAt).toBeNull();
  expect(users.some((user) => user.userId === "777")).toBe(false);
  expect(users.some((user) => user.name === "Без идентификатора")).toBe(false);
});

it("shows an access state only from access_blocks", async () => {
  adminSession();
  createSession({ id: "b".repeat(64), userId: "1", name: "Иван Петров" });
  vi.stubGlobal(
    "fetch",
    vi.fn(async () =>
      Response.json({
        result: [
          { ID: "1", NAME: "Иван", LAST_NAME: "Петров", USER_TYPE: "employee" },
          { ID: "2", NAME: "Пётр", LAST_NAME: "Сидоров", USER_TYPE: "employee" },
        ],
      }),
    ),
  );

  // No block rows at all: everyone is open, including those who never signed in.
  const open = await listPortalUsers();
  expect(open.users.filter((user) => user.userId !== "900").map((user) => [user.name, user.blocked])).toEqual([
    ["Иван Петров", false],
    ["Пётр Сидоров", false],
  ]);

  blockUser("2", "Пётр Сидоров", "900");
  const closed = await listPortalUsers();
  expect(closed.users.find((user) => user.userId === "1")?.blocked).toBe(false);
  expect(closed.users.find((user) => user.userId === "2")?.blocked).toBe(true);
});

it("puts open access above closed access", async () => {
  adminSession();
  vi.spyOn(console, "info").mockImplementation(() => {});
  vi.stubGlobal(
    "fetch",
    vi.fn(async () =>
      Response.json({
        result: [
          { ID: "1", NAME: "Анна", LAST_NAME: "Закрытая", USER_TYPE: "employee" },
          { ID: "2", NAME: "Яков", LAST_NAME: "Открытый", USER_TYPE: "employee" },
          { ID: "3", NAME: "Борис", LAST_NAME: "Тоже", USER_TYPE: "employee" },
        ],
      }),
    ),
  );
  blockUser("1", "Анна Закрытая", "900");

  const { users } = await listPortalUsers();

  // Open access first, then the closed ones; alphabetical inside each group.
  expect(users.map((user) => [user.name, user.blocked])).toEqual([
    ["Борис Тоже", false],
    ["Яков Открытый", false],
    ["Анна Закрытая", true],
  ]);
});

it("compares access keys as text on both sides", () => {
  const info = vi.spyOn(console, "info").mockImplementation(() => {});
  getDocsDb()
    .prepare("INSERT INTO access_blocks (userId, blockedAt, blockedBy) VALUES (?, ?, ?)")
    .run(" 7 ", Date.now(), "900");

  expect(userKey(7)).toBe("7");
  expect(userKey(undefined)).toBe("");
  expect(isUserBlocked("7")).toBe(true);
  expect(isUserBlocked(" 7 " as string)).toBe(true);
  expect(isUserBlocked(7 as unknown as string)).toBe(true);
  expect(isUserBlocked("8")).toBe(false);

  blockUser(" 9 " as string, "Иван Петров", "900");
  expect(
    getDocsDb().prepare("SELECT userId FROM access_blocks WHERE userId = '9'").get(),
  ).toEqual({ userId: "9" });
  unblockUser(9 as unknown as string);
  expect(isUserBlocked("9")).toBe(false);
  expect(info).toHaveBeenCalledWith("access.unblock", { userId: "9" });
});

it("never lists a directory row without a name", async () => {
  adminSession();
  vi.stubGlobal(
    "fetch",
    vi.fn(async () =>
      Response.json({
        result: [
          { ID: "5", USER_TYPE: "employee", PERSONAL_PHOTO: "" },
          { ID: "6", NAME: "  ", LAST_NAME: "", LOGIN: "", USER_TYPE: "employee" },
          { ID: "1", NAME: "Иван", LAST_NAME: "Петров", USER_TYPE: "employee" },
        ],
      }),
    ),
  );

  const { users } = await listPortalUsers();

  expect(users.filter((user) => user.userId !== "900").map((user) => user.name)).toEqual(["Иван Петров"]);
});

it("marks only the viewer as an admin", async () => {
  adminSession();
  createSession({ id: "b".repeat(64), userId: "1", isAdmin: true, name: "Иван Петров" });

  vi.stubGlobal(
    "fetch",
    vi.fn(async () =>
      Response.json({
        result: [
          { ID: "1", NAME: "Иван", LAST_NAME: "Петров", USER_TYPE: "employee" },
          { ID: "2", NAME: "Пётр", LAST_NAME: "Сидоров", USER_TYPE: "employee" },
        ],
      }),
    ),
  );

  const { users } = await listPortalUsers({ userId: "2", isAdmin: true });

  // Only employees from the directory: the admin password session (900) is not staff.
  expect(users.map((user) => user.name)).toEqual(["Иван Петров", "Пётр Сидоров"]);
  // A stored admin flag of another colleague does not survive: only the viewer is verified.
  expect(users.find((user) => user.userId === "1")?.isAdmin).toBe(false);
  expect(users.find((user) => user.userId === "2")?.isAdmin).toBe(true);
  expect(users.some((user) => user.userId === "900")).toBe(false);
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

  vi.stubGlobal(
    "fetch",
    vi.fn(async () => Response.json({ result: [{ ID: "1", NAME: "Иван", LAST_NAME: "Петров", USER_TYPE: "employee" }] })),
  );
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

function directory(count: number): PortalUser[] {
  return Array.from({ length: count }, (_, index) => ({
    userId: String(index + 1),
    name: `Сотрудник ${index + 1}`,
    photo: null,
    isAdmin: false,
    lastSeenAt: null,
    blocked: false,
  }));
}

it("pages the directory twenty rows at a time and clamps page bounds", () => {
  const users = directory(47);

  const first = pagePortalUsers(users);
  expect(first.page).toBe(1);
  expect(first.pages).toBe(3);
  expect(first.total).toBe(47);
  expect(first.rows.map((user) => user.userId)).toEqual(
    users.slice(0, 20).map((user) => user.userId),
  );

  const last = pagePortalUsers(users, { page: 3 });
  expect(last.page).toBe(3);
  expect(last.rows).toHaveLength(7);

  expect(pagePortalUsers(users, { page: 99 }).page).toBe(3);
  expect(pagePortalUsers(users, { page: 0 }).page).toBe(1);
  expect(pagePortalUsers(users, { page: Number.NaN }).page).toBe(1);
});

it("searches by name on the server and starts again from the first page", () => {
  const users: PortalUser[] = [
    { ...directory(1)[0], userId: "1", name: "Иван Петров" },
    { ...directory(1)[0], userId: "2", name: "Пётр Сидоров" },
    { ...directory(1)[0], userId: "3", name: "Иван Иванов" },
  ];

  const found = pagePortalUsers(users, { q: "ИВАН" });
  expect(found.total).toBe(2);
  expect(found.rows.map((user) => user.name)).toEqual(["Иван Петров", "Иван Иванов"]);
  expect(found.pages).toBe(1);

  // A stale page number never hides the search results.
  expect(pagePortalUsers(users, { q: "иван", page: 5 }).page).toBe(1);
  expect(pagePortalUsers(users, { q: "  ", page: 2 }).total).toBe(3);
});
