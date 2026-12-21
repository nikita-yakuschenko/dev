import { cookies } from "next/headers";
import { NextResponse } from "next/server";

import { hasEditorAccess } from "@/lib/admin/auth";
import { blockUser, unblockUser } from "@/lib/admin/user-directory";
import { session, sessionUserId } from "@/lib/session";

function fail(status: number, error: string, message: string) {
  return NextResponse.json({ ok: false, error, message }, { status });
}

export async function POST(request: Request) {
  if (!(await hasEditorAccess())) {
    return fail(403, "forbidden", "Недостаточно прав для изменения доступа.");
  }

  const form = await request.formData();
  const action = String(form.get("action") ?? "");
  const userId = String(form.get("userId") ?? "").trim();
  const name = String(form.get("name") ?? "").trim();
  if (!/^[1-9]\d*$/.test(userId)) {
    return fail(400, "user", "Не удалось определить сотрудника, обновите страницу.");
  }

  const cookieStore = await cookies();
  const currentUserId = sessionUserId(cookieStore.get(session)?.value);

  if (action === "block") {
    if (currentUserId === userId) {
      return fail(409, "self", "Нельзя закрыть доступ себе.");
    }
    blockUser(userId, name || `Пользователь ${userId}`, currentUserId ?? "admin");
    return NextResponse.json({ ok: true, userId, blocked: true });
  }

  if (action === "unblock") {
    unblockUser(userId);
    return NextResponse.json({ ok: true, userId, blocked: false });
  }

  return fail(400, "action", "Неизвестное действие.");
}
