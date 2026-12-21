export const SITE_URL = "https://dev.avgst.ru";
export const SITE_NAME = "dev.avgst";
export const SITE_TITLE = "dev.avgst — портал разработчика";
export const SITE_DESCRIPTION =
  "Портал разработчика: документация HTTP API, соглашения, матрица и changelog.";
export const SITE_LOCALE = "ru_RU";
export const SITE_KEYWORDS = [
  "1С УПП",
  "HTTP API",
  "разработка продуктов",
  "документация API",
  "dev.avgst",
];

export function absoluteUrl(path = "/") {
  return new URL(path, SITE_URL).toString();
}

export function buildPageTitle(pageTitle?: string) {
  if (!pageTitle) {
    return SITE_TITLE;
  }

  return `${pageTitle} · ${SITE_NAME}`;
}

export function excerptFromMarkdown(content: string, maxLength = 160) {
  const plain = content
    .replace(/^#+\s+/gm, "")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/[*_>#|-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (plain.length <= maxLength) {
    return plain;
  }

  return `${plain.slice(0, maxLength - 1).trim()}…`;
}
