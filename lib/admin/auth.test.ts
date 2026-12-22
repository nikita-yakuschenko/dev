import { afterAll, expect, it, vi } from "vitest";

const cookiesMap = vi.hoisted(() => new Map<string, string>());

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (cookiesMap.has(name) ? { value: cookiesMap.get(name) } : undefined),
  }),
}));

import {
  ADMIN_SESSION_COOKIE,
  createAdminSessionValue,
  isAdminAuthenticated,
  isValidAdminPassword,
  portalViewer,
  notificationViewer,
  requireAdmin,
} from "@/lib/admin/auth";
import { getDocsDb, resetDocsDbForTests } from "@/lib/docs/db";
import { session, sign } from "@/lib/session";

vi.stubEnv("DOCS_DB_PATH", "./data/auth-test.sqlite");
vi.stubEnv("SESSION_SECRET", "s".repeat(32));

afterAll(() => {
  vi.unstubAllEnvs();
  resetDocsDbForTests();
});

function createSessionRow(isAdmin: boolean) {
  const id = "b".repeat(64);
  const now = Date.now();
  getDocsDb()
    .prepare(
      `INSERT INTO sessions
       (id, userId, b24Domain, createdAt, expiresAt, lastSeenAt, is_admin, admin_checked_at, user_name)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(id, "1", "example.bitrix24.ru", now, now + 3_600_000, now, isAdmin ? 1 : 0, now, "Иван Петров");
  cookiesMap.set(session, id + "." + sign("session", id).slice(65));
}

describe("admin auth helpers", () => {
  it("validates the configured admin password", () => {
    expect(isValidAdminPassword("test-password")).toBe(true);
    expect(isValidAdminPassword("wrong-password")).toBe(false);
    expect(isValidAdminPassword("")).toBe(false);
  });

  it("creates a deterministic session value from the configured password", () => {
    expect(createAdminSessionValue()).toBe(
      Buffer.from("admin:test-password").toString("base64url"),
    );
  });

  it("checks admin session cookie", async () => {
    cookiesMap.clear();
    await expect(isAdminAuthenticated()).resolves.toBe(false);

    cookiesMap.set(ADMIN_SESSION_COOKIE, createAdminSessionValue());
    await expect(isAdminAuthenticated()).resolves.toBe(true);
    cookiesMap.clear();
  });

  it("redirects when admin session is missing", async () => {
    cookiesMap.clear();

    await expect(requireAdmin()).rejects.toThrow("NEXT_REDIRECT:/admin/login");
  });

  it("redirects a non-admin Bitrix24 user away from the editor", async () => {
    cookiesMap.clear();
    getDocsDb().prepare("DELETE FROM sessions").run();
    createSessionRow(false);

    await expect(portalViewer()).resolves.toEqual({
      canEdit: false,
      name: "Иван Петров",
      photo: null,
      unread: 0,
    });
    await expect(notificationViewer()).resolves.toEqual({ key: "1", isAdmin: false });
    await expect(requireAdmin()).rejects.toThrow("NEXT_REDIRECT:/api/1c-upp");
  });

  it("lets a Bitrix24 admin into the editor", async () => {
    cookiesMap.clear();
    getDocsDb().prepare("DELETE FROM sessions").run();
    createSessionRow(true);
    await expect(portalViewer()).resolves.toEqual({
      canEdit: true,
      name: "Иван Петров",
      photo: null,
      unread: 0,
    });
    await expect(notificationViewer()).resolves.toEqual({ key: "1", isAdmin: true });
    await expect(requireAdmin()).resolves.toBeUndefined();
  });

  it("keys the password admin notifications by admin", async () => {
    cookiesMap.clear();
    getDocsDb().prepare("DELETE FROM sessions").run();
    cookiesMap.set(ADMIN_SESSION_COOKIE, createAdminSessionValue());

    await expect(notificationViewer()).resolves.toEqual({ key: "admin", isAdmin: true });
    await expect(portalViewer()).resolves.toEqual({
      canEdit: true,
      name: null,
      photo: null,
      unread: 0,
    });
  });

  it("has no notification viewer for guests", async () => {
    cookiesMap.clear();

    await expect(notificationViewer()).resolves.toBeNull();
  });

  it("closes portal functions and the editor for an expired session", async () => {
    cookiesMap.clear();
    getDocsDb().prepare("DELETE FROM sessions").run();
    createSessionRow(true);
    getDocsDb().prepare("UPDATE sessions SET expiresAt = ?").run(Date.now() - 1);

    await expect(portalViewer()).resolves.toEqual({
      canEdit: false,
      name: null,
      photo: null,
      unread: 0,
    });
    await expect(notificationViewer()).resolves.toBeNull();
    await expect(requireAdmin()).rejects.toThrow("NEXT_REDIRECT:/admin/login");
  });
});
