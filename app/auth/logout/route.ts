import { NextRequest, NextResponse } from "next/server";
import { options, revoke, session } from "@/lib/session";

export async function POST(req: NextRequest) {
  revoke(req.cookies.get(session)?.value);
  const res = NextResponse.redirect(new URL("/login", req.url), 303);
  res.cookies.set(session, "", { ...options, maxAge: 0 });
  res.headers.set("Cache-Control", "no-store");
  return res;
}
