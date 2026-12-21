import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import { sessionRole, sessionView, type SessionRole } from "@/lib/admin/roles";
import {
  adminReadKey,
  notificationFeed,
  type NotificationViewer,
} from "@/lib/notifications";
import { session, sessionUserId } from "@/lib/session";

export const ADMIN_SESSION_COOKIE = "avgst_admin_session";

export type PortalViewer = {
  canEdit: boolean;
  name: string | null;
  photo: string | null;
  unread: number;
};

function getAdminPassword() {
  return process.env.ADMIN_PASSWORD ?? "";
}

export function isValidAdminPassword(password: string) {
  const expectedPassword = getAdminPassword();

  return password.length > 0 && password === expectedPassword;
}

export function createAdminSessionValue() {
  return getAdminPassword() ? Buffer.from(`admin:${getAdminPassword()}`).toString("base64url") : "";
}

export async function isAdminAuthenticated() {
  const cookieStore = await cookies();

  return !!getAdminPassword() && cookieStore.get(ADMIN_SESSION_COOKIE)?.value === createAdminSessionValue();
}

/** Editor access is granted by the password login or by a Bitrix24 administrator session. */
export async function editorRole(): Promise<SessionRole> {
  try {
    if (await isAdminAuthenticated()) return "admin";
    const cookieStore = await cookies();
    return await sessionRole(cookieStore.get(session)?.value);
  } catch {
    return "none";
  }
}

export async function hasEditorAccess() {
  return (await editorRole()) === "admin";
}

/** Role and Bitrix24 profile for the portal sidebar, safe outside a request scope. */
export async function portalViewer(): Promise<PortalViewer> {
  try {
    if (await isAdminAuthenticated()) {
      return {
        canEdit: true,
        name: null,
        photo: null,
        unread: notificationFeed({ key: adminReadKey, isAdmin: true }).unread,
      };
    }
    const cookieStore = await cookies();
    const value = cookieStore.get(session)?.value;
    const view = await sessionView(value);
    const userId = sessionUserId(value);
    const signedIn = view.role !== "none" && !!userId;
    return {
      canEdit: view.role === "admin",
      name: view.name,
      photo: view.photo,
      unread: signedIn
        ? notificationFeed({ key: userId, isAdmin: view.role === "admin" }).unread
        : 0,
    };
  } catch {
    return { canEdit: false, name: null, photo: null, unread: 0 };
  }
}

/** Identity behind the notification read marker, or nothing for guests. */
export async function notificationViewer(): Promise<NotificationViewer | null> {
  try {
    if (await isAdminAuthenticated()) return { key: adminReadKey, isAdmin: true };
    const cookieStore = await cookies();
    const value = cookieStore.get(session)?.value;
    const view = await sessionView(value);
    if (view.role === "none") return null;
    const userId = sessionUserId(value);
    if (!userId) return null;
    return { key: userId, isAdmin: view.role === "admin" };
  } catch {
    return null;
  }
}

export async function requireAdmin() {
  const role = await editorRole();

  if (role === "admin") return;
  if (role === "user") redirect("/api/1c-upp");
  redirect("/admin/login");
}
