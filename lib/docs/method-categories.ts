import { docHref } from "@/lib/docs/routes";

export type MethodCategoryId =
  | "system"
  | "finance"
  | "sales"
  | "suppliers"
  | "production"
  | "warehouse";

export type MethodCatalogEntry = {
  slug: string;
  navTitle: string;
  service: string;
  endpoint: string;
  docTitle: string;
};

export const METHOD_CATEGORIES: { id: MethodCategoryId; label: string; order: number }[] = [
  { id: "system", label: "Система", order: 10 },
  { id: "finance", label: "Финансы", order: 20 },
  { id: "sales", label: "Продажи", order: 30 },
  { id: "suppliers", label: "Поставщики", order: 40 },
  { id: "production", label: "Производство", order: 50 },
  { id: "warehouse", label: "Склад", order: 60 },
];

export const METHOD_CATALOG: Record<MethodCategoryId, MethodCatalogEntry[]> = {
  system: [
    {
      slug: "methods/health",
      navTitle: "Health",
      service: "health",
      endpoint: "GET /v1/health",
      docTitle: "Проверка доступности API",
    },
    {
      slug: "methods/meta",
      navTitle: "Meta",
      service: "meta",
      endpoint: "GET /v1/meta",
      docTitle: "Состав API и OpenAPI",
    },
    {
      slug: "methods/users",
      navTitle: "Пользователи",
      service: "users",
      endpoint: "GET /v1/users · POST · PATCH · DELETE",
      docTitle: "Пользователи информационной базы",
    },
  ],
  finance: [
    {
      slug: "methods/cashflows-get",
      navTitle: "Денежные средства",
      service: "cashflows",
      endpoint: "GET /v1/cashflows",
      docTitle: "Получить ведомость по денежным средствам",
    },
    {
      slug: "methods/payments-get",
      navTitle: "Заявки на расходование",
      service: "payments",
      endpoint: "GET /v1/payments",
      docTitle: "Получить заявки на расходование средств",
    },
    {
      slug: "methods/advancedreports-get",
      navTitle: "Авансовые отчёты",
      service: "advancedreports",
      endpoint: "GET /v1/advancedreports",
      docTitle: "Получить авансовые отчёты",
    },
    {
      slug: "methods/orgbankaccounts-get",
      navTitle: "Банковские счета",
      service: "orgbankaccounts",
      endpoint: "GET /v1/orgbankaccounts",
      docTitle: "Получить банковские счета организаций",
    },
  ],
  sales: [
    {
      slug: "methods/orders-get",
      navTitle: "Заказы покупателей",
      service: "orders",
      endpoint: "GET /v1/orders",
      docTitle: "Получить заказы покупателей",
    },
  ],
  suppliers: [
    {
      slug: "methods/sorders-get",
      navTitle: "Заказы поставщикам",
      service: "sorders",
      endpoint: "GET /v1/sorders",
      docTitle: "Получить заказы поставщикам",
    },
    {
      slug: "methods/suppliers-get",
      navTitle: "Поставщики",
      service: "suppliers",
      endpoint: "GET /v1/suppliers",
      docTitle: "Получить поставщиков",
    },
  ],
  production: [
    {
      slug: "methods/morders-get",
      navTitle: "Заказы на производство",
      service: "morders",
      endpoint: "GET /v1/morders · POST",
      docTitle: "Получить заказы на производство",
    },
    {
      slug: "methods/specifications-get",
      navTitle: "Спецификации",
      service: "specifications",
      endpoint: "GET /v1/specifications",
      docTitle: "Получить спецификации номенклатуры",
    },
  ],
  warehouse: [
    {
      slug: "methods/receipts-get",
      navTitle: "Поступления товаров и услуг",
      service: "receipts",
      endpoint: "GET /v1/receipts",
      docTitle: "Получить поступления товаров и услуг",
    },
    {
      slug: "methods/materials-get",
      navTitle: "Номенклатура",
      service: "materials",
      endpoint: "GET /v1/materials",
      docTitle: "Получить номенклатуру",
    },
    {
      slug: "methods/warehouses-get",
      navTitle: "Склады",
      service: "warehouses",
      endpoint: "GET /v1/warehouses",
      docTitle: "Получить склады",
    },
    {
      slug: "methods/balances-get",
      navTitle: "Остатки товаров",
      service: "balances",
      endpoint: "GET /v1/balances",
      docTitle: "Получить остатки товаров",
    },
    {
      slug: "methods/transfers-get",
      navTitle: "Перемещения товаров",
      service: "transfers",
      endpoint: "GET /v1/transfers",
      docTitle: "Получить перемещения товаров",
    },
    {
      slug: "methods/stockbalances-get",
      navTitle: "Стоимость остатков",
      service: "stockbalances",
      endpoint: "GET /v1/stockbalances",
      docTitle: "Получить стоимость остатков товаров",
    },
    {
      slug: "methods/demands-get",
      navTitle: "Требования-накладные",
      service: "demands",
      endpoint: "GET /v1/demands",
      docTitle: "Получить требования-накладные",
    },
  ],
};

const slugToCategory = new Map<string, MethodCategoryId>(
  METHOD_CATEGORIES.flatMap((category) =>
    METHOD_CATALOG[category.id].map((entry) => [entry.slug, category.id] as const),
  ),
);

export function getMethodCategoryId(slug: string): MethodCategoryId | undefined {
  return slugToCategory.get(slug);
}

export function getMethodSortOrder(slug: string): number | undefined {
  const categoryId = getMethodCategoryId(slug);
  if (!categoryId) {
    return undefined;
  }

  const category = METHOD_CATEGORIES.find((item) => item.id === categoryId);
  const index = METHOD_CATALOG[categoryId].findIndex((entry) => entry.slug === slug);

  if (!category || index < 0) {
    return undefined;
  }

  return category.order * 10 + index;
}

export function buildMethodsIndexMarkdown(): string {
  const sections = METHOD_CATEGORIES.map((category) => {
    const items = METHOD_CATALOG[category.id]
      .map(
        (entry) =>
          `- [${entry.docTitle}](${docHref(entry.slug)}) — \`${entry.endpoint}\``,
      )
      .join("\n");

    return `## ${category.label}\n\n${items}`;
  }).join("\n\n");

  return `# Методы API

REST API 1С УПП по контракту \`/v1/<ресурс>\`. Один сервис \`api\` обслуживает все ресурсы; адреса сгруппированы по предметным областям.

${sections}

## Как читать страницу метода

На каждой странице — адреса списка и карточки, параметры с типами, примеры \`curl\`, ответ и коды ошибок. Общие правила авторизации, кодирования и форматов — в разделе [Авторизация](/api/1c-upp/auth).`;
}

export function buildOverviewMethodsTable(): string {
  return METHOD_CATEGORIES.map((category) => {
    const links = METHOD_CATALOG[category.id]
      .map((entry) => `[${entry.navTitle.toLowerCase()}](${docHref(entry.slug)})`)
      .join(", ");

    return `| ${category.label} | ${links} |`;
  }).join("\n");
}
