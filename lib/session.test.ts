// @vitest-environment node
import { NextRequest } from "next/server";
import { afterAll, expect, it, vi } from "vitest";
import { GET as login } from "@/app/auth/bitrix/route";
import { GET as callback } from "@/app/auth/bitrix/callback/route";
import { POST as logout } from "@/app/auth/logout/route";
import { proxy } from "@/proxy";
import { renderToStaticMarkup } from "react-dom/server";
import LoginPage from "@/app/login/page";
import { nextCookie } from "./login-path";
import { getDocsDb, resetDocsDbForTests } from "./docs/db";
import { absoluteTtl, session, sessionUserId, sign, stateCookie, ttl } from "./session";
import { userGetSelect } from "./bitrix-user";

const domain = "example.bitrix24.ru";
vi.stubEnv("DOCS_DB_PATH", "./data/oauth-test.sqlite");
vi.stubEnv("SESSION_SECRET", "s".repeat(32));
vi.stubEnv("B24_DOMAIN", domain);
vi.stubEnv("B24_CLIENT_ID", "client");
vi.stubEnv("B24_CLIENT_SECRET", "secret");
vi.stubEnv("B24_REDIRECT_URI", "https://example.org/auth/bitrix/callback");

afterAll(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  resetDocsDbForTests();
});

function request(path: string, cookie = "") {
  return new NextRequest("https://example.org" + path, {headers:{cookie}});
}

function expectDenied(res: Response, error: string) {
  expect(res.status).toBe(303);
  expect(res.headers.get("location")).toBe("https://example.org/login?error=" + error);
}

it("renders the public login without external destinations", async () => {
  expect(proxy(request("/login")).status).toBe(200);
  const html = renderToStaticMarkup(await LoginPage({searchParams: Promise.resolve({next:"https://other.example"})}));
  expect(html).toContain('href="/auth/bitrix"');
  expect(html).toContain("Войти через Битрикс24");
  expect(html).toContain("dev.avgst — портал разработчика");
  expect(html).not.toContain("AVGST");
  expect(html).not.toContain('role="alert"');
  expect(html).not.toContain("Документация доступна только сотрудникам компании.");
});

it.each([
  ["blocked", "Доступ к порталу закрыт администратором"],
  ["not_employee", "Нет доступа к порталу. Обратитесь к администратору."],
  ["state", "Сессия входа истекла, попробуйте снова"],
  ["oauth", "Не удалось войти, попробуйте снова"],
  ["unknown-message", "Не удалось войти, попробуйте снова"],
])("renders safe feedback for %s", async (error, message) => {
  const html = renderToStaticMarkup(await LoginPage({searchParams: Promise.resolve({error})}));
  expect(html).toContain(message);
  expect(html).not.toContain("unknown-message");
});

it("shows access denial without the employee-only wording", async () => {
  const html = renderToStaticMarkup(
    await LoginPage({ searchParams: Promise.resolve({ error: "not_employee" }) }),
  );
  expect(html).toContain("Нет доступа к порталу. Обратитесь к администратору.");
  expect(html).toContain('role="alert"');
  expect(html).not.toContain("сотрудник");
});

it("protects pages and JSON while keeping login and health public", () => {
  for (const path of ["/", "/api", "/api/1c-upp/orders", "/admin/docs"])
    expect(proxy(request(path)).status).toBe(302);
  expect(proxy(request("/api/1c-upp/orders")).headers.get("location"))
    .toBe("https://example.org/login?next=%2Fapi%2F1c-upp%2Forders");
  const api = proxy(request("/api/docs/search"));
  expect(api.status).toBe(401);
  expect(api.headers.get("content-type")).toContain("application/json");
  for (const path of ["/api/health", "/admin/login", "/auth/bitrix"])
    expect(proxy(request(path)).status).toBe(200);
});

