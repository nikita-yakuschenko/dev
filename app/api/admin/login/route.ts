import { cookies } from "next/headers";
import { NextResponse } from "next/server";

import { publicUrl } from "@/lib/public-url";

import {
  ADMIN_SESSION_COOKIE,
  createAdminSessionValue,
  isValidAdminPassword,
} from "@/lib/admin/auth";

export async function POST(request: Request) {
  const formData = await request.formData();
  const password = String(formData.get("password") ?? "");

  if (!isValidAdminPassword(password)) {
    return NextResponse.redirect(publicUrl("/admin/login?error=1", request), 303);
  }

  const cookieStore = await cookies();
  cookieStore.set(ADMIN_SESSION_COOKIE, createAdminSessionValue(), {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
  });

  return NextResponse.redirect(publicUrl("/admin/docs", request), 303);
}
