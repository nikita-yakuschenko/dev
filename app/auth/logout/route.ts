import { NextRequest, NextResponse } from "next/server";
import { options, revoke, session } from "@/lib/session";

export function GET(req: NextRequest) {
  revoke(req.cookies.get(session)?.value);
  const res = NextResponse.redirect(new URL("/login", req.url), 302);
  res.cookies.set(session, "", {...options, maxAge:0});
  return res;
}