it.each([
  ["employee", "/api/1c-upp/orders", "/api/1c-upp/orders"],
  ["employee", "https://other.example", "/"],
  ["employee", "//other.example", "/"],
  ["extranet", "/", "/"],
  ["inactive", "/", "/"],
])("checks %s membership and next %s", async (type, next, destination) => {
  vi.useFakeTimers({toFake:["Date"]});
  const start = login(request("/auth/bitrix?next=" + encodeURIComponent(next)));
  const state = start.cookies.get(stateCookie)!.value;
  expect(start.cookies.get(nextCookie)?.value).toBe(destination);
  const path = "/auth/bitrix/callback?code=test&state=" + state;
  const req = request(path, stateCookie + "=" + state + "; " + nextCookie + "=" + next);
  const user = {ID:"1", ACTIVE:type !== "inactive"};
  const fetchMock = vi.fn()
    .mockResolvedValueOnce(Response.json({
      domain:"oauth.bitrix.info", access_token:"token", client_endpoint:`https://${domain}/rest/`,
    }))
    .mockResolvedValueOnce(Response.json({result:user}))
    .mockResolvedValueOnce(Response.json({result:[{...user, USER_TYPE:type}]}))
    .mockResolvedValueOnce(Response.json({result:true}));
  vi.stubGlobal("fetch", fetchMock);
  expectDenied(await callback(request(path)), "state");
  const res = await callback(req);
  expectDenied(await callback(req), "state");
  if (type === "inactive") return expectDenied(res, "oauth");
  if (type === "extranet") {
    expect(fetchMock).toHaveBeenCalledTimes(3);
    return expectDenied(res, "not_employee");
  }
  expect(fetchMock).toHaveBeenCalledTimes(4);
  expect(res.headers.get("location")).toBe("https://example.org" + destination);
  expect(res.status).toBe(302);
  const cookie = session + "=" + res.cookies.get(session)!.value;
  expect(proxy(request("/", cookie + "a")).status).toBe(302);
  const page = request("/", cookie);
  expect(proxy(page).cookies.get(session)).toBeUndefined();
  vi.setSystemTime(Date.now() + 3600001);
  expect(proxy(page).cookies.get(session)?.maxAge).toBe(ttl);
  const out = await logout(page);
  expect(out.status).toBe(303);
  expect(out.headers.get("location")).toBe("https://example.org/login");
  expect(out.headers.get("cache-control")).toBe("no-store");
  expect(out.cookies.get(session)?.value).toBe("");
  expect(out.cookies.get(session)?.maxAge).toBe(0);
  expect(proxy(page).status).toBe(302);
  vi.useRealTimers();
});

function insertSession(id: string, createdAt: number, expiresAt: number, lastSeenAt: number) {
  getDocsDb()
    .prepare(
      `INSERT OR REPLACE INTO sessions (id, userId, b24Domain, createdAt, expiresAt, lastSeenAt)
       VALUES (?, ?, ?, ?, ?, ?)`,
    )
    .run(id, "7", domain, createdAt, expiresAt, lastSeenAt);
  return session + "=" + id + "." + sign("session", id).slice(65);
}

it("slides an active session up to the absolute lifetime, then asks for a login", () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  const now = Date.now();
  const expiresAt = (id: string) =>
    (getDocsDb().prepare("SELECT expiresAt FROM sessions WHERE id = ?").get(id) as {
      expiresAt: number;
    }).expiresAt;

  // Two hours of absence with an hour left: the next request renews the session and its cookie.
  const id = "7".repeat(64);
  const cookie = insertSession(id, now, now + 3600000, now - 2 * 3600000);
  const renewed = proxy(request("/", cookie));
  expect(renewed.status).toBe(200);
  expect(renewed.cookies.get(session)?.maxAge).toBe(ttl);
  expect(expiresAt(id)).toBe(now + ttl * 1000);

  // A session at the absolute cap is not extended any further, and its cookie is not refreshed.
  const oldId = "8".repeat(64);
  const createdAt = now - (absoluteTtl - 3600) * 1000;
  const old = insertSession(oldId, createdAt, now + 3600000, now - 2 * 3600000);
  const capped = proxy(request("/", old));
  expect(capped.status).toBe(200);
  expect(capped.cookies.get(session)).toBeUndefined();
  expect(expiresAt(oldId)).toBe(createdAt + absoluteTtl * 1000);

  // Past the cap the session is closed even though the cookie still exists.
  vi.setSystemTime(createdAt + absoluteTtl * 1000 + 1);
  expect(proxy(request("/", old)).status).toBe(302);
  vi.useRealTimers();
});

