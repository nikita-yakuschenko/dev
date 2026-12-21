import { cookies } from "next/headers";
import { NextResponse } from "next/server";

import { requireAdmin } from "@/lib/admin/auth";
import { blockUser, unblockUser } from "@/lib/admin/user-directory";
import { publicUrl } from "@/lib/public-url";
import { session, sessionUserId } from "@/lib/session";

export async function POST(request: Request) {
  await requireAdmin();

  const form = await request.formData();
  const action = String(form.get("action") ?? "");
  const userId = String(form.get("userId") ?? "");
  const name = String(form.get("name") ?? "");
  if (!/^[1-9]\d*$/.test(userId)) {
    return NextResponse.redirect(publicUrl("/admin/users?error=user", request), 303);
  }

  const cookieStore = await cookies();
  const currentUserId = sessionUserId(cookieStore.get(session)?.value);

  if (action === "block") {
    if (currentUserId === userId) {
      return NextResponse.redirect(publicUrl("/admin/users?error=self", request), 303);
    }
    blockUser(userId, name || `Пользователь ${userId}`, currentUserId ?? "admin");
  } else if (action === "unblock") {
    unblockUser(userId);
  }

  return NextResponse.redirect(publicUrl("/admin/users", request), 303);
}
