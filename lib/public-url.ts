import { SITE_URL } from "@/lib/seo/site";

// Next route handlers build req.url from HOSTNAME/PORT (0.0.0.0:3055 in Docker),
// so redirects must take the public origin from config or the proxy headers.
function originOf(value: string | undefined) {
  if (!value) return null;
  try {
    return new URL(value).origin;
  } catch {
    return null;
  }
}

function firstHeader(request: Request | undefined, name: string) {
  return request?.headers.get(name)?.split(",")[0].trim();
}

export function publicUrl(path: string, request?: Request) {
  const forwarded = firstHeader(request, "x-forwarded-host");
  const proto = firstHeader(request, "x-forwarded-proto") || "https";
  const origin =
    originOf(process.env.B24_REDIRECT_URI) ??
    originOf(process.env.PORTAL_URL) ??
    (forwarded ? `${proto}://${forwarded}` : null) ??
    SITE_URL;
  return new URL(path, origin);
}
