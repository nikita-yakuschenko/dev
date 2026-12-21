// user.get returns only these fields, so every field the callback reads must be here.
export const userGetSelect = [
  "NAME",
  "LAST_NAME",
  "LOGIN",
  "PERSONAL_PHOTO",
  "ACTIVE",
  "USER_TYPE",
  "ID",
];

// The portal shows "Имя Фамилия" only, so SECOND_NAME is never fetched or displayed.
export function bitrixUserName(user: Record<string, unknown>, fallback: string) {
  const name = [user.NAME, user.LAST_NAME]
    .filter((part): part is string => typeof part === "string" && part.trim() !== "")
    .join(" ")
    .trim();
  if (name) return name;
  return typeof user.LOGIN === "string" && user.LOGIN.trim() ? user.LOGIN : fallback;
}

export function bitrixPhotoUrl(value: unknown, domain: string) {
  const raw = typeof value === "string"
    ? value
    : value && typeof value === "object" && "url" in value
      ? String((value as {url?: unknown}).url ?? "")
      : "";
  if (!raw) return null;
  if (/^https?:\/\//.test(raw)) return raw;
  if (raw.startsWith("/")) return `https://${domain}${raw}`;
  return null;
}
