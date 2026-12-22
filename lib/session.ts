import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { getDocsDb } from "@/lib/docs/db";

export const session = "__Host-docs";
export const stateCookie = "__Host-state";
export const options = { secure: true, httpOnly: true, sameSite: "lax", path: "/" } as const;
export const ttl = 7 * 86400;
// Activity slides the session, but never past this cap: then a new login is required.
export const absoluteTtl = 30 * 86400;
const hour = 3600000;

export function sign(kind: string, id: string) {
  const key = process.env.SESSION_SECRET ?? "";
  if (Buffer.byteLength(key) < 32) throw new Error("Invalid SESSION_SECRET");
  return id + "." + createHmac("sha256", key).update(kind + ":" + id).digest("hex");
}

export function verify(kind: string, value = "") {
  if (!/^[a-f0-9]{64}\.[a-f0-9]{64}$/.test(value)) return;
  const id = value.slice(0, 64);
  if (timingSafeEqual(Buffer.from(value), Buffer.from(sign(kind, id)))) return id;
}

export function newState() {
  const value = sign("state", randomBytes(32).toString("hex"));
  const db = getDocsDb();
  db.prepare("DELETE FROM oauth_states WHERE expiresAt <= ?").run(Date.now());
  db.prepare("INSERT INTO oauth_states VALUES (?, ?)").run(value, Date.now() + 600000);
  return value;
}

export function consume(value: string, cookie?: string) {
  return value === cookie && !!verify("state", value) &&
    getDocsDb().prepare("DELETE FROM oauth_states WHERE value=? AND expiresAt>?").run(value, Date.now()).changes === 1;
}

export function issue(userId: string, domain: string, headers: Headers) {
  const id = randomBytes(32).toString("hex");
  const now = Date.now();
  getDocsDb().prepare(`INSERT INTO sessions
    (id,userId,b24Domain,createdAt,expiresAt,lastSeenAt,ip,userAgent)
    VALUES (?,?,?,?,?,?,?,?)`).run(id, userId, domain, now, now + ttl * 1000, now,
      headers.get("x-forwarded-for")?.split(",")[0] ?? null, headers.get("user-agent"));
  return sign("session", id);
}

export function check(value?: string) {
  const id = verify("session", value);
  if (!id || !process.env.B24_DOMAIN) return;
  const db = getDocsDb();
  const now = Date.now();
  const row = db.prepare(`SELECT lastSeenAt, createdAt FROM sessions WHERE id=? AND b24Domain=?
    AND revokedAt IS NULL AND expiresAt>?`).get(id, process.env.B24_DOMAIN, now) as
    {lastSeenAt:number; createdAt:number} | undefined;
  if (!row) return;
  if (row.lastSeenAt > now - hour) return "valid";
  const expiresAt = Math.min(now + ttl * 1000, row.createdAt + absoluteTtl * 1000);
  const result = db.prepare(`UPDATE sessions SET lastSeenAt=?, expiresAt=?
    WHERE id=? AND revokedAt IS NULL AND lastSeenAt<=? AND expiresAt<?`)
    .run(now, expiresAt, id, now - hour, expiresAt);
  return result.changes ? "renew" : "valid";
}

export function revoke(value?: string) {
  const id = verify("session", value);
  if (id) getDocsDb().prepare("UPDATE sessions SET revokedAt=? WHERE id=?").run(Date.now(), id);
}

/** Bitrix24 user id behind a session cookie, if any. */
export function sessionUserId(value?: string) {
  const id = verify("session", value);
  if (!id) return;
  const row = getDocsDb().prepare("SELECT userId FROM sessions WHERE id=?").get(id) as
    | { userId: string }
    | undefined;
  return row?.userId;
}
