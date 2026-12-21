export const nextCookie = "__Host-docs-next";

// Keep only plain portal paths. Never forward query parameters from OAuth.
export function loginPath(value: unknown): string {
  return typeof value === "string" && /^\/[\w./-]*$/.test(value) &&
    !value.includes("//") && !value.split("/").some(part => part === "." || part === "..")
    ? value : "/";
}