it("requests the fields the callback checks from user.get", () => {
  expect(userGetSelect).toEqual(expect.arrayContaining(["ACTIVE", "USER_TYPE", "ID", "NAME", "LAST_NAME"]));
  // The profile shows only the name and surname, so SECOND_NAME is not fetched.
  expect(userGetSelect).not.toContain("SECOND_NAME");
});

async function callbackWithUser(user: Record<string, unknown>, options: { raw?: boolean } = {}) {
  vi.useFakeTimers({toFake:["Date"]});
  const start = login(request("/auth/bitrix"));
  const state = start.cookies.get(stateCookie)!.value;
  const req = request("/auth/bitrix/callback?code=test&state=" + state,
    `${stateCookie}=${state}; ${nextCookie}=/`);
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    if (url.includes("oauth/token"))
      return Response.json({domain:"oauth.bitrix.info", access_token:"token", refresh_token:"refresh",
        client_endpoint:`https://${domain}/rest/`});
    if (url.endsWith("user.current.json")) return Response.json({result:user});
    if (url.endsWith("user.get.json")) {
      // Bitrix24 answers with the requested fields only.
      if (options.raw) return Response.json({result:[user]});
      const picked: Record<string, unknown> = {};
      for (const [key, field] of new URLSearchParams(String(init?.body)))
        if (key.startsWith("select[")) picked[field] = user[field];
      return Response.json({result:[picked]});
    }
    return Response.json({result:true});
  });
  vi.stubGlobal("fetch", fetchMock);
  return callback(req);
}

it("logs in with the fields requested from user.get", async () => {
  const res = await callbackWithUser({
    ID:"1", ACTIVE:true, USER_TYPE:"employee", NAME:"Иван", LAST_NAME:"Петров", LOGIN:"ivan",
  });
  expect(res.status).toBe(302);
  expect(res.headers.get("location")).toBe("https://example.org/");
  const value = res.cookies.get(session)!.value;
  const cookie = session + "=" + value;
  expect(proxy(request("/", cookie)).status).toBe(200);
  // The refresh pair is what keeps the role checked after the one-hour access token dies.
  const stored = getDocsDb()
    .prepare("SELECT access_token, refresh_token FROM sessions WHERE id = ?")
    .get(value.split(".")[0]);
  expect(stored).toEqual({ access_token: "token", refresh_token: "refresh" });

  const event = getDocsDb()
    .prepare("SELECT kind, userId, userName FROM access_events ORDER BY id DESC LIMIT 1")
    .get() as { kind: string; userId: string; userName: string };
  expect(event).toEqual({ kind: "login", userId: "1", userName: "Иван Петров" });
  expect(JSON.stringify(event)).not.toContain("token");
});

it("stores only the name and surname in the session profile", async () => {
  const res = await callbackWithUser(
    {
      ID:"1", ACTIVE:true, USER_TYPE:"employee",
      NAME:"Иван", SECOND_NAME:"Иванович", LAST_NAME:"Иванов",
    },
    { raw: true },
  );
  expect(res.status).toBe(302);
  const id = res.cookies.get(session)!.value.split(".")[0];
  const row = getDocsDb().prepare("SELECT user_name FROM sessions WHERE id = ?").get(id) as
    | { user_name: string }
    | undefined;
  expect(row?.user_name).toBe("Иван Иванов");
});

