// @vitest-environment node
import { NextRequest } from "next/server";
import { afterAll, expect, it, vi } from "vitest";
import { GET as login } from "@/app/auth/bitrix/route";
import { GET as callback } from "@/app/auth/bitrix/callback/route";
import { GET as logout } from "@/app/auth/logout/route";
import { proxy } from "@/proxy";
import { resetDocsDbForTests } from "./docs/db";
import { session, stateCookie, ttl } from "./session";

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

it("protects pages and JSON while keeping login and health public", () => {
  for (const path of ["/", "/api", "/api/1c-upp/orders", "/admin/docs"])
    expect(proxy(request(path)).status).toBe(302);
  expect(proxy(request("/api/docs/search")).status).toBe(401);
  for (const path of ["/api/health", "/admin/login", "/auth/bitrix"])
    expect(proxy(request(path)).status).toBe(200);
});

it.each(["employee", "extranet"])("checks state and %s membership", async type => {
  vi.useFakeTimers({toFake:["Date"]});
  const state = login().cookies.get(stateCookie)!.value;
  const path = "/auth/bitrix/callback?code=test&state=" + state;
  const req = request(path, stateCookie + "=" + state);
  const user = {ID:"1", ACTIVE:true};
  const fetchMock = vi.fn()
    .mockResolvedValueOnce(Response.json({
      domain:"oauth.bitrix.info", access_token:"token", client_endpoint:`https://${domain}/rest/`,
    }))
    .mockResolvedValueOnce(Response.json({result:user}))
    .mockResolvedValueOnce(Response.json({result:[{...user, USER_TYPE:type}]}));
  vi.stubGlobal("fetch", fetchMock);
  expect((await callback(request(path))).status).toBe(403);
  const res = await callback(req);
  expect((await callback(req)).status).toBe(403);
  expect(fetchMock).toHaveBeenCalledTimes(3);
  if (type === "extranet") return expect(res.status).toBe(403);
  expect(res.status).toBe(302);
  const cookie = session + "=" + res.cookies.get(session)!.value;
  expect(proxy(request("/", cookie + "a")).status).toBe(302);
  const page = request("/", cookie);
  expect(proxy(page).cookies.get(session)).toBeUndefined();
  vi.setSystemTime(Date.now() + 3600001);
  expect(proxy(page).cookies.get(session)?.maxAge).toBe(ttl);
  logout(page);
  expect(proxy(page).status).toBe(302);
  vi.useRealTimers();
});

it.each([
  "https://other.bitrix24.ru/rest/",
  `https://${domain}/rest/extra`,
  `https://${domain}/rest/ `,
  undefined,
])("rejects client_endpoint %s before calling REST", async client_endpoint => {
  const state = login().cookies.get(stateCookie)!.value;
  const req = request("/auth/bitrix/callback?code=test&state=" + state, stateCookie + "=" + state);
  const fetchMock = vi.fn().mockResolvedValueOnce(Response.json({domain, access_token:"token", client_endpoint}));
  vi.stubGlobal("fetch", fetchMock);
  const res = await callback(req);
  expect(res.status).toBe(403);
  expect(await res.text()).toBe("Access denied");
  expect(fetchMock).toHaveBeenCalledTimes(1);
});
