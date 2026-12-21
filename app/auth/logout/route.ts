import { NextRequest, NextResponse } from "next/server";
import { options, revoke, session } from "@/lib/session";

export function GET(req: NextRequest) {
  revoke(req.cookies.get(session)?.value);
  const res = new NextResponse(null, {status:302, headers:{Location:"/auth/bitrix"}});
  res.cookies.set(session, "", {...options, maxAge:0});
  return res;
}