it("keeps the employee gate on the fields requested from user.get", async () => {
  const res = await callbackWithUser({ID:"1", ACTIVE:true, USER_TYPE:"extranet"});
  expectDenied(res, "not_employee");
  expect(res.cookies.get(session)).toBeUndefined();
});

function sessionCount(userId: string) {
  return (
    getDocsDb().prepare("SELECT COUNT(*) as count FROM sessions WHERE userId = ?").get(userId) as {
      count: number;
    }
  ).count;
}

it("resolves the Bitrix24 user behind a session cookie", () => {
  const id = "f".repeat(64);
  const now = Date.now();
  getDocsDb().prepare("DELETE FROM sessions WHERE id = ?").run(id);
  getDocsDb()
    .prepare(
      `INSERT INTO sessions (id, userId, b24Domain, createdAt, expiresAt, lastSeenAt)
       VALUES (?, ?, ?, ?, ?, ?)`,
    )
    .run(id, "42", domain, now, now + 3_600_000, now);

  expect(sessionUserId()).toBeUndefined();
  expect(sessionUserId("not-a-session")).toBeUndefined();
  expect(sessionUserId(id + "." + sign("session", id).slice(65))).toBe("42");
});

it("denies a blocked user without issuing a session", async () => {
  getDocsDb()
    .prepare("INSERT OR REPLACE INTO access_blocks (userId, blockedAt, blockedBy, blocked_name) VALUES (?, ?, ?, ?)")
    .run("1", Date.now(), "900", "Иван Петров");
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  const before = sessionCount("1");

  const res = await callbackWithUser({
    ID:"1", ACTIVE:true, USER_TYPE:"employee", NAME:"Иван", LAST_NAME:"Петров",
  });

  expectDenied(res, "blocked");
  expect(res.cookies.get(session)).toBeUndefined();
  expect(sessionCount("1")).toBe(before);
  expect(warn).toHaveBeenCalledWith("b24.auth.denied", { reason: "blocked", stage: "access" });
  expect(JSON.stringify(warn.mock.calls)).not.toContain("token");

  const event = getDocsDb()
    .prepare("SELECT kind, userId, userName FROM access_events ORDER BY id DESC LIMIT 1")
    .get() as { kind: string; userId: string; userName: string };
  expect(event).toEqual({ kind: "blocked", userId: "1", userName: "Иван Петров" });
});

it("lets a blocked user back in after the access is returned", async () => {
  getDocsDb().prepare("DELETE FROM access_blocks WHERE userId = ?").run("1");

  const res = await callbackWithUser({
    ID:"1", ACTIVE:true, USER_TYPE:"employee", NAME:"Иван", LAST_NAME:"Петров",
  });

  expect(res.status).toBe(302);
  expect(res.cookies.get(session)).toBeDefined();
});

it("hides token exchange failures", async () => {
  const state = login(request("/auth/bitrix")).cookies.get(stateCookie)!.value;
  const req = request("/auth/bitrix/callback?code=test&state=" + state, stateCookie + "=" + state);
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("private provider details")));
  expectDenied(await callback(req), "oauth");
});

it.each([
  "https://other.bitrix24.ru/rest/",
  `https://${domain}/rest/extra`,
  `https://${domain}/rest/ `,
  undefined,
])("rejects client_endpoint %s before calling REST", async client_endpoint => {
  const state = login(request("/auth/bitrix")).cookies.get(stateCookie)!.value;
  const req = request("/auth/bitrix/callback?code=test&state=" + state, stateCookie + "=" + state);
  const fetchMock = vi.fn().mockResolvedValueOnce(Response.json({domain, access_token:"token", client_endpoint}));
  vi.stubGlobal("fetch", fetchMock);
  const res = await callback(req);
  expectDenied(res, "oauth");
  expect(fetchMock).toHaveBeenCalledTimes(1);
});
