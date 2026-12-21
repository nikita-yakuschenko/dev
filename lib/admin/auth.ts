import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import { sessionRole, sessionView, type SessionRole } from "@/lib/admin/roles";
import { session } from "@/lib/session";

export const ADMIN_SESSION_COOKIE = "avgst_admin_session";

export type PortalViewer = { canEdit: boolean; name: string | null; photo: string | null };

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
    if (await isAdminAuthenticated()) return { canEdit: true, name: null, photo: null };
    const cookieStore = await cookies();
    const view = await sessionView(cookieStore.get(session)?.value);
    return { canEdit: view.role === "admin", name: view.name, photo: view.photo };
  } catch {
    return { canEdit: false, name: null, photo: null };
  }
}

export async function requireAdmin() {
  const role = await editorRole();

  if (role === "admin") return;
  if (role === "user") redirect("/api/1c-upp");
  redirect("/admin/login");
}
