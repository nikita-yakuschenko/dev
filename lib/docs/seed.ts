import {
  buildMethodsIndexMarkdown,
  buildOverviewMethodsTable,
} from "@/lib/docs/method-categories";
import type { DocInput } from "@/lib/docs/types";

/**
 * Документация REST API 1С УПП (`/v1/<ресурс>`).
 *
 * Текст страниц собирается из описаний ресурсов: поля, фильтры, пределы
 * выборки и примеры ответов заданы рядом, а общие разделы (конверт, ошибки,
 * пагинация) — один раз. Так страница метода не может разойтись с соседней
 * по формату, а изменение контракта правится в одном месте.
 */

// ---------------------------------------------------------------------------
// Общие помощники
// ---------------------------------------------------------------------------

const BASE = "https://stage.avgst.ru/api/v1";

const c = (value: string | number) => "`" + value + "`";
const fence = (language: string, body: string) =>
  "```" + language + "\n" + body + "\n```";
const json = (value: unknown) => fence("json", JSON.stringify(value, null, 2));
const md = (...lines: string[]) => lines.join("\n");

const table = (headers: string[], rows: string[][]) =>
  md(
    "| " + headers.join(" | ") + " |",
    "| " + headers.map(() => "---").join(" | ") + " |",
    ...rows.map((row) => "| " + row.join(" | ") + " |"),
  );

function typeLabel(type: string): string {
  if (type === "date") {
    return c("date") + " (ГГГГ-ММ-ДД)";
  }
  if (type === "date-time") {
    return c("date-time");
  }
  if (type === "ref") {
    return c("string") + " (uuid)";
  }
  return c(type);
}

type FieldType =
  | "string"
  | "number"
  | "boolean"
  | "date"
  | "date-time"
  | "object"
  | "array";

type Field = { name: string; type: FieldType; title: string };
type Filter = { name: string; type: FieldType; title: string };

type WriteField = {
  name: string;
  type: "string" | "number" | "boolean" | "date" | "date-time" | "ref" | "array";
  required: boolean;
  title: string;
};

type WriteSpec = {
  /** ready — обработчик подключён; schema-only — маршрут объявлен, но не работает. */
  status: "ready" | "schema-only";
  idempotency: "required" | "optional" | "none";
  fields: WriteField[];
  lineFields?: WriteField[];
  sample: Record<string, unknown>;
  notes?: string[];
};

type Resource = {
  name: string;
  title: string;
  pageTitle: string;
  navTitle: string;
  slug: string;
  order: number;
  summary: string[];
  filterNotes?: string[];
  fieldNotes?: string[];
  item: boolean;
  paging: "cursor" | "offset";
  limit: number;
  maxLimit: number;
  fields: Field[];
  filters: Filter[];
  linesName?: string;
  lineFields?: Field[];
  itemFields?: Field[];
  itemSample?: Record<string, unknown>;
  sample: Record<string, unknown>;
  notes?: string[];
  write?: WriteSpec;
};

type CurlOptions = {
  method?: "GET" | "POST" | "PATCH" | "DELETE";
  path: string;
  query?: string;
  body?: unknown;
  idempotencyKey?: string;
};

function curl(options: CurlOptions): string {
  const method = options.method ?? "GET";
  const url = BASE + options.path + (options.query ? "?" + options.query : "");
  const lines = [
    `curl -X ${method} \\`,
    `  -u "$API_USER:$API_PASSWORD" \\`,
  ];

  if (options.body !== undefined) {
    lines.push(`  -H "Content-Type: application/json; charset=utf-8" \\`);
  }
  if (options.idempotencyKey !== undefined) {
    lines.push(`  -H "Idempotency-Key: ${options.idempotencyKey}" \\`);
  }
  if (options.body !== undefined) {
    lines.push(`  --data-binary '${JSON.stringify(options.body, null, 2)}' \\`);
  }

  lines.push(`  "${url}"`);

  return fence("bash", lines.join("\n"));
}

// ---------------------------------------------------------------------------
// Демонстрационный набор
//
// Все значения вымышлены. Латинские номера и коды выбраны намеренно: их можно
// подставить в пример запроса без percent-кодирования.
// ---------------------------------------------------------------------------

const ORG = { id: "11111111-1111-4111-8111-111111111111", name: "ООО «Демо-Строй»" };
const CUSTOMER = {
  id: "22222222-2222-4222-8222-222222222222",
  name: "ООО «Пример-Трейд»",
};
const SUPPLIER = {
  id: "33333333-3333-4333-8333-333333333333",
  name: "ООО «Демо-Снаб»",
};
const WAREHOUSE = {
  id: "44444444-4444-4444-8444-444444444444",
  name: "Склад основной (демо)",
};
const WORKSHOP = {
  id: "44444444-4444-4444-8444-444444444445",
  name: "Цех сборки (демо)",
};
const SHOP_WAREHOUSE = {
  id: "44444444-4444-4444-8444-444444444446",
  name: "Склад цеха (демо)",
};
const MATERIAL = {
  id: "55555555-5555-4555-8555-555555555555",
  name: "Изделие демонстрационное",
};
const CURRENCY = {
  id: "66666666-6666-4666-8666-666666666666",
  name: "Российский рубль",
  code: "RUB",
};
const CONTRACT = {
  id: "77777777-7777-4777-8777-777777777777",
  name: "Договор поставки № 7 (демо)",
};
const DEPARTMENT = {
  id: "88888888-8888-4888-8888-888888888888",
  name: "Отдел снабжения (демо)",
};
const EMPLOYEE = {
  id: "99999999-9999-4999-8999-999999999999",
  name: "Сотрудник Демо",
};
const PROJECT = {
  id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  name: "Проект «Демо»",
};
const UNIT = { id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", name: "шт" };
const BANK_ACCOUNT = {
  id: "3d4e5f6a-0000-4000-8000-000000000007",
  name: "Расчётный счёт (демо)",
};
const BANK = {
  id: "4e5f6a7b-0000-4000-8000-000000000008",
  name: "Демо-Банк",
};
const USER = {
  id: "5f6a7b8c-0000-4000-8000-000000000009",
  name: "demo_api",
};

const RESPONSIBLE = "Демо-Оператор";
const DEMO_INN = "0000000000";

const KIND_MATERIAL = {
  id: "aaaaaaaa-bbbb-4ccc-8ddd-aaaaaaaaaa02",
  name: "Товар",
};
const VAT_RATE = {
  id: "aaaaaaaa-bbbb-4ccc-8ddd-aaaaaaaaaa03",
  name: "НДС 20%",
};
const COUNTRY = {
  id: "aaaaaaaa-bbbb-4ccc-8ddd-aaaaaaaaaa04",
  name: "Россия",
};
const WAREHOUSE_TYPE = {
  id: "aaaaaaaa-bbbb-4ccc-8ddd-aaaaaaaaaa05",
  name: "Оптовый склад",
};
const CASH_TYPE = {
  id: "aaaaaaaa-bbbb-4ccc-8ddd-aaaaaaaaaa06",
  name: "Безналичные",
};
const LEGAL_ENTITY = {
  id: "aaaaaaaa-bbbb-4ccc-8ddd-aaaaaaaaaa07",
  name: "Юридическое лицо",
};
const REGION = {
  id: "aaaaaaaa-bbbb-4ccc-8ddd-aaaaaaaaaa08",
  name: "Демо-регион",
};
const CONTRACT_TYPE = {
  id: "aaaaaaaa-bbbb-4ccc-8ddd-aaaaaaaaaa09",
  name: "Договор поставки",
};
const SPEC_STATE = {
  id: "aaaaaaaa-bbbb-4ccc-8ddd-aaaaaaaaaa10",
  name: "Действует",
};
const SPEC_KIND = {
  id: "aaaaaaaa-bbbb-4ccc-8ddd-aaaaaaaaaa11",
  name: "Основная",
};
const SPEC_PURPOSE = {
  id: "aaaaaaaa-bbbb-4ccc-8ddd-aaaaaaaaaa12",
  name: "Производство",
};
const ORDER_OPERATION = {
  id: "aaaaaaaa-bbbb-4ccc-8ddd-aaaaaaaaaa13",
  name: "Закупка у поставщика",
};
const PAYMENT_STATUS = {
  id: "aaaaaaaa-bbbb-4ccc-8ddd-aaaaaaaaaa14",
  name: "К оплате",
};
const RECIPIENT = {
  id: "aaaaaaaa-bbbb-4ccc-8ddd-aaaaaaaaaa15",
  name: "Касса ККМ (демо)",
};
const COST_ACCOUNT = {
  id: "aaaaaaaa-bbbb-4ccc-8ddd-aaaaaaaaaa16",
  name: "20.01 Основное производство",
};
const NGROUP = {
  id: "aaaaaaaa-bbbb-4ccc-8ddd-aaaaaaaaaa17",
  name: "Готовая продукция (демо)",
};
const PARENT_MATERIAL = {
  id: "aaaaaaaa-bbbb-4ccc-8ddd-aaaaaaaaaa01",
  name: "Готовая продукция (демо)",
};

const META_TAIL = {
  request_id: "9f2c1d7a4b6e4f0c8a3d5e7b1c2f4a68",
  took_ms: 4,
};

function cursorMeta(total: number, count: number, nextCursor: string | null = null) {
  return {
    total,
    count,
    has_more: nextCursor !== null,
    truncated: false,
    next_cursor: nextCursor,
    ...META_TAIL,
  };
}

function offsetMeta(total: number, count: number, offset = 0) {
  return {
    total,
    count,
    offset,
    has_more: offset + count < total,
    truncated: false,
    next_cursor: null,
    ...META_TAIL,
  };
}

const ENVELOPE_NOTE =
  "Ответ ресурса — конверт `data` + `meta`. Служебные адреса `/v1/health`, `/v1/meta` и `/v1/openapi.json` отвечают объектом без конверта, но с тем же заголовком `X-Request-Id`.";

const AUTH_NOTE =
  "Авторизация — HTTP Basic: логин и пароль пользователя информационной базы. Примеры берут их из переменных `API_USER` и `API_PASSWORD`; как их получить и закодировать — в разделе [Авторизация](/api/1c-upp/auth).";

const RESPONSE_HEADERS_NOTE =
  "Любой ответ несёт `Cache-Control: no-store` и `X-Request-Id`. Если передать свой `X-Request-Id`, он вернётся в заголовке и в `meta.request_id` — по нему запрос ищется в журнале.";

const FORMAT_NOTE =
  "Даты в ответе — `ГГГГ-ММ-ДДTЧЧ:ММ:СС` без часового пояса; пустая дата — `null`. Ссылки — объект `{id, name}` или `null`; у валюты есть ещё `code`. Пустая строка — `\"\"`, пустое число — `0`, пустой признак — `false`. Подробнее — в [Обзоре](/api/1c-upp/overview#форматы-значений).";

const PAGING_NOTE =
  "`meta.total` — сколько записей подходит под фильтр, `meta.count` — сколько в этой странице, `meta.has_more` — есть ли ещё. `meta.truncated` в обычной работе `false`; `meta.next_cursor` — непрозрачная строка для следующей страницы.";

const wf = (
  name: string,
  type: WriteField["type"],
  required: boolean,
  title: string,
): WriteField => ({ name, type, required, title });

const cashflowsResource: Resource = {
  name: "cashflows",
  title: "Движение денежных средств",
  pageTitle: "Получить ведомость по денежным средствам",
  navTitle: "Денежные средства",
  slug: "methods/cashflows-get",
  order: 200,
  paging: "offset",
  limit: 100,
  maxLimit: 1000,
  item: false,
  summary: [
    "Ведомость по денежным средствам: остаток на начало периода, приход, расход и остаток на конец по каждой организации и каждому счёту — банковскому счёту или кассе.",
    "Это отчёт, а не документ: у строки нет `id`, карточки у ресурса нет, а период задаётся фильтрами `from`/`to` или одним `date`.",
  ],
  filterNotes: [
    "`from` и `to` — границы периода, включительно. Если не переданы: `from` — 1 января текущего года, `to` — конец текущего дня.",
    "`date` — ровно один день и заменяет `from` и `to`. Если `to` раньше `from`, ответ — `400 invalid-parameter`, `errors[].field = \"to\"`.",
    "`mgmt` — `true` берёт суммы управленческого учёта, `false` (по умолчанию) — регламентированного.",
    "`cash`, `account` и `bank` ищут по части наименования; `cash` принимает и uuid кассы, и uuid банковского счёта, поэтому тип ссылки по значению не угадывается.",
  ],
  fields: [
    { name: "organization", type: "object", title: "Организация" },
    { name: "account", type: "object", title: "Банковский счёт или касса" },
    { name: "cash_type", type: "object", title: "Вид денежных средств" },
    { name: "bank", type: "object", title: "Банк" },
    { name: "account_type", type: "string", title: "Вид счёта" },
    { name: "currency", type: "object", title: "Валюта" },
    { name: "closed", type: "boolean", title: "Счёт закрыт" },
    { name: "opening_balance", type: "number", title: "Начальный остаток" },
    { name: "income", type: "number", title: "Приход" },
    { name: "outcome", type: "number", title: "Расход" },
    { name: "closing_balance", type: "number", title: "Конечный остаток" },
  ],
  filters: [
    { name: "from", type: "date", title: "Начало периода, включительно" },
    { name: "to", type: "date", title: "Конец периода, включительно" },
    { name: "date", type: "date", title: "Один день вместо from и to" },
    { name: "org", type: "string", title: "Наименование организации (подстрока)" },
    { name: "organization_id", type: "string", title: "Идентификатор организации (uuid)" },
    { name: "organization", type: "string", title: "Организация: uuid или часть наименования" },
    { name: "account", type: "string", title: "Наименование счёта или кассы (подстрока)" },
    { name: "cash", type: "string", title: "Счёт или касса: uuid или часть наименования" },
    { name: "bank_account_id", type: "string", title: "Идентификатор банковского счёта (uuid)" },
    { name: "bank_account", type: "string", title: "Банковский счёт: uuid или часть наименования или номера" },
    { name: "cash_id", type: "string", title: "Идентификатор кассы (uuid)" },
    { name: "bank", type: "string", title: "Банк: uuid или часть наименования" },
    { name: "mgmt", type: "boolean", title: "Суммы управленческого учёта (true) или регламентированного (false)" },
    { name: "q", type: "string", title: "Поиск по организации, счёту или кассе и банку" },
  ],
  sample: {
    organization: ORG,
    account: BANK_ACCOUNT,
    cash_type: CASH_TYPE,
    bank: BANK,
    account_type: "Банковский счёт",
    currency: CURRENCY,
    closed: false,
    opening_balance: 500000,
    income: 120000,
    outcome: 95000,
    closing_balance: 525000,
  },
  notes: [
    "`meta.period` повторяет фактически применённый период, `meta.totals` — итоги по всей выборке, а не по странице: `opening_balance`, `income`, `outcome`, `closing_balance`.",
    "`meta.warnings` появляется только если часть строк отчёта не удалось разобрать; в обычном ответе поля нет.",
  ],
};

const paymentsResource: Resource = {
  name: "payments",
  title: "Заявки на расходование средств",
  pageTitle: "Получить заявки на расходование средств",
  navTitle: "Заявки на расходование",
  slug: "methods/payments-get",
  order: 210,
  paging: "cursor",
  limit: 50,
  maxLimit: 500,
  item: true,
  linesName: "Расшифровка платежа",
  summary: [
    "Заявки на расходование средств вместе с расшифровкой платежа. В списке — шапки заявок, в карточке — ещё и строки `lines`.",
    "Период `from`/`to`/`date` считается по **дате расхода** (`expense_date`), а не по дате документа. Это единственный документ в API с таким правилом.",
  ],
  filterNotes: [
    "`from` и `to` ограничивают дату расхода, `to` включает весь день.",
    "`amount` и старое имя `summ` — точная сумма, не диапазон.",
    "`status` ищет по представлению статуса заявки; `posted` и старое имя `approved` — по признаку проведения.",
  ],
  fields: [
    { name: "id", type: "string", title: "Идентификатор (uuid)" },
    { name: "number", type: "string", title: "Номер" },
    { name: "date", type: "date-time", title: "Дата документа" },
    { name: "expense_date", type: "date", title: "Дата расхода" },
    { name: "posted", type: "boolean", title: "Проведён" },
    { name: "amount", type: "number", title: "Сумма документа" },
    { name: "currency", type: "object", title: "Валюта" },
    { name: "organization", type: "object", title: "Организация" },
    { name: "recipient", type: "object", title: "Получатель" },
    { name: "contractor", type: "object", title: "Контрагент" },
    { name: "cash_account", type: "object", title: "Банковский счёт или касса" },
    { name: "status", type: "object", title: "Статус" },
    { name: "status_changed_by", type: "object", title: "Кто изменил статус" },
    { name: "basis", type: "object", title: "Документ-основание" },
    { name: "purpose", type: "string", title: "Назначение платежа" },
    { name: "responsible", type: "string", title: "Ответственный" },
    { name: "comment", type: "string", title: "Комментарий" },
  ],
  filters: [
    { name: "from", type: "date", title: "Начало периода по дате расхода, включительно" },
    { name: "to", type: "date", title: "Конец периода по дате расхода, включительно" },
    { name: "date", type: "date", title: "Дата расхода: ровно один день" },
    { name: "number", type: "string", title: "Номер документа (подстрока)" },
    { name: "code", type: "string", title: "Старое имя number (номер документа, подстрока)" },
    { name: "amount", type: "number", title: "Точная сумма документа" },
    { name: "summ", type: "number", title: "Старое имя amount: точная сумма документа" },
    { name: "recipient", type: "string", title: "Получатель: uuid или часть наименования или кода" },
    { name: "contractor_id", type: "string", title: "Идентификатор контрагента (uuid)" },
    { name: "contractor", type: "string", title: "Контрагент: uuid или часть наименования или кода" },
    { name: "cash", type: "string", title: "Счёт или касса: часть наименования" },
    { name: "organization_id", type: "string", title: "Идентификатор организации (uuid)" },
    { name: "organization", type: "string", title: "Организация: uuid или часть наименования" },
    { name: "org", type: "string", title: "Старое имя organization: часть наименования организации" },
    { name: "responsible", type: "string", title: "Ответственный: uuid или часть полного имени" },
    { name: "status", type: "string", title: "Статус заявки (подстрока)" },
    { name: "posted", type: "boolean", title: "Только проведённые (true) или только непроведённые (false)" },
    { name: "approved", type: "boolean", title: "Старое имя posted: только проведённые (true) или только непроведённые (false)" },
    { name: "search", type: "string", title: "Поиск по номеру, назначению и комментарию" },
    { name: "comment", type: "string", title: "Комментарий (подстрока)" },
    { name: "q", type: "string", title: "Поиск по номеру, получателю, контрагенту, организации и ответственному" },
  ],
  itemFields: [
    { name: "lines", type: "array", title: "Расшифровка платежа" },
  ],
  itemSample: {
    line: 1,
    contract: CONTRACT,
    amount: 30000,
    settlement_amount: 30000,
    cash_flow_article: null,
    project: PROJECT,
    settlement_document: null,
  },
  sample: {
    id: "a7b8c9d0-0000-4000-8000-000000000045",
    number: "PR-000045",
    date: "2026-12-21T00:00:00",
    expense_date: "2026-12-23T00:00:00",
    posted: true,
    amount: 30000,
    currency: CURRENCY,
    organization: ORG,
    recipient: RECIPIENT,
    contractor: SUPPLIER,
    cash_account: BANK_ACCOUNT,
    status: PAYMENT_STATUS,
    status_changed_by: { id: USER.id, name: RESPONSIBLE },
    basis: null,
    purpose: "Оплата по договору (демо)",
    responsible: RESPONSIBLE,
    comment: "Демонстрационная заявка",
  },
  write: {
    status: "schema-only",
    idempotency: "required",
    fields: [
      wf("date", "date-time", false, "Дата документа; по умолчанию — текущая дата"),
      wf("expense_date", "date", true, "Дата расхода"),
      wf("organization_id", "ref", true, "Организация, идентификатор (uuid)"),
      wf("recipient_id", "ref", false, "Получатель: касса ККМ, физлицо или склад, uuid"),
      wf("contractor_id", "ref", false, "Контрагент, uuid"),
      wf("cash_account_id", "ref", false, "Банковский счёт или касса, uuid"),
      wf("currency_id", "ref", false, "Валюта документа, uuid"),
      wf("purpose", "string", false, "Назначение платежа"),
      wf("responsible_id", "ref", false, "Ответственный — пользователь, uuid"),
      wf("comment", "string", false, "Комментарий"),
      wf("posted", "boolean", false, "Проводить документ; по умолчанию true"),
      wf("lines", "array", true, "Расшифровка платежа: минимум одна строка"),
    ],
    lineFields: [
      wf("contract_id", "ref", false, "Договор контрагента, uuid"),
      wf("amount", "number", true, "Сумма платежа, не меньше нуля"),
      wf("settlement_amount", "number", false, "Сумма взаиморасчётов"),
      wf("cash_flow_article_id", "ref", false, "Статья движения денежных средств, uuid"),
      wf("project_id", "ref", false, "Проект или вид распределения по проектам, uuid"),
    ],
    sample: {
      date: "2026-12-21",
      expense_date: "2026-12-23",
      organization_id: ORG.id,
      recipient_id: RECIPIENT.id,
      contractor_id: SUPPLIER.id,
      cash_account_id: BANK_ACCOUNT.id,
      currency_id: CURRENCY.id,
      purpose: "Оплата по договору (демо)",
      responsible_id: USER.id,
      comment: "Демонстрационная заявка",
      posted: true,
      lines: [
        {
          contract_id: CONTRACT.id,
          amount: 30000,
          settlement_amount: 30000,
          project_id: PROJECT.id,
        },
      ],
    },
  },
  notes: [
    "`recipient` — касса ККМ, физлицо или склад: в одном поле три разных типа ссылок.",
    "`amount` в шапке — итог по расшифровке; строки в карточке возвращаются только при `fields=lines` или без `fields`.",
  ],
};

const advancedreportsResource: Resource = {
  name: "advancedreports",
  title: "Авансовые отчёты",
  pageTitle: "Получить авансовые отчёты",
  navTitle: "Авансовые отчёты",
  slug: "methods/advancedreports-get",
  order: 220,
  paging: "cursor",
  limit: 50,
  maxLimit: 500,
  item: true,
  linesName: "Товары",
  summary: [
    "Авансовые отчёты подотчётных лиц. В списке — шапки, в карточке — ещё и строки `lines`: что именно приобретено и по какому входящему документу.",
    "Строка содержит `supplier`, `incoming_number` и `incoming_date` — реквизиты первичного документа поставщика.",
  ],
  fields: [
    { name: "id", type: "string", title: "Идентификатор (uuid)" },
    { name: "number", type: "string", title: "Номер" },
    { name: "date", type: "date-time", title: "Дата" },
    { name: "posted", type: "boolean", title: "Проведён" },
    { name: "amount", type: "number", title: "Сумма документа" },
    { name: "currency", type: "object", title: "Валюта" },
    { name: "organization", type: "object", title: "Организация" },
    { name: "employee", type: "object", title: "Подотчётное лицо" },
    { name: "responsible", type: "string", title: "Ответственный" },
    { name: "purpose", type: "string", title: "Назначение аванса" },
    { name: "documents_count", type: "number", title: "Количество документов" },
    { name: "pages_count", type: "number", title: "Количество листов" },
    { name: "comment", type: "string", title: "Комментарий" },
  ],
  filters: [
    { name: "from", type: "date", title: "Начало периода по дате документа, включительно" },
    { name: "to", type: "date", title: "Конец периода по дате документа, включительно" },
    { name: "date", type: "date", title: "Дата документа: ровно один день" },
    { name: "number", type: "string", title: "Номер документа (подстрока)" },
    { name: "code", type: "string", title: "Старое имя number (номер документа, подстрока)" },
    { name: "amount", type: "number", title: "Точная сумма документа" },
    { name: "summ", type: "number", title: "Старое имя amount: точная сумма документа" },
    { name: "employee_id", type: "string", title: "Идентификатор подотчётного лица (uuid)" },
    { name: "employee", type: "string", title: "Подотчётное лицо: uuid или часть ФИО" },
    { name: "organization_id", type: "string", title: "Идентификатор организации (uuid)" },
    { name: "organization", type: "string", title: "Организация: uuid или часть наименования" },
    { name: "org", type: "string", title: "Старое имя organization: часть наименования организации" },
    { name: "responsible", type: "string", title: "Ответственный: uuid или часть полного имени" },
    { name: "posted", type: "boolean", title: "Только проведённые (true) или только непроведённые (false)" },
    { name: "approved", type: "boolean", title: "Старое имя posted: только проведённые (true) или только непроведённые (false)" },
    { name: "search", type: "string", title: "Поиск по номеру, назначению и комментарию" },
    { name: "q", type: "string", title: "Поиск по номеру, подотчётному лицу, организации и ответственному" },
  ],
  itemFields: [
    { name: "lines", type: "array", title: "Товары" },
  ],
  itemSample: {
    line: 1,
    material: MATERIAL,
    article: "DEMO-ART-01",
    characteristic: null,
    quantity: 1,
    unit: UNIT,
    price: 4500,
    amount: 4500,
    vat_rate: VAT_RATE,
    vat_amount: 750,
    supplier: SUPPLIER,
    incoming_number: "INV-778",
    incoming_date: "2026-12-08T00:00:00",
  },
  sample: {
    id: "b8c9d0e1-0000-4000-8000-000000000019",
    number: "AR-000019",
    date: "2026-12-09T00:00:00",
    posted: true,
    amount: 4500,
    currency: CURRENCY,
    organization: ORG,
    employee: EMPLOYEE,
    responsible: RESPONSIBLE,
    purpose: "Командировочные расходы (демо)",
    documents_count: 2,
    pages_count: 3,
    comment: "Демонстрационный авансовый отчёт",
  },
  write: {
    status: "schema-only",
    idempotency: "required",
    fields: [
      wf("date", "date-time", false, "Дата документа; по умолчанию — текущая дата"),
      wf("organization_id", "ref", true, "Организация, идентификатор (uuid)"),
      wf("employee_id", "ref", true, "Подотчётное лицо, идентификатор (uuid)"),
      wf("warehouse_id", "ref", false, "Склад, uuid; строки без склада получают его же"),
      wf("currency_id", "ref", false, "Валюта документа, uuid"),
      wf("project_id", "ref", false, "Проект или вид распределения по проектам, uuid"),
      wf("purpose", "string", false, "Назначение аванса"),
      wf("responsible_id", "ref", false, "Ответственный — пользователь, uuid"),
      wf("comment", "string", false, "Комментарий"),
      wf("posted", "boolean", false, "Проводить документ; по умолчанию true"),
      wf("lines", "array", true, "Товары: минимум одна строка"),
    ],
    lineFields: [
      wf("material_id", "ref", true, "Номенклатура, uuid"),
      wf("characteristic_id", "ref", false, "Характеристика номенклатуры, uuid"),
      wf("quantity", "number", true, "Количество, больше нуля"),
      wf("price", "number", false, "Цена"),
      wf("unit_id", "ref", false, "Единица измерения, uuid; по умолчанию — единица хранения остатков"),
      wf("coefficient", "number", false, "Коэффициент пересчёта, по умолчанию 1"),
      wf("supplier_id", "ref", false, "Поставщик товара, uuid"),
      wf("incoming_number", "string", false, "Номер входящего документа"),
      wf("incoming_date", "date-time", false, "Дата входящего документа"),
    ],
    sample: {
      date: "2026-12-09",
      organization_id: ORG.id,
      employee_id: EMPLOYEE.id,
      warehouse_id: WAREHOUSE.id,
      currency_id: CURRENCY.id,
      project_id: PROJECT.id,
      purpose: "Командировочные расходы (демо)",
      responsible_id: USER.id,
      comment: "Демонстрационный авансовый отчёт",
      posted: true,
      lines: [
        {
          material_id: MATERIAL.id,
          quantity: 1,
          price: 4500,
          unit_id: UNIT.id,
          coefficient: 1,
          supplier_id: SUPPLIER.id,
          incoming_number: "INV-778",
          incoming_date: "2026-12-08",
        },
      ],
    },
  },
};

const orgbankaccountsResource: Resource = {
  name: "orgbankaccounts",
  title: "Банковские счета организаций",
  pageTitle: "Получить банковские счета организаций",
  navTitle: "Банковские счета",
  slug: "methods/orgbankaccounts-get",
  order: 230,
  paging: "offset",
  limit: 50,
  maxLimit: 500,
  item: true,
  summary: [
    "Банковские счета организаций и контрагентов. Владелец счёта — либо организация, либо контрагент, поэтому в ответе два разных поля-ссылки, а фильтры `organization` и `contractor` разделены.",
    "Закрытый счёт остаётся в выборке: дата закрытия приходит в `closing_date`, а `null` означает, что счёт действует.",
  ],
  fields: [
    { name: "id", type: "string", title: "Идентификатор (uuid)" },
    { name: "code", type: "string", title: "Код" },
    { name: "name", type: "string", title: "Наименование" },
    { name: "owner", type: "object", title: "Владелец: организация или контрагент" },
    { name: "bank", type: "object", title: "Банк" },
    { name: "account_number", type: "string", title: "Номер счёта" },
    { name: "currency", type: "object", title: "Валюта" },
    { name: "purpose", type: "string", title: "Назначение счёта" },
    { name: "opening_date", type: "date", title: "Дата открытия" },
    { name: "closing_date", type: "date", title: "Дата закрытия" },
  ],
  filters: [
    { name: "search", type: "string", title: "Поиск по наименованию, коду и номеру счёта" },
    { name: "code", type: "string", title: "Код счёта (подстрока)" },
    { name: "name", type: "string", title: "Наименование (подстрока)" },
    { name: "account", type: "string", title: "Номер счёта (подстрока)" },
    { name: "bank", type: "string", title: "Банк: uuid или часть наименования" },
    { name: "currency", type: "string", title: "Валюта: uuid или часть наименования или кода" },
    { name: "org", type: "string", title: "Наименование владельца (подстрока)" },
    { name: "organization", type: "string", title: "Организация-владелец: uuid или часть наименования" },
    { name: "contractor", type: "string", title: "Контрагент-владелец: uuid или часть наименования или кода" },
    { name: "organization_id", type: "string", title: "Идентификатор организации-владельца (uuid)" },
    { name: "contractor_id", type: "string", title: "Идентификатор контрагента-владельца (uuid)" },
    { name: "bank_id", type: "string", title: "Идентификатор банка (uuid)" },
    { name: "currency_id", type: "string", title: "Идентификатор валюты (uuid)" },
    { name: "q", type: "string", title: "Поиск по наименованию, коду, номеру счёта, владельцу и банку" },
  ],
  sample: {
    id: BANK_ACCOUNT.id,
    code: "BNK-01",
    name: "Расчётный счёт (демо)",
    owner: ORG,
    bank: BANK,
    account_number: "40702810000000000007",
    currency: CURRENCY,
    purpose: "Основной расчётный счёт (демо)",
    opening_date: "2025-01-15T00:00:00",
    closing_date: null,
  },
  notes: [
    "Номер счёта в примере вымышленный. `account` ищет по номеру, `account_number` — только поле ответа, не фильтр.",
    "`owner` — либо организация, либо контрагент; различить их по одному `id` нельзя, используйте `organization_id` или `contractor_id`.",
  ],
};

const LINE_FIELDS: Field[] = [
  { name: "line", type: "number", title: "Номер строки" },
  { name: "material", type: "object", title: "Номенклатура" },
  { name: "article", type: "string", title: "Артикул" },
  { name: "characteristic", type: "object", title: "Характеристика номенклатуры" },
  { name: "quantity", type: "number", title: "Количество" },
  { name: "unit", type: "object", title: "Единица измерения" },
  { name: "coefficient", type: "number", title: "Коэффициент пересчёта" },
  { name: "price", type: "number", title: "Цена" },
  { name: "amount", type: "number", title: "Сумма" },
  { name: "vat_rate", type: "object", title: "Ставка НДС" },
  { name: "vat_amount", type: "number", title: "Сумма НДС" },
];

const lineSample = {
  line: 1,
  material: MATERIAL,
  article: "DEMO-ART-01",
  characteristic: null,
  quantity: 2,
  unit: UNIT,
  coefficient: 1,
  price: 62500,
  amount: 125000,
  vat_rate: VAT_RATE,
  vat_amount: 20833.33,
};

const ordersResource: Resource = {
  name: "orders",
  title: "Заказы покупателей",
  pageTitle: "Получить заказы покупателей",
  navTitle: "Заказы покупателей",
  slug: "methods/orders-get",
  order: 300,
  paging: "cursor",
  limit: 50,
  maxLimit: 500,
  item: true,
  linesName: "Товары",
  summary: [
    "Заказы покупателей: шапка документа вместе с товарами. В списке — только шапки, в карточке — ещё и строки `lines`.",
    "Это документ, поэтому у него есть `posted` и `amount`. Даты отгрузки и оплаты — плановые, их отсутствие приходит как `null`.",
  ],
  filterNotes: [
    "`from` и `to` считаются по дате документа; отдельного фильтра `date` у заказов нет — используйте `from` = `to` = нужный день.",
    "`contractor` — синоним `customer`; `code` — старое имя `number`; `approved` — старое имя `posted`.",
    "`search` ищет только по номеру и комментарию, `q` — по номеру, контрагенту, организации и ответственному.",
  ],
  fields: [
    { name: "id", type: "string", title: "Идентификатор (uuid)" },
    { name: "number", type: "string", title: "Номер" },
    { name: "date", type: "date-time", title: "Дата" },
    { name: "posted", type: "boolean", title: "Проведён" },
    { name: "amount", type: "number", title: "Сумма документа" },
    { name: "currency", type: "object", title: "Валюта" },
    { name: "customer", type: "object", title: "Контрагент" },
    { name: "inn", type: "string", title: "ИНН контрагента" },
    { name: "organization", type: "object", title: "Организация" },
    { name: "contract", type: "object", title: "Договор" },
    { name: "warehouse", type: "object", title: "Склад" },
    { name: "shipment_date", type: "date", title: "Дата отгрузки" },
    { name: "payment_date", type: "date", title: "Дата оплаты" },
    { name: "responsible", type: "string", title: "Ответственный" },
    { name: "comment", type: "string", title: "Комментарий" },
  ],
  filters: [
    { name: "from", type: "date", title: "Начало периода по дате документа, включительно" },
    { name: "to", type: "date", title: "Конец периода по дате документа, включительно" },
    { name: "number", type: "string", title: "Номер документа (подстрока)" },
    { name: "code", type: "string", title: "Старое имя number (номер документа, подстрока)" },
    { name: "customer_id", type: "string", title: "Идентификатор контрагента (uuid)" },
    { name: "customer", type: "string", title: "Контрагент: uuid или часть наименования или кода" },
    { name: "contractor", type: "string", title: "Синоним customer" },
    { name: "organization_id", type: "string", title: "Идентификатор организации (uuid)" },
    { name: "organization", type: "string", title: "Организация: uuid или часть наименования" },
    { name: "responsible", type: "string", title: "Ответственный: uuid или часть полного имени" },
    { name: "posted", type: "boolean", title: "Только проведённые (true) или только непроведённые (false)" },
    { name: "approved", type: "boolean", title: "Старое имя posted" },
    { name: "search", type: "string", title: "Поиск по номеру и комментарию" },
    { name: "q", type: "string", title: "Поиск по номеру, контрагенту, организации и ответственному" },
  ],
  lineFields: LINE_FIELDS,
  itemSample: lineSample,
  sample: {
    id: "a1b2c3d4-0000-4000-8000-000000000142",
    number: "SO-000142",
    date: "2026-12-14T00:00:00",
    posted: true,
    amount: 125000,
    currency: CURRENCY,
    customer: CUSTOMER,
    inn: DEMO_INN,
    organization: ORG,
    contract: CONTRACT,
    warehouse: WAREHOUSE,
    shipment_date: "2026-12-18T00:00:00",
    payment_date: null,
    responsible: RESPONSIBLE,
    comment: "Демонстрационный заказ покупателя",
  },
  write: {
    status: "schema-only",
    idempotency: "required",
    fields: [
      wf("date", "date-time", false, "Дата документа; по умолчанию — текущая дата"),
      wf("organization_id", "ref", true, "Организация, идентификатор (uuid)"),
      wf("customer_id", "ref", true, "Контрагент (покупатель), идентификатор (uuid)"),
      wf("contract_id", "ref", false, "Договор контрагента, uuid"),
      wf("currency_id", "ref", false, "Валюта документа, uuid"),
      wf("warehouse_id", "ref", false, "Склад или группа доступности складов, uuid"),
      wf("shipment_date", "date", false, "Дата отгрузки"),
      wf("payment_date", "date", false, "Дата оплаты"),
      wf("responsible_id", "ref", false, "Ответственный — пользователь, uuid"),
      wf("comment", "string", false, "Комментарий"),
      wf("posted", "boolean", false, "Проводить документ; по умолчанию true"),
      wf("lines", "array", true, "Товары: минимум одна строка"),
    ],
    lineFields: [
      wf("material_id", "ref", true, "Номенклатура, uuid"),
      wf("characteristic_id", "ref", false, "Характеристика номенклатуры, uuid"),
      wf("quantity", "number", true, "Количество, больше нуля"),
      wf("price", "number", false, "Цена"),
      wf("unit_id", "ref", false, "Единица измерения, uuid; по умолчанию — единица хранения остатков"),
      wf("coefficient", "number", false, "Коэффициент пересчёта, по умолчанию 1"),
    ],
    sample: {
      date: "2026-12-14",
      organization_id: ORG.id,
      customer_id: CUSTOMER.id,
      contract_id: CONTRACT.id,
      currency_id: CURRENCY.id,
      warehouse_id: WAREHOUSE.id,
      shipment_date: "2026-12-18",
      responsible_id: USER.id,
      comment: "Демонстрационный заказ покупателя",
      posted: true,
      lines: [
        {
          material_id: MATERIAL.id,
          quantity: 2,
          price: 62500,
          unit_id: UNIT.id,
          coefficient: 1,
        },
      ],
    },
  },
};

const sordersResource: Resource = {
  name: "sorders",
  title: "Заказы поставщикам",
  pageTitle: "Получить заказы поставщикам",
  navTitle: "Заказы поставщикам",
  slug: "methods/sorders-get",
  order: 400,
  paging: "cursor",
  limit: 50,
  maxLimit: 500,
  item: true,
  linesName: "Товары",
  summary: [
    "Заказы поставщикам — документы закупки. В ответе есть и реквизиты поставщика, и реквизиты его первичного документа: `supplier_number` и `supplier_date`.",
    "`operation` — вид операции заказа. `vat_included` показывает, входит ли НДС в сумму, а не ставку налога.",
  ],
  filterNotes: [
    "Период `from`/`to`/`date` считается по дате документа.",
    "`contractor` — синоним `supplier`; `summ` — старое имя `amount`; `approved` — старое имя `posted`; `org` — старое имя `organization`.",
    "`warehouse` принимает uuid или часть наименования или кода склада.",
  ],
  fields: [
    { name: "id", type: "string", title: "Идентификатор (uuid)" },
    { name: "number", type: "string", title: "Номер" },
    { name: "date", type: "date-time", title: "Дата" },
    { name: "posted", type: "boolean", title: "Проведён" },
    { name: "amount", type: "number", title: "Сумма документа" },
    { name: "currency", type: "object", title: "Валюта" },
    { name: "supplier", type: "object", title: "Поставщик" },
    { name: "inn", type: "string", title: "ИНН поставщика" },
    { name: "organization", type: "object", title: "Организация" },
    { name: "contract", type: "object", title: "Договор" },
    { name: "warehouse", type: "object", title: "Склад" },
    { name: "operation", type: "object", title: "Вид операции" },
    { name: "payment_date", type: "date", title: "Дата оплаты" },
    { name: "delivery_date", type: "date", title: "Дата поступления" },
    { name: "supplier_number", type: "string", title: "Номер по данным поставщика" },
    { name: "supplier_date", type: "date", title: "Дата по данным поставщика" },
    { name: "responsible", type: "string", title: "Ответственный" },
    { name: "comment", type: "string", title: "Комментарий" },
    { name: "vat_included", type: "boolean", title: "Сумма включает НДС" },
  ],
  filters: [
    { name: "from", type: "date", title: "Начало периода по дате документа, включительно" },
    { name: "to", type: "date", title: "Конец периода по дате документа, включительно" },
    { name: "date", type: "date", title: "Дата документа: ровно один день" },
    { name: "number", type: "string", title: "Номер документа (подстрока)" },
    { name: "code", type: "string", title: "Старое имя number (номер документа, подстрока)" },
    { name: "amount", type: "number", title: "Точная сумма документа" },
    { name: "summ", type: "number", title: "Старое имя amount" },
    { name: "supplier_id", type: "string", title: "Идентификатор поставщика (uuid)" },
    { name: "supplier", type: "string", title: "Поставщик: uuid или часть наименования или кода" },
    { name: "contractor", type: "string", title: "Синоним supplier" },
    { name: "organization_id", type: "string", title: "Идентификатор организации (uuid)" },
    { name: "organization", type: "string", title: "Организация: uuid или часть наименования" },
    { name: "org", type: "string", title: "Старое имя organization" },
    { name: "warehouse_id", type: "string", title: "Идентификатор склада (uuid)" },
    { name: "warehouse", type: "string", title: "Склад: uuid или часть наименования или кода" },
    { name: "responsible", type: "string", title: "Ответственный: uuid или часть полного имени" },
    { name: "posted", type: "boolean", title: "Только проведённые (true) или только непроведённые (false)" },
    { name: "approved", type: "boolean", title: "Старое имя posted" },
    { name: "search", type: "string", title: "Поиск по номеру и комментарию" },
    { name: "comment", type: "string", title: "Комментарий (подстрока)" },
    { name: "q", type: "string", title: "Поиск по номеру, поставщику, организации и ответственному" },
  ],
  lineFields: LINE_FIELDS,
  itemSample: {
    ...lineSample,
    price: 58000,
    amount: 116000,
    vat_amount: 19333.33,
  },
  sample: {
    id: "b2c3d4e5-0000-4000-8000-000000000058",
    number: "PO-000058",
    date: "2026-12-11T00:00:00",
    posted: true,
    amount: 116000,
    currency: CURRENCY,
    supplier: SUPPLIER,
    inn: DEMO_INN,
    organization: ORG,
    contract: CONTRACT,
    warehouse: WAREHOUSE,
    operation: ORDER_OPERATION,
    payment_date: "2026-12-20T00:00:00",
    delivery_date: "2026-12-16T00:00:00",
    supplier_number: "SUP-5512",
    supplier_date: "2026-12-10T00:00:00",
    responsible: RESPONSIBLE,
    comment: "Демонстрационный заказ поставщику",
    vat_included: true,
  },
  write: {
    status: "schema-only",
    idempotency: "required",
    fields: [
      wf("date", "date-time", false, "Дата документа; по умолчанию — текущая дата"),
      wf("organization_id", "ref", true, "Организация, идентификатор (uuid)"),
      wf("supplier_id", "ref", true, "Поставщик, идентификатор (uuid)"),
      wf("contract_id", "ref", false, "Договор контрагента, uuid"),
      wf("currency_id", "ref", false, "Валюта документа, uuid"),
      wf("warehouse_id", "ref", false, "Склад, uuid"),
      wf("payment_date", "date", false, "Дата оплаты"),
      wf("delivery_date", "date", false, "Дата поступления"),
      wf("supplier_number", "string", false, "Номер по данным поставщика"),
      wf("supplier_date", "date", false, "Дата по данным поставщика"),
      wf("responsible_id", "ref", false, "Ответственный — пользователь, uuid"),
      wf("comment", "string", false, "Комментарий"),
      wf("vat_included", "boolean", false, "Сумма включает НДС"),
      wf("posted", "boolean", false, "Проводить документ; по умолчанию true"),
      wf("lines", "array", true, "Товары: минимум одна строка"),
    ],
    lineFields: [
      wf("material_id", "ref", true, "Номенклатура, uuid"),
      wf("characteristic_id", "ref", false, "Характеристика номенклатуры, uuid"),
      wf("quantity", "number", true, "Количество, больше нуля"),
      wf("price", "number", false, "Цена"),
      wf("unit_id", "ref", false, "Единица измерения, uuid; по умолчанию — единица хранения остатков"),
      wf("coefficient", "number", false, "Коэффициент пересчёта, по умолчанию 1"),
    ],
    sample: {
      date: "2026-12-11",
      organization_id: ORG.id,
      supplier_id: SUPPLIER.id,
      contract_id: CONTRACT.id,
      currency_id: CURRENCY.id,
      warehouse_id: WAREHOUSE.id,
      payment_date: "2026-12-20",
      delivery_date: "2026-12-16",
      supplier_number: "SUP-5512",
      supplier_date: "2026-12-10",
      responsible_id: USER.id,
      comment: "Демонстрационный заказ поставщику",
      vat_included: true,
      posted: true,
      lines: [
        {
          material_id: MATERIAL.id,
          quantity: 2,
          price: 58000,
          unit_id: UNIT.id,
          coefficient: 1,
        },
      ],
    },
  },
};

const suppliersResource: Resource = {
  name: "suppliers",
  title: "Поставщики",
  pageTitle: "Получить поставщиков",
  navTitle: "Поставщики",
  slug: "methods/suppliers-get",
  order: 401,
  paging: "offset",
  limit: 50,
  maxLimit: 500,
  item: true,
  linesName: "Договоры",
  summary: [
    "Контрагенты с признаком «Поставщик». По умолчанию ресурс возвращает только поставщиков, остальных контрагентов нужно просить явно.",
    "В карточке дополнительно приходят договоры: `id`, наименование, номер, дата, организация, вид, валюта и комментарий.",
  ],
  filterNotes: [
    "`supplier` по умолчанию `true`. `supplier=false` вернёт контрагентов без этого признака — это не то же самое, что «только покупатели».",
    "`customer` фильтрует по признаку «Покупатель» независимо от `supplier`.",
    "`is_folder` по умолчанию не задан, поэтому в выборку попадают и группы, и элементы. `is_folder=false` оставляет только контрагентов.",
    "`country` принимает uuid или часть наименования; `parent` — uuid или часть наименования или кода группы.",
  ],
  fields: [
    { name: "id", type: "string", title: "Идентификатор (uuid)" },
    { name: "code", type: "string", title: "Код" },
    { name: "name", type: "string", title: "Краткое наименование" },
    { name: "full_name", type: "string", title: "Полное наименование" },
    { name: "inn", type: "string", title: "ИНН" },
    { name: "kpp", type: "string", title: "КПП" },
    { name: "ogrn", type: "string", title: "ОГРН" },
    { name: "legal_entity", type: "object", title: "Юридическое или физическое лицо" },
    { name: "country", type: "object", title: "Страна регистрации" },
    { name: "region", type: "object", title: "Регион" },
    { name: "is_supplier", type: "boolean", title: "Признак «Поставщик»" },
    { name: "is_customer", type: "boolean", title: "Признак «Покупатель»" },
    { name: "comment", type: "string", title: "Комментарий" },
    { name: "is_folder", type: "boolean", title: "Признак группы" },
    { name: "parent", type: "object", title: "Родительская группа" },
  ],
  filters: [
    { name: "search", type: "string", title: "Поиск по наименованию, полному наименованию и ИНН" },
    { name: "name", type: "string", title: "Наименование (подстрока)" },
    { name: "inn", type: "string", title: "ИНН (подстрока)" },
    { name: "supplier", type: "boolean", title: "Признак «Поставщик»; по умолчанию true" },
    { name: "customer", type: "boolean", title: "Признак «Покупатель»" },
    { name: "country", type: "string", title: "Страна регистрации: uuid или часть наименования" },
    { name: "country_id", type: "string", title: "Идентификатор страны (uuid)" },
    { name: "is_folder", type: "boolean", title: "Только группы (true) или только контрагенты (false)" },
    { name: "parent", type: "string", title: "Родительская группа: uuid или часть наименования или кода" },
    { name: "parent_id", type: "string", title: "Идентификатор родительской группы (uuid)" },
    { name: "q", type: "string", title: "Поиск по наименованию, полному наименованию и ИНН" },
  ],
  itemFields: [{ name: "contracts", type: "array", title: "Договоры" }],
  itemSample: {
    id: CONTRACT.id,
    name: CONTRACT.name,
    number: "7",
    date: "2026-01-12T00:00:00",
    organization: ORG,
    type: CONTRACT_TYPE,
    currency: CURRENCY,
    comment: "Демонстрационный договор",
  },
  sample: {
    id: SUPPLIER.id,
    code: "SUP-001",
    name: "ООО «Демо-Снаб»",
    full_name: "Общество с ограниченной ответственностью «Демо-Снаб»",
    inn: DEMO_INN,
    kpp: "000000000",
    ogrn: "0000000000000",
    legal_entity: LEGAL_ENTITY,
    country: COUNTRY,
    region: REGION,
    is_supplier: true,
    is_customer: false,
    comment: "Демонстрационный поставщик",
    is_folder: false,
    parent: null,
  },
};

const mordersResource: Resource = {
  name: "morders",
  title: "Заказы на производство",
  pageTitle: "Получить заказы на производство",
  navTitle: "Заказы на производство",
  slug: "methods/morders-get",
  order: 500,
  paging: "cursor",
  limit: 50,
  maxLimit: 500,
  item: true,
  linesName: "Продукция",
  summary: [
    "Заказы на производство: что и в каком количестве нужно выпустить. В списке — шапки, в карточке — ещё и строки `lines` с продукцией.",
    "Это единственный документ, у которого в этом контракте работает создание: `POST /v1/morders`. Остальные документы пока отвечают `404`.",
  ],
  filterNotes: [
    "Период `from`/`to`/`date` считается по дате документа.",
    "`search` ищет по номеру и комментарию, `q` — по номеру, организации и ответственному; `comment` — только по комментарию.",
    "`org` и `approved` — старые имена `organization` и `posted`.",
  ],
  fields: [
    { name: "id", type: "string", title: "Идентификатор (uuid)" },
    { name: "number", type: "string", title: "Номер" },
    { name: "date", type: "date-time", title: "Дата" },
    { name: "posted", type: "boolean", title: "Проведён" },
    { name: "organization", type: "object", title: "Организация" },
    { name: "department", type: "object", title: "Подразделение" },
    { name: "executor", type: "object", title: "Исполнитель" },
    { name: "planned_date", type: "date", title: "Дата исполнения" },
    { name: "start_date", type: "date", title: "Дата запуска" },
    { name: "customer_order", type: "object", title: "Заказ покупателя" },
    { name: "responsible", type: "string", title: "Ответственный" },
    { name: "comment", type: "string", title: "Комментарий" },
  ],
  filters: [
    { name: "from", type: "date", title: "Начало периода по дате документа, включительно" },
    { name: "to", type: "date", title: "Конец периода по дате документа, включительно" },
    { name: "date", type: "date", title: "Дата документа: ровно один день" },
    { name: "number", type: "string", title: "Номер документа (подстрока)" },
    { name: "code", type: "string", title: "Старое имя number" },
    { name: "organization_id", type: "string", title: "Идентификатор организации (uuid)" },
    { name: "organization", type: "string", title: "Организация: uuid или часть наименования" },
    { name: "org", type: "string", title: "Старое имя organization" },
    { name: "responsible", type: "string", title: "Ответственный: uuid или часть полного имени" },
    { name: "posted", type: "boolean", title: "Только проведённые (true) или только непроведённые (false)" },
    { name: "approved", type: "boolean", title: "Старое имя posted" },
    { name: "search", type: "string", title: "Поиск по номеру и комментарию" },
    { name: "comment", type: "string", title: "Комментарий (подстрока)" },
    { name: "q", type: "string", title: "Поиск по номеру, организации и ответственному" },
  ],
  lineFields: [
    { name: "line", type: "number", title: "Номер строки" },
    { name: "material", type: "object", title: "Номенклатура" },
    { name: "article", type: "string", title: "Артикул" },
    { name: "characteristic", type: "object", title: "Характеристика номенклатуры" },
    { name: "quantity", type: "number", title: "Количество" },
    { name: "unit", type: "object", title: "Единица измерения" },
    { name: "coefficient", type: "number", title: "Коэффициент пересчёта" },
    { name: "specification", type: "object", title: "Спецификация" },
    { name: "order", type: "object", title: "Заказ покупателя" },
  ],
  itemSample: {
    line: 1,
    material: MATERIAL,
    article: "DEMO-ART-01",
    characteristic: null,
    quantity: 10,
    unit: UNIT,
    coefficient: 1,
    specification: { id: "c9d0e1f2-0000-4000-8000-000000000012", name: "Спецификация DEMO-0001 (демо)" },
    order: { id: "a1b2c3d4-0000-4000-8000-000000000142", name: "SO-000142" },
  },
  sample: {
    id: "c3d4e5f6-0000-4000-8000-000000000037",
    number: "MO-000037",
    date: "2026-12-15T00:00:00",
    posted: true,
    organization: ORG,
    department: WORKSHOP,
    executor: EMPLOYEE,
    planned_date: "2026-12-25T00:00:00",
    start_date: "2026-12-16T00:00:00",
    customer_order: { id: "a1b2c3d4-0000-4000-8000-000000000142", name: "SO-000142" },
    responsible: RESPONSIBLE,
    comment: "Демонстрационный заказ на производство",
  },
  notes: [
    "`posted` и `posting_refused` в ответе на создание описывают результат записи: документ может быть создан, но не проведён.",
  ],
  write: {
    status: "ready",
    idempotency: "optional",
    fields: [
      wf("date", "date-time", false, "Дата документа; по умолчанию — текущая дата"),
      wf("organization_id", "ref", true, "Организация, идентификатор (uuid)"),
      wf("department_id", "ref", true, "Подразделение основного или вспомогательного производства, uuid"),
      wf("planned_date", "date", false, "Дата исполнения"),
      wf("start_date", "date", false, "Дата запуска"),
      wf("customer_order_id", "ref", false, "Заказ покупателя, uuid"),
      wf("executor_id", "ref", false, "Исполнитель — физическое лицо, uuid"),
      wf("responsible_id", "ref", false, "Ответственный — пользователь, uuid"),
      wf("comment", "string", false, "Комментарий"),
      wf("posted", "boolean", false, "Проводить документ; по умолчанию true"),
      wf("lines", "array", true, "Продукция: минимум одна строка"),
    ],
    lineFields: [
      wf("material_id", "ref", true, "Номенклатура, uuid"),
      wf("quantity", "number", true, "Количество, больше нуля"),
      wf("characteristic_id", "ref", false, "Характеристика номенклатуры, uuid"),
      wf("unit_id", "ref", false, "Единица измерения, uuid; по умолчанию — единица хранения остатков"),
      wf("coefficient", "number", false, "Коэффициент пересчёта, по умолчанию 1"),
      wf("specification_id", "ref", false, "Спецификация, uuid"),
    ],
    sample: {
      date: "2026-12-15",
      organization_id: ORG.id,
      department_id: WORKSHOP.id,
      planned_date: "2026-12-25",
      start_date: "2026-12-16",
      customer_order_id: "a1b2c3d4-0000-4000-8000-000000000142",
      executor_id: EMPLOYEE.id,
      responsible_id: USER.id,
      comment: "Демонстрационный заказ на производство",
      posted: true,
      lines: [
        {
          material_id: MATERIAL.id,
          quantity: 10,
          unit_id: UNIT.id,
          coefficient: 1,
          specification_id: "c9d0e1f2-0000-4000-8000-000000000012",
        },
      ],
    },
    notes: [
      "Все ссылки в теле — только uuid. Название вместо uuid даёт `400 validation-error`.",
      "`Idempotency-Key` необязателен, но повтор с тем же ключом вернёт сохранённый ответ (`meta.replayed = true`) и не создаст второй документ. Ключ длиннее 200 символов — `400 invalid-idempotency-key`.",
      "Ошибки строк адресуются как `lines[0].material_id`: в `errors[].field` есть индекс строки.",
      "Если проведение отклонено, документ всё равно создан: ответ `201`, `posted = false`, причина — в `posting_refused_reason`.",
    ],
  },
};

const specificationsResource: Resource = {
  name: "specifications",
  title: "Спецификации номенклатуры",
  pageTitle: "Получить спецификации номенклатуры",
  navTitle: "Спецификации",
  slug: "methods/specifications-get",
  order: 501,
  paging: "offset",
  limit: 50,
  maxLimit: 500,
  item: true,
  linesName: "Исходные комплектующие",
  summary: [
    "Спецификации номенклатуры: из чего и в каком количестве собирается изделие. В списке — шапки, в карточке — ещё и строки `lines` («Исходные комплектующие»).",
    "`active` — отдельный признак спецификации, а не признак пометки удаления. Неактивные спецификации остаются в выборке, пока их не отфильтруют.",
  ],
  filterNotes: [
    "`material` ищет по коду или наименованию комплектующего в строках, `ngroup` — по номенклатурной группе комплектующего.",
    "`month` работает только вместе с `year`: без года это `400 invalid-parameter`.",
    "`kind` принимает имя значения перечисления видов спецификаций; неизвестное имя — `400 invalid-parameter` с `errors[].field = \"kind\"`.",
    "`is_folder` по умолчанию не задан: в выборку попадают и группы, и спецификации.",
  ],
  fields: [
    { name: "id", type: "string", title: "Идентификатор (uuid)" },
    { name: "code", type: "string", title: "Код" },
    { name: "name", type: "string", title: "Наименование" },
    { name: "state", type: "object", title: "Состояние" },
    { name: "approval_date", type: "date", title: "Дата утверждения" },
    { name: "kind", type: "object", title: "Вид спецификации" },
    { name: "active", type: "boolean", title: "Активная" },
    { name: "version", type: "string", title: "Код версии" },
    { name: "purpose", type: "object", title: "Назначение" },
    { name: "responsible", type: "string", title: "Ответственный" },
    { name: "comment", type: "string", title: "Комментарий" },
    { name: "is_folder", type: "boolean", title: "Признак группы" },
    { name: "parent", type: "object", title: "Родительская группа" },
  ],
  filters: [
    { name: "search", type: "string", title: "Поиск по наименованию и коду" },
    { name: "code", type: "string", title: "Код спецификации (подстрока)" },
    { name: "name", type: "string", title: "Наименование (подстрока)" },
    { name: "material", type: "string", title: "Код или наименование комплектующего (подстрока)" },
    { name: "ngroup", type: "string", title: "Номенклатурная группа комплектующего (подстрока)" },
    { name: "year", type: "number", title: "Год плановой поставки по этапам" },
    { name: "month", type: "number", title: "Месяц плановой поставки; только вместе с year" },
    { name: "active", type: "boolean", title: "Только активные (true) или только неактивные (false)" },
    { name: "kind", type: "string", title: "Вид спецификации: имя значения перечисления" },
    { name: "is_folder", type: "boolean", title: "Только группы (true) или только спецификации (false)" },
    { name: "parent", type: "string", title: "Родительская группа: uuid или часть наименования или кода" },
    { name: "parent_id", type: "string", title: "Идентификатор родительской группы (uuid)" },
    { name: "responsible", type: "string", title: "Ответственный: uuid или часть полного имени" },
    { name: "q", type: "string", title: "Поиск по наименованию, коду и ответственному" },
  ],
  lineFields: [
    { name: "line", type: "number", title: "Номер строки" },
    { name: "material", type: "object", title: "Номенклатура" },
    { name: "characteristic", type: "object", title: "Характеристика номенклатуры" },
    { name: "quantity", type: "number", title: "Количество" },
    { name: "unit", type: "object", title: "Единица измерения" },
    { name: "price", type: "number", title: "Цена" },
    { name: "amount", type: "number", title: "Сумма" },
    { name: "cost_article", type: "object", title: "Статья затрат" },
  ],
  itemSample: {
    line: 1,
    material: MATERIAL,
    characteristic: null,
    quantity: 4,
    unit: UNIT,
    price: 1500,
    amount: 6000,
    cost_article: COST_ACCOUNT,
  },
  sample: {
    id: "c9d0e1f2-0000-4000-8000-000000000012",
    code: "SP-000012",
    name: "Спецификация DEMO-0001 (демо)",
    state: { id: null, name: "Действует" },
    approval_date: "2026-11-30T00:00:00",
    kind: { id: null, name: "Основная" },
    active: true,
    version: "1",
    purpose: SPEC_PURPOSE,
    responsible: RESPONSIBLE,
    comment: "Демонстрационная спецификация",
    is_folder: false,
    parent: null,
  },
  notes: [
    "`state` и `kind` — значения перечислений. В ответе у них есть `name`, а `id` может быть `null`; в фильтре `kind` передаётся имя значения, не uuid.",
  ],
};

const receiptsResource: Resource = {
  name: "receipts",
  title: "Поступления товаров и услуг",
  pageTitle: "Получить поступления товаров и услуг",
  navTitle: "Поступления товаров и услуг",
  slug: "methods/receipts-get",
  order: 600,
  paging: "cursor",
  limit: 50,
  maxLimit: 500,
  item: true,
  linesName: "Товары",
  summary: [
    "Поступления товаров и услуг: документ приёмки от поставщика. В списке — шапки, в карточке — ещё и строки `lines`.",
    "`incoming_number` и `incoming_date` — реквизиты документа поставщика, а не документа 1С; они могут быть пустыми.",
  ],
  filterNotes: [
    "Период `from`/`to`/`date` считается по дате документа.",
    "`contractor` — синоним `supplier`; `summ` — старое имя `amount`; `approved` — старое имя `posted`; `org` — старое имя `organization`.",
    "`warehouse` принимает uuid или часть наименования или кода склада.",
  ],
  fields: [
    { name: "id", type: "string", title: "Идентификатор (uuid)" },
    { name: "number", type: "string", title: "Номер" },
    { name: "date", type: "date-time", title: "Дата" },
    { name: "posted", type: "boolean", title: "Проведён" },
    { name: "amount", type: "number", title: "Сумма документа" },
    { name: "currency", type: "object", title: "Валюта" },
    { name: "supplier", type: "object", title: "Поставщик" },
    { name: "inn", type: "string", title: "ИНН поставщика" },
    { name: "organization", type: "object", title: "Организация" },
    { name: "contract", type: "object", title: "Договор" },
    { name: "warehouse", type: "object", title: "Склад" },
    { name: "incoming_number", type: "string", title: "Номер входящего документа" },
    { name: "incoming_date", type: "date", title: "Дата входящего документа" },
    { name: "responsible", type: "string", title: "Ответственный" },
    { name: "comment", type: "string", title: "Комментарий" },
  ],
  filters: [
    { name: "from", type: "date", title: "Начало периода по дате документа, включительно" },
    { name: "to", type: "date", title: "Конец периода по дате документа, включительно" },
    { name: "date", type: "date", title: "Дата документа: ровно один день" },
    { name: "number", type: "string", title: "Номер документа (подстрока)" },
    { name: "code", type: "string", title: "Старое имя number" },
    { name: "amount", type: "number", title: "Точная сумма документа" },
    { name: "summ", type: "number", title: "Старое имя amount" },
    { name: "supplier_id", type: "string", title: "Идентификатор поставщика (uuid)" },
    { name: "supplier", type: "string", title: "Поставщик: uuid или часть наименования или кода" },
    { name: "contractor", type: "string", title: "Синоним supplier" },
    { name: "organization_id", type: "string", title: "Идентификатор организации (uuid)" },
    { name: "organization", type: "string", title: "Организация: uuid или часть наименования" },
    { name: "org", type: "string", title: "Старое имя organization" },
    { name: "warehouse_id", type: "string", title: "Идентификатор склада (uuid)" },
    { name: "warehouse", type: "string", title: "Склад: uuid или часть наименования или кода" },
    { name: "responsible", type: "string", title: "Ответственный: uuid или часть полного имени" },
    { name: "posted", type: "boolean", title: "Только проведённые (true) или только непроведённые (false)" },
    { name: "approved", type: "boolean", title: "Старое имя posted" },
    { name: "search", type: "string", title: "Поиск по номеру и комментарию" },
    { name: "q", type: "string", title: "Поиск по номеру, поставщику, организации и ответственному" },
  ],
  lineFields: LINE_FIELDS,
  itemSample: {
    ...lineSample,
    quantity: 5,
    price: 4500,
    amount: 22500,
    vat_amount: 3750,
  },
  sample: {
    id: "d4e5f6a7-0000-4000-8000-000000000091",
    number: "RC-000091",
    date: "2026-12-16T00:00:00",
    posted: true,
    amount: 22500,
    currency: CURRENCY,
    supplier: SUPPLIER,
    inn: DEMO_INN,
    organization: ORG,
    contract: CONTRACT,
    warehouse: WAREHOUSE,
    incoming_number: "INV-778",
    incoming_date: "2026-12-15T00:00:00",
    responsible: RESPONSIBLE,
    comment: "Демонстрационное поступление",
  },
  write: {
    status: "schema-only",
    idempotency: "required",
    fields: [
      wf("date", "date-time", false, "Дата документа; по умолчанию — текущая дата"),
      wf("organization_id", "ref", true, "Организация, идентификатор (uuid)"),
      wf("supplier_id", "ref", true, "Поставщик, идентификатор (uuid)"),
      wf("contract_id", "ref", false, "Договор контрагента, uuid"),
      wf("currency_id", "ref", false, "Валюта документа, uuid"),
      wf("warehouse_id", "ref", false, "Склад, uuid; строки без склада получают его же"),
      wf("incoming_number", "string", false, "Номер входящего документа"),
      wf("incoming_date", "date-time", false, "Дата входящего документа"),
      wf("responsible_id", "ref", false, "Ответственный — пользователь, uuid"),
      wf("comment", "string", false, "Комментарий"),
      wf("posted", "boolean", false, "Проводить документ; по умолчанию true"),
      wf("lines", "array", true, "Товары: минимум одна строка"),
    ],
    lineFields: [
      wf("material_id", "ref", true, "Номенклатура, uuid"),
      wf("characteristic_id", "ref", false, "Характеристика номенклатуры, uuid"),
      wf("quantity", "number", true, "Количество, больше нуля"),
      wf("price", "number", false, "Цена"),
      wf("unit_id", "ref", false, "Единица измерения, uuid; по умолчанию — единица хранения остатков"),
      wf("coefficient", "number", false, "Коэффициент пересчёта, по умолчанию 1"),
    ],
    sample: {
      date: "2026-12-16",
      organization_id: ORG.id,
      supplier_id: SUPPLIER.id,
      contract_id: CONTRACT.id,
      currency_id: CURRENCY.id,
      warehouse_id: WAREHOUSE.id,
      incoming_number: "INV-778",
      incoming_date: "2026-12-15",
      responsible_id: USER.id,
      comment: "Демонстрационное поступление",
      posted: true,
      lines: [
        {
          material_id: MATERIAL.id,
          quantity: 5,
          price: 4500,
          unit_id: UNIT.id,
          coefficient: 1,
        },
      ],
    },
  },
};

const materialsResource: Resource = {
  name: "materials",
  title: "Материалы",
  pageTitle: "Получить номенклатуру",
  navTitle: "Номенклатура",
  slug: "methods/materials-get",
  order: 601,
  paging: "offset",
  limit: 50,
  maxLimit: 500,
  item: true,
  linesName: "Подчинённые элементы",
  summary: [
    "Справочник номенклатуры: товары, услуги, наборы и группы. `name` — краткое наименование, `full_name` — полное.",
    "Группы возвращаются вместе с элементами, пока явно не передан `is_folder=false`. В карточке группы дополнительно есть `children`.",
  ],
  filterNotes: [
    "`kind` принимает uuid или часть наименования вида номенклатуры, `kind_id` — только uuid.",
    "`is_service=true` оставляет услуги, `false` — товары. `is_folder=true` оставляет группы, `false` — элементы.",
    "`q` ищет по наименованию, артикулу и коду — то же, что `search`.",
  ],
  fields: [
    { name: "id", type: "string", title: "Идентификатор (uuid)" },
    { name: "code", type: "string", title: "Код" },
    { name: "article", type: "string", title: "Артикул" },
    { name: "name", type: "string", title: "Краткое наименование" },
    { name: "full_name", type: "string", title: "Полное наименование" },
    { name: "kind", type: "object", title: "Вид номенклатуры" },
    { name: "unit", type: "object", title: "Базовая единица измерения" },
    { name: "vat_rate", type: "object", title: "Ставка НДС" },
    { name: "is_service", type: "boolean", title: "Признак услуги" },
    { name: "is_set", type: "boolean", title: "Признак набора" },
    { name: "is_weight", type: "boolean", title: "Признак весового товара" },
    { name: "weight_coefficient", type: "number", title: "Коэффициент вхождения" },
    { name: "main_supplier", type: "object", title: "Основной поставщик" },
    { name: "manufacturer", type: "object", title: "Производитель" },
    { name: "country", type: "object", title: "Страна происхождения" },
    { name: "comment", type: "string", title: "Комментарий" },
    { name: "is_folder", type: "boolean", title: "Признак группы" },
    { name: "parent", type: "object", title: "Родительская группа" },
  ],
  filters: [
    { name: "search", type: "string", title: "Поиск по наименованию, артикулу и коду" },
    { name: "code", type: "string", title: "Код (подстрока)" },
    { name: "name", type: "string", title: "Наименование (подстрока)" },
    { name: "article", type: "string", title: "Артикул (подстрока)" },
    { name: "kind", type: "string", title: "Вид номенклатуры: uuid или часть наименования" },
    { name: "kind_id", type: "string", title: "Идентификатор вида номенклатуры (uuid)" },
    { name: "ngroup", type: "string", title: "Номенклатурная группа (подстрока)" },
    { name: "group", type: "string", title: "Наименование родительской группы (подстрока)" },
    { name: "is_service", type: "boolean", title: "Только услуги (true) или только товары (false)" },
    { name: "is_folder", type: "boolean", title: "Только группы (true) или только элементы (false)" },
    { name: "parent", type: "string", title: "Родительская группа: uuid или часть наименования или кода" },
    { name: "parent_id", type: "string", title: "Идентификатор родительской группы (uuid)" },
    { name: "q", type: "string", title: "Поиск по наименованию, артикулу и коду" },
  ],
  itemFields: [{ name: "children", type: "array", title: "Подчинённые элементы" }],
  itemSample: {
    id: "aaaaaaaa-bbbb-4ccc-8ddd-aaaaaaaaaa20",
    name: "Подгруппа (демо)",
    code: "DEMO-GRP",
    is_folder: true,
  },
  sample: {
    id: MATERIAL.id,
    code: "DEMO-0001",
    article: "DEMO-ART-01",
    name: "Изделие демонстрационное",
    full_name: "Изделие демонстрационное, базовое",
    kind: KIND_MATERIAL,
    unit: UNIT,
    vat_rate: VAT_RATE,
    is_service: false,
    is_set: false,
    is_weight: false,
    weight_coefficient: 1,
    main_supplier: SUPPLIER,
    manufacturer: null,
    country: COUNTRY,
    comment: "Демонстрационная номенклатура",
    is_folder: false,
    parent: PARENT_MATERIAL,
  },
};

const warehousesResource: Resource = {
  name: "warehouses",
  title: "Склады",
  pageTitle: "Получить склады",
  navTitle: "Склады",
  slug: "methods/warehouses-get",
  order: 602,
  paging: "offset",
  limit: 50,
  maxLimit: 500,
  item: true,
  linesName: "Подчинённые элементы",
  summary: [
    "Справочник складов. Группы складов возвращаются вместе со складами, пока не передан `is_folder=false`.",
    "В карточке группы есть `children` — подчинённые склады и группы с кодом и признаком группы.",
  ],
  filterNotes: [
    "`group` — устаревший синоним `is_folder`; оба параметра булевы.",
    "`warehouse_type` ищет по части наименования вида склада; отдельного `warehouse_type_id` в контракте нет.",
  ],
  fields: [
    { name: "id", type: "string", title: "Идентификатор (uuid)" },
    { name: "code", type: "string", title: "Код" },
    { name: "name", type: "string", title: "Наименование" },
    { name: "warehouse_type", type: "object", title: "Вид склада" },
    { name: "department", type: "object", title: "Подразделение" },
    { name: "section_number", type: "number", title: "Номер секции" },
    { name: "retail_price_type", type: "object", title: "Тип цен розничной торговли" },
    { name: "comment", type: "string", title: "Комментарий" },
    { name: "is_folder", type: "boolean", title: "Признак группы" },
    { name: "parent", type: "object", title: "Родительская группа" },
  ],
  filters: [
    { name: "search", type: "string", title: "Поиск по наименованию и коду" },
    { name: "code", type: "string", title: "Код склада (подстрока)" },
    { name: "name", type: "string", title: "Наименование (подстрока)" },
    { name: "warehouse_type", type: "string", title: "Вид склада (подстрока)" },
    { name: "is_folder", type: "boolean", title: "Только группы (true) или только склады (false)" },
    { name: "group", type: "boolean", title: "Устаревший синоним is_folder" },
    { name: "parent", type: "string", title: "Родительская группа: uuid или часть наименования или кода" },
    { name: "parent_id", type: "string", title: "Идентификатор родительской группы (uuid)" },
    { name: "q", type: "string", title: "Поиск по наименованию и коду" },
  ],
  itemFields: [{ name: "children", type: "array", title: "Подчинённые элементы" }],
  itemSample: {
    id: "44444444-4444-4444-8444-444444444446",
    name: "Склад цеха (демо)",
    code: "WH-02",
    is_folder: false,
  },
  sample: {
    id: WAREHOUSE.id,
    code: "WH-01",
    name: "Склад основной (демо)",
    warehouse_type: WAREHOUSE_TYPE,
    department: DEPARTMENT,
    section_number: 1,
    retail_price_type: null,
    comment: "Демонстрационный склад",
    is_folder: false,
    parent: null,
  },
};

const balancesResource: Resource = {
  name: "balances",
  title: "Товары на складах",
  pageTitle: "Получить остатки товаров",
  navTitle: "Остатки товаров",
  slug: "methods/balances-get",
  order: 603,
  paging: "offset",
  limit: 100,
  maxLimit: 1000,
  item: false,
  summary: [
    "Остатки товаров на складах на дату среза: одна строка — одна номенклатура на одном складе.",
    "По умолчанию строки с нулевым остатком не показываются; `full=true` добавляет номенклатуру с нулём через левое соединение.",
  ],
  filterNotes: [
    "`date` — дата среза; по умолчанию сегодня. Дата в строке ответа повторяет именно эту дату.",
    "`material` принимает uuid или часть наименования, артикула или кода; `code`, `name` и `article` — только подстроки.",
    "`warehouse` принимает uuid или часть наименования или кода; `q` ищет только по номенклатуре — наименованию, артикулу и коду.",
  ],
  fields: [
    { name: "date", type: "date", title: "Дата среза остатков" },
    { name: "material", type: "object", title: "Номенклатура" },
    { name: "code", type: "string", title: "Код номенклатуры" },
    { name: "article", type: "string", title: "Артикул" },
    { name: "unit", type: "object", title: "Базовая единица измерения" },
    { name: "kind", type: "object", title: "Вид номенклатуры" },
    { name: "ngroup", type: "object", title: "Номенклатурная группа" },
    { name: "warehouse", type: "object", title: "Склад" },
    { name: "quantity", type: "number", title: "Остаток" },
  ],
  filters: [
    { name: "date", type: "date", title: "Дата среза остатков; по умолчанию сегодня" },
    { name: "code", type: "string", title: "Код номенклатуры (подстрока)" },
    { name: "name", type: "string", title: "Наименование номенклатуры (подстрока)" },
    { name: "article", type: "string", title: "Артикул (подстрока)" },
    { name: "warehouse", type: "string", title: "Склад: uuid или часть наименования или кода" },
    { name: "warehouse_id", type: "string", title: "Идентификатор склада (uuid)" },
    { name: "material", type: "string", title: "Номенклатура: uuid или часть наименования, артикула или кода" },
    { name: "material_id", type: "string", title: "Идентификатор номенклатуры (uuid)" },
    { name: "full", type: "boolean", title: "Показывать номенклатуру с нулевыми остатками" },
    { name: "q", type: "string", title: "Поиск по наименованию, артикулу и коду номенклатуры" },
  ],
  sample: {
    date: "2026-12-24T00:00:00",
    material: MATERIAL,
    code: "DEMO-0001",
    article: "DEMO-ART-01",
    unit: UNIT,
    kind: KIND_MATERIAL,
    ngroup: NGROUP,
    warehouse: WAREHOUSE,
    quantity: 25,
  },
  notes: [
    "Строки упорядочены по наименованию номенклатуры, затем по ссылке и складу. Порядок стабилен между страницами, но не по количеству.",
  ],
};

const transfersResource: Resource = {
  name: "transfers",
  title: "Перемещения товаров",
  pageTitle: "Получить перемещения товаров",
  navTitle: "Перемещения товаров",
  slug: "methods/transfers-get",
  order: 604,
  paging: "cursor",
  limit: 50,
  maxLimit: 500,
  item: true,
  linesName: "Товары",
  summary: [
    "Перемещения товаров между складами. В шапке — оба склада, в карточке — ещё и строки `lines`.",
    "Строка перемещения содержит цену, но не содержит суммы: в документе нет суммовой части, только количество и цена.",
  ],
  filterNotes: [
    "`sender` и `receiver` принимают uuid или часть наименования или кода склада; `sender_id` и `receiver_id` — только uuid.",
    "Период `from`/`to`/`date` считается по дате документа; `org` и `approved` — старые имена.",
  ],
  fields: [
    { name: "id", type: "string", title: "Идентификатор (uuid)" },
    { name: "number", type: "string", title: "Номер" },
    { name: "date", type: "date-time", title: "Дата" },
    { name: "posted", type: "boolean", title: "Проведён" },
    { name: "organization", type: "object", title: "Организация" },
    { name: "sender_warehouse", type: "object", title: "Склад-отправитель" },
    { name: "receiver_warehouse", type: "object", title: "Склад-получатель" },
    { name: "responsible", type: "string", title: "Ответственный" },
    { name: "comment", type: "string", title: "Комментарий" },
  ],
  filters: [
    { name: "from", type: "date", title: "Начало периода по дате документа, включительно" },
    { name: "to", type: "date", title: "Конец периода по дате документа, включительно" },
    { name: "date", type: "date", title: "Дата документа: ровно один день" },
    { name: "number", type: "string", title: "Номер документа (подстрока)" },
    { name: "code", type: "string", title: "Старое имя number" },
    { name: "sender_id", type: "string", title: "Идентификатор склада-отправителя (uuid)" },
    { name: "sender", type: "string", title: "Склад-отправитель: uuid или часть наименования или кода" },
    { name: "receiver_id", type: "string", title: "Идентификатор склада-получателя (uuid)" },
    { name: "receiver", type: "string", title: "Склад-получатель: uuid или часть наименования или кода" },
    { name: "organization_id", type: "string", title: "Идентификатор организации (uuid)" },
    { name: "organization", type: "string", title: "Организация: uuid или часть наименования" },
    { name: "org", type: "string", title: "Старое имя organization" },
    { name: "responsible", type: "string", title: "Ответственный: uuid или часть полного имени" },
    { name: "posted", type: "boolean", title: "Только проведённые (true) или только непроведённые (false)" },
    { name: "approved", type: "boolean", title: "Старое имя posted" },
    { name: "search", type: "string", title: "Поиск по номеру и комментарию" },
    { name: "q", type: "string", title: "Поиск по номеру, складам, организации и ответственному" },
  ],
  lineFields: [
    { name: "line", type: "number", title: "Номер строки" },
    { name: "material", type: "object", title: "Номенклатура" },
    { name: "article", type: "string", title: "Артикул" },
    { name: "characteristic", type: "object", title: "Характеристика номенклатуры" },
    { name: "quantity", type: "number", title: "Количество" },
    { name: "unit", type: "object", title: "Единица измерения" },
    { name: "coefficient", type: "number", title: "Коэффициент пересчёта" },
    { name: "price", type: "number", title: "Цена" },
  ],
  itemSample: {
    line: 1,
    material: MATERIAL,
    article: "DEMO-ART-01",
    characteristic: null,
    quantity: 3,
    unit: UNIT,
    coefficient: 1,
    price: 62500,
  },
  sample: {
    id: "e5f6a7b8-0000-4000-8000-000000000024",
    number: "TR-000024",
    date: "2026-12-17T00:00:00",
    posted: true,
    organization: ORG,
    sender_warehouse: WAREHOUSE,
    receiver_warehouse: SHOP_WAREHOUSE,
    responsible: RESPONSIBLE,
    comment: "Демонстрационное перемещение",
  },
  write: {
    status: "schema-only",
    idempotency: "required",
    fields: [
      wf("date", "date-time", false, "Дата документа; по умолчанию — текущая дата"),
      wf("organization_id", "ref", true, "Организация, идентификатор (uuid)"),
      wf("sender_warehouse_id", "ref", true, "Склад-отправитель, uuid"),
      wf("receiver_warehouse_id", "ref", true, "Склад-получатель, uuid"),
      wf("responsible_id", "ref", false, "Ответственный — пользователь, uuid"),
      wf("comment", "string", false, "Комментарий"),
      wf("posted", "boolean", false, "Проводить документ; по умолчанию true"),
      wf("lines", "array", true, "Товары: минимум одна строка"),
    ],
    lineFields: [
      wf("material_id", "ref", true, "Номенклатура, uuid"),
      wf("characteristic_id", "ref", false, "Характеристика номенклатуры, uuid"),
      wf("quantity", "number", true, "Количество, больше нуля"),
      wf("unit_id", "ref", false, "Единица измерения, uuid; по умолчанию — единица хранения остатков"),
      wf("coefficient", "number", false, "Коэффициент пересчёта, по умолчанию 1"),
    ],
    sample: {
      date: "2026-12-17",
      organization_id: ORG.id,
      sender_warehouse_id: WAREHOUSE.id,
      receiver_warehouse_id: SHOP_WAREHOUSE.id,
      responsible_id: USER.id,
      comment: "Демонстрационное перемещение",
      posted: true,
      lines: [
        {
          material_id: MATERIAL.id,
          quantity: 3,
          unit_id: UNIT.id,
          coefficient: 1,
        },
      ],
    },
  },
};

const stockbalancesResource: Resource = {
  name: "stockbalances",
  title: "Ведомость по партиям на складах",
  pageTitle: "Получить стоимость остатков товаров",
  navTitle: "Стоимость остатков",
  slug: "methods/stockbalances-get",
  order: 605,
  paging: "offset",
  limit: 100,
  maxLimit: 1000,
  item: false,
  summary: [
    "Стоимость остатков по партиям на складах на дату среза.",
    "Строка ответа — итог **по складу**, а не по номенклатуре: количество и стоимость суммируются по всем партиям склада. Детализация до товара — в ресурсе «Остатки товаров».",
  ],
  filterNotes: [
    "`date` — дата среза; по умолчанию сегодня.",
    "`code`, `name`, `material` и `material_id` сужают набор номенклатуры **до** суммирования, но строка всё равно остаётся складом.",
    "`full=true` показывает склады с нулевой стоимостью; по умолчанию такие строки скрыты.",
    "`q` ищет только по наименованию склада; `warehouse` — uuid или часть наименования или кода.",
  ],
  fields: [
    { name: "date", type: "date", title: "Дата среза остатков" },
    { name: "warehouse", type: "object", title: "Склад" },
    { name: "quantity", type: "number", title: "Количество остатка" },
    { name: "amount", type: "number", title: "Стоимость остатка" },
  ],
  filters: [
    { name: "date", type: "date", title: "Дата среза остатков; по умолчанию сегодня" },
    { name: "warehouse", type: "string", title: "Склад: uuid или часть наименования или кода" },
    { name: "warehouse_id", type: "string", title: "Идентификатор склада (uuid)" },
    { name: "code", type: "string", title: "Код номенклатуры (подстрока)" },
    { name: "name", type: "string", title: "Наименование номенклатуры (подстрока)" },
    { name: "material", type: "string", title: "Номенклатура: uuid или часть наименования, артикула или кода" },
    { name: "material_id", type: "string", title: "Идентификатор номенклатуры (uuid)" },
    { name: "full", type: "boolean", title: "Показывать склады с нулевой стоимостью" },
    { name: "q", type: "string", title: "Поиск по наименованию склада" },
  ],
  sample: {
    date: "2026-12-24T00:00:00",
    warehouse: WAREHOUSE,
    quantity: 1250,
    amount: 875000,
  },
  notes: [
    "Строки упорядочены по складу. `quantity` — сумма количеств партий, `amount` — сумма стоимостей партий.",
  ],
};

const demandsResource: Resource = {
  name: "demands",
  title: "Требования-накладные",
  pageTitle: "Получить требования-накладные",
  navTitle: "Требования-накладные",
  slug: "methods/demands-get",
  order: 606,
  paging: "cursor",
  limit: 50,
  maxLimit: 500,
  item: true,
  linesName: "Материалы",
  summary: [
    "Требования-накладные: отпуск материалов со склада. В карточке строки `lines` содержат счета учёта и затрат.",
    "В шапке нет суммы: документ количественный, стоимостные реквизиты есть только в строках как ссылки на счета.",
  ],
  filterNotes: [
    "Период `from`/`to`/`date` считается по дате документа; `org` и `approved` — старые имена.",
    "`warehouse` принимает uuid или часть наименования или кода склада.",
  ],
  fields: [
    { name: "id", type: "string", title: "Идентификатор (uuid)" },
    { name: "number", type: "string", title: "Номер" },
    { name: "date", type: "date-time", title: "Дата" },
    { name: "posted", type: "boolean", title: "Проведён" },
    { name: "organization", type: "object", title: "Организация" },
    { name: "warehouse", type: "object", title: "Склад" },
    { name: "responsible", type: "string", title: "Ответственный" },
    { name: "comment", type: "string", title: "Комментарий" },
  ],
  filters: [
    { name: "from", type: "date", title: "Начало периода по дате документа, включительно" },
    { name: "to", type: "date", title: "Конец периода по дате документа, включительно" },
    { name: "date", type: "date", title: "Дата документа: ровно один день" },
    { name: "number", type: "string", title: "Номер документа (подстрока)" },
    { name: "code", type: "string", title: "Старое имя number" },
    { name: "organization_id", type: "string", title: "Идентификатор организации (uuid)" },
    { name: "organization", type: "string", title: "Организация: uuid или часть наименования" },
    { name: "org", type: "string", title: "Старое имя organization" },
    { name: "warehouse_id", type: "string", title: "Идентификатор склада (uuid)" },
    { name: "warehouse", type: "string", title: "Склад: uuid или часть наименования или кода" },
    { name: "responsible", type: "string", title: "Ответственный: uuid или часть полного имени" },
    { name: "posted", type: "boolean", title: "Только проведённые (true) или только непроведённые (false)" },
    { name: "approved", type: "boolean", title: "Старое имя posted" },
    { name: "search", type: "string", title: "Поиск по номеру и комментарию" },
    { name: "q", type: "string", title: "Поиск по номеру, организации, складу и ответственному" },
  ],
  lineFields: [
    { name: "line", type: "number", title: "Номер строки" },
    { name: "material", type: "object", title: "Номенклатура" },
    { name: "article", type: "string", title: "Артикул" },
    { name: "characteristic", type: "object", title: "Характеристика номенклатуры" },
    { name: "quantity", type: "number", title: "Количество" },
    { name: "unit", type: "object", title: "Единица измерения" },
    { name: "coefficient", type: "number", title: "Коэффициент пересчёта" },
    { name: "account", type: "object", title: "Счёт учёта" },
    { name: "cost_account", type: "object", title: "Счёт затрат" },
  ],
  itemSample: {
    line: 1,
    material: MATERIAL,
    article: "DEMO-ART-01",
    characteristic: null,
    quantity: 5,
    unit: UNIT,
    coefficient: 1,
    account: { id: "aaaaaaaa-bbbb-4ccc-8ddd-aaaaaaaaaa30", name: "10.01 Сырьё и материалы" },
    cost_account: COST_ACCOUNT,
  },
  sample: {
    id: "f6a7b8c9-0000-4000-8000-000000000033",
    number: "DM-000033",
    date: "2026-12-18T00:00:00",
    posted: true,
    organization: ORG,
    warehouse: WAREHOUSE,
    responsible: RESPONSIBLE,
    comment: "Демонстрационное требование-накладная",
  },
  write: {
    status: "schema-only",
    idempotency: "required",
    fields: [
      wf("date", "date-time", false, "Дата документа; по умолчанию — текущая дата"),
      wf("organization_id", "ref", true, "Организация, идентификатор (uuid)"),
      wf("warehouse_id", "ref", true, "Склад, uuid"),
      wf("responsible_id", "ref", false, "Ответственный — пользователь, uuid"),
      wf("comment", "string", false, "Комментарий"),
      wf("posted", "boolean", false, "Проводить документ; по умолчанию true"),
      wf("lines", "array", true, "Материалы: минимум одна строка"),
    ],
    lineFields: [
      wf("material_id", "ref", true, "Номенклатура, uuid"),
      wf("characteristic_id", "ref", false, "Характеристика номенклатуры, uuid"),
      wf("quantity", "number", true, "Количество, больше нуля"),
      wf("unit_id", "ref", false, "Единица измерения, uuid; по умолчанию — единица хранения остатков"),
      wf("coefficient", "number", false, "Коэффициент пересчёта, по умолчанию 1"),
    ],
    sample: {
      date: "2026-12-18",
      organization_id: ORG.id,
      warehouse_id: WAREHOUSE.id,
      responsible_id: USER.id,
      comment: "Демонстрационное требование-накладная",
      posted: true,
      lines: [
        {
          material_id: MATERIAL.id,
          quantity: 5,
          unit_id: UNIT.id,
          coefficient: 1,
        },
      ],
    },
  },
};

const usersResource: Resource = {
  name: "users",
  title: "Пользователи информационной базы",
  pageTitle: "Пользователи информационной базы",
  navTitle: "Пользователи",
  slug: "methods/users",
  order: 120,
  paging: "offset",
  limit: 50,
  maxLimit: 500,
  item: true,
  summary: [
    "Учётные записи информационной базы: чтение, создание, изменение и удаление. Пароли в ответ не попадают.",
    "Это единственный ресурс с полноценным CRUD в текущем контракте: `GET`, `POST`, `PATCH`, `DELETE`. Список на проверенном стенде доступен только администратору и может отвечать `403`.",
  ],
  filterNotes: [
    "`role` принимает имя роли; сравнение с ролями пользователя точное.",
    "`show_in_list` — булев фильтр по признаку «Показывать в списке выбора».",
    "`search` и `q` ищут по имени и полному имени без учёта регистра; `name` — подстрока имени пользователя.",
  ],
  fields: [
    { name: "id", type: "string", title: "Уникальный идентификатор (uuid)" },
    { name: "name", type: "string", title: "Имя пользователя (логин)" },
    { name: "full_name", type: "string", title: "Полное имя" },
    { name: "auth_standard", type: "boolean", title: "Аутентификация 1С:Предприятие (логин и пароль)" },
    { name: "auth_os", type: "boolean", title: "Аутентификация операционной системы" },
    { name: "os_user", type: "string", title: "Пользователь операционной системы" },
    { name: "show_in_list", type: "boolean", title: "Показывать в списке выбора" },
    { name: "change_password_denied", type: "boolean", title: "Запрещено изменять пароль" },
    { name: "launch_mode", type: "string", title: "Режим запуска клиента" },
    { name: "roles", type: "array", title: "Роли пользователя (имена ролей)" },
    { name: "language", type: "string", title: "Язык" },
    { name: "main_interface", type: "string", title: "Основной интерфейс" },
  ],
  filters: [
    { name: "search", type: "string", title: "Поиск по имени и полному имени" },
    { name: "name", type: "string", title: "Имя пользователя (подстрока)" },
    { name: "role", type: "string", title: "Только пользователи с этой ролью" },
    { name: "show_in_list", type: "boolean", title: "Только показываемые в списке выбора" },
    { name: "q", type: "string", title: "Поиск по имени и полному имени (общий для всех списков)" },
  ],
  sample: {
    id: USER.id,
    name: "demo_api",
    full_name: "Демо-Пользователь API",
    auth_standard: true,
    auth_os: false,
    os_user: "",
    show_in_list: true,
    change_password_denied: false,
    launch_mode: "Авто",
    roles: ["API_Чтение"],
    language: "Русский",
    main_interface: "",
  },
  notes: [
    "Карточку можно запросить по uuid или по имени: `GET /v1/users/demo_api` и `GET /v1/users/5f6a7b8c-...0009` возвращают одного и того же пользователя.",
    "`name` задаётся только при создании; в `PATCH` он игнорируется. Неизвестные поля тела молча игнорируются.",
    "`password: \"\"` очищает пароль; непустое значение задаёт новый.",
  ],
  write: {
    status: "ready",
    idempotency: "none",
    fields: [
      wf("name", "string", true, "Имя пользователя (логин); только при создании"),
      wf("full_name", "string", false, "Полное имя"),
      wf("password", "string", false, "Пароль; пустая строка очищает пароль"),
      wf("auth_standard", "boolean", false, "Аутентификация 1С:Предприятие"),
      wf("auth_os", "boolean", false, "Аутентификация операционной системы"),
      wf("os_user", "string", false, "Пользователь операционной системы"),
      wf("show_in_list", "boolean", false, "Показывать в списке выбора"),
      wf("change_password_denied", "boolean", false, "Запрещено изменять пароль"),
      wf("launch_mode", "string", false, "Режим запуска: Авто, УправляемоеПриложение или ОбычноеПриложение"),
      wf("roles", "array", false, "Роли: массив имён или строка с именами через запятую; заменяет набор ролей"),
      wf("language", "string", false, "Язык из метаданных конфигурации"),
      wf("main_interface", "string", false, "Основной интерфейс из метаданных конфигурации"),
    ],
    sample: {
      name: "demo_api",
      full_name: "Демо-Пользователь API",
      password: "DemoPass2026!",
      auth_standard: true,
      auth_os: false,
      show_in_list: true,
      change_password_denied: false,
      launch_mode: "Авто",
      roles: ["API_Чтение"],
      language: "Русский",
    },
  },
};

// ---------------------------------------------------------------------------
// Сборка страниц методов
// ---------------------------------------------------------------------------

const SAMPLE_QUERY: Record<string, string> = {
  cashflows: "from=2026-01-01&to=2026-12-24",
  payments: "number=PR-000045",
  advancedreports: "number=AR-000019",
  orgbankaccounts: `organization_id=${ORG.id}`,
  orders: "number=SO-000142",
  sorders: "number=PO-000058",
  suppliers: "inn=0000000000",
  morders: "number=MO-000037",
  specifications: "code=SP-000012",
  receipts: "number=RC-000091",
  materials: "search=DEMO-0001",
  warehouses: "code=WH-01",
  balances: `material=DEMO-0001&warehouse_id=${WAREHOUSE.id}`,
  transfers: "number=TR-000024",
  stockbalances: `warehouse_id=${WAREHOUSE.id}`,
  demands: "number=DM-000033",
  users: "search=demo_api",
};

/** Документы, у которых объявлена запись. */
function hasWrite(r: Resource): boolean {
  return r.write !== undefined;
}

function listAllow(r: Resource): string {
  return hasWrite(r) ? "GET, POST, HEAD, OPTIONS" : "GET, HEAD, OPTIONS";
}

function itemAllow(r: Resource): string {
  if (r.name === "morders") {
    return "GET, HEAD, OPTIONS";
  }
  return hasWrite(r) ? "GET, PATCH, DELETE, HEAD, OPTIONS" : "GET, HEAD, OPTIONS";
}

function addressSection(r: Resource): string {
  const rows: string[][] = [["`GET`", c(`/v1/${r.name}`), "Список"]];
  if (hasWrite(r)) {
    rows.push([
      "`POST`",
      c(`/v1/${r.name}`),
      r.write!.status === "ready"
        ? "Создание"
        : "Создание — объявлено, но не подключено",
    ]);
  }
  if (r.item) {
    rows.push(["`GET`", c(`/v1/${r.name}/{id}`), "Карточка"]);
    if (hasWrite(r) && r.name !== "morders") {
      rows.push([
        "`PATCH`",
        c(`/v1/${r.name}/{id}`),
        r.name === "users"
          ? "Изменение"
          : "Изменение — объявлено, но не подключено",
      ]);
      rows.push([
        "`DELETE`",
        c(`/v1/${r.name}/{id}`),
        r.name === "users"
          ? "Удаление"
          : "Удаление — объявлено, но не подключено",
      ]);
    }
  }

  return md(
    "## Адреса",
    "",
    table(["Метод", "Путь", "Назначение"], rows),
    "",
    `Список: ${c(listAllow(r))}.`,
    r.item ? `Карточка: ${c(itemAllow(r))}.` : "Карточки у ресурса нет.",
    "",
    "`OPTIONS` отвечает `204` без тела и заголовком `Allow` с фактическим набором методов. Любой другой метод на этом же адресе — `405` и тот же `Allow`; тела бизнес-данных в ответе не будет.",
  );
}

function authSection(r: Resource): string {
  const lines = [
    "## Авторизация и заголовки",
    "",
    AUTH_NOTE,
    "",
    "- `Authorization: Basic <base64(логин:пароль)>` — обязателен.",
    "- `X-Request-Id` — необязательный идентификатор запроса; вернётся в ответе и в `meta.request_id`.",
    "- `Accept: application/json` — необязателен, но избавляет от сюрпризов на промежуточных прокси.",
  ];

  if (hasWrite(r)) {
    lines.push(
      '- `Content-Type: application/json; charset=utf-8` — обязателен для `POST` и `PATCH`.',
    );
  }
  if (r.write?.idempotency === "required") {
    lines.push(
      "- `Idempotency-Key` — обязателен по контракту записи: повтор с тем же ключом не создаёт второй документ.",
    );
  }
  if (r.write?.idempotency === "optional") {
    lines.push(
      "- `Idempotency-Key` — необязателен. С ключом повтор возвращает сохранённый ответ и не создаёт второй документ; без ключа повтор создаст новый.",
    );
  }
  if (r.write?.idempotency === "none") {
    lines.push(
      "- `Idempotency-Key` не поддерживается: заголовок игнорируется, повтор создаёт новую запись.",
    );
  }

  lines.push("", RESPONSE_HEADERS_NOTE);
  return lines.join("\n");
}

function pagingSection(r: Resource): string {
  const rows = [
    [
      "`limit`",
      "`number`",
      `Сколько записей вернуть. По умолчанию ${r.limit}, максимум ${r.maxLimit}.`,
    ],
    r.paging === "cursor"
      ? [
          "`cursor`",
          "`string`",
          "Непрозрачный курсор следующей страницы. Берите значение из `meta.next_cursor` предыдущего ответа.",
        ]
      : [
          "`offset`",
          "`number`",
          "Сколько записей пропустить. По умолчанию 0, отрицательное значение — `400`.",
        ],
    [
      "`fields`",
      "`string`",
      `Список полей через запятую, например ${c(r.fields.slice(0, 3).map((field) => field.name).join(","))}. Неизвестное имя — ${c("400 unknown-field")}.`,
    ],
  ];

  return md(
    "## Параметры списка",
    "",
    table(["Параметр", "Тип", "Описание"], rows),
    "",
    r.paging === "cursor"
      ? "Ресурс листается курсором: передавайте `meta.next_cursor` в `cursor`, пока `meta.has_more = true`. `offset` принимается, но на курсорную выборку не влияет."
      : "Ресурс листается смещением: увеличивайте `offset` на `meta.count`, пока `meta.has_more = true`. `cursor` принимается, но на такую выборку не влияет.",
    "",
    PAGING_NOTE,
    "",
    "`fields` — проекция ответа, а не фильтр: в объекте остаются только перечисленные поля. Ссылки при этом остаются объектами `{id, name}` целиком.",
  );
}

function filtersSection(r: Resource): string {
  const rows = r.filters.map((filter) => [
    c(filter.name),
    typeLabel(filter.type),
    filter.title,
  ]);

  const lines = [
    "## Фильтры",
    "",
    table(["Параметр", "Тип", "Что фильтрует"], rows),
    "",
    "Все фильтры необязательны и комбинируются через `И`: передавайте только те, что нужны. Неизвестное имя параметра — `400 unknown-parameter`, а не молчаливое игнорирование.",
  ];

  if (r.filterNotes?.length) {
    lines.push("", ...r.filterNotes.map((note) => "- " + note));
  }

  return lines.join("\n");
}

function resourceMeta(r: Resource): Record<string, unknown> {
  if (r.name === "cashflows") {
    return {
      ...offsetMeta(1, 1),
      period: { from: "2026-01-01T00:00:00", to: "2026-12-24T23:59:59" },
      totals: {
        opening_balance: 500000,
        income: 120000,
        outcome: 95000,
        closing_balance: 525000,
      },
    };
  }
  return r.paging === "cursor" ? cursorMeta(1, 1) : offsetMeta(1, 1);
}

function cardMeta(r: Resource): Record<string, unknown> {
  // У пользователей карточка отдаёт курсорную метаинформацию, хотя список листается смещением.
  return r.paging === "cursor" || r.name === "users" ? cursorMeta(1, 1) : offsetMeta(1, 1);
}

function responseSection(r: Resource): string {
  const lines = [
    "## Ответ",
    "",
    json({ data: [r.sample], meta: resourceMeta(r) }),
    "",
    "Ответ списка — конверт `data` + `meta`; `data` здесь сокращён до одной строки, `meta` — до одной страницы. " +
      ENVELOPE_NOTE,
  ];

  if (r.notes?.length) {
    lines.push("", ...r.notes.map((note) => "- " + note));
  }

  const extra: Field[] = [...(r.itemFields ?? [])];
  if (r.lineFields) {
    extra.unshift({
      name: "lines",
      type: "array",
      title: r.linesName ?? "Строки документа",
    });
  }

  const rows = [...r.fields, ...extra].map((field) => [
    c(field.name),
    typeLabel(field.type),
    field.title,
  ]);

  lines.push(
    "",
    r.item
      ? "## Поля списка и карточки"
      : "## Поля строки",
    "",
    table(["Поле", "Тип", "Описание"], rows),
    "",
    FORMAT_NOTE,
  );

  if (r.fieldNotes?.length) {
    lines.push("", ...r.fieldNotes.map((note) => "- " + note));
  }

  return lines.join("\n");
}

function linesSection(r: Resource): string | null {
  if (!r.item) {
    return null;
  }

  const sample: Record<string, unknown> = {
    ...r.sample,
  };

  if (r.lineFields) {
    sample.lines = [r.itemSample ?? {}];
  } else if (r.itemFields?.length) {
    for (const field of r.itemFields) {
      sample[field.name] = [r.itemSample ?? {}];
    }
  }

  const lines = [
    "## Карточка",
    "",
    `Идентификатор в пути — uuid. Не-uuid даёт ${c("400 invalid-parameter")}, несуществующий uuid — ${c("404 not-found")}.`,
    "",
    curl({ path: `/${r.name}/{id}` }).replace(
      `/${r.name}/{id}`,
      `/${r.name}/${String(r.sample.id)}`,
    ),
    "",
    json({ data: sample, meta: cardMeta(r) }),
  ];

  if (r.lineFields) {
    lines.push(
      "",
      `### Строки (${r.linesName ?? "строки"})`,
      "",
      table(
        ["Поле", "Тип", "Описание"],
        r.lineFields.map((field) => [c(field.name), typeLabel(field.type), field.title]),
      ),
    );
  }

  if (r.itemFields?.length) {
    lines.push(
      "",
      "### Дополнительные поля карточки",
      "",
      table(
        ["Поле", "Тип", "Описание"],
        r.itemFields.map((field) => [c(field.name), typeLabel(field.type), field.title]),
      ),
    );
  }

  if (r.name === "users") {
    lines.push(
      "",
      "Карточку можно запросить и по имени пользователя: `GET /v1/users/demo_api`. Это единственный ресурс, где путь принимает не только uuid.",
    );
  }

  return lines.join("\n");
}

function codesSection(r: Resource): string {
  const rows: string[][] = [
    ["`200`", "Список или карточка прочитаны", "`data` + `meta`"],
  ];

  if (r.write?.status === "ready") {
    rows.push(["`201`", "Документ или пользователь создан", "`data` + `meta`"]);
  }
  if (r.name === "users") {
    rows.push(["`200`", "Пользователь изменён или удалён", "`data` + `meta`"]);
  }
  rows.push(["`204`", "`OPTIONS`", "Тела нет, есть `Allow`"]);
  rows.push([
    "`400`",
    "Некорректный параметр, фильтр, курсор или тело",
    "`application/problem+json`, `errors[]`",
  ]);

  if (r.name === "users") {
    rows.push(["`409`", "Пользователь с таким именем уже есть", "`application/problem+json`"]);
  }

  rows.push(["`401`", "Нет или неверные учётные данные", "Тело зависит от точки входа"]);
  if (r.name === "users") {
    rows.push([
      "`403`",
      "Учётная запись без прав на пользователей",
      "`application/problem+json`",
    ]);
  }
  rows.push([
    "`404`",
    r.write?.status === "schema-only"
      ? "Карточка не найдена или маршрут записи не подключён"
      : "Карточка не найдена",
    "`application/problem+json`",
  ]);
  rows.push(["`405`", "Метод не поддерживается адресом", "`application/problem+json` + `Allow`"]);
  rows.push(["`500`", "Внутренняя ошибка 1С", "`application/problem+json`"]);

  const lines = [
    "## Коды ответов",
    "",
    table(["Код", "Когда", "Тело"], rows),
    "",
    "`401` может прийти не от 1С, а от веб-сервера перед ней: на проверенном стенде тело такого ответа пустое. Ориентируйтесь на код, а не на JSON.",
    "",
    "`405` всегда несёт заголовок `Allow` — по нему видно, какие методы у адреса есть на самом деле. `HEAD` возвращает те же заголовки, что `GET`, но без тела.",
  ];

  if (r.write?.status === "schema-only") {
    lines.push(
      "",
      "`POST`, `PATCH` и `DELETE` объявлены в реестре и потому попадают в `Allow` и OpenAPI, но обработчик в проверенной сборке не подключён: такие запросы отвечают `404 not-found` с `detail` вида «Маршрут «" +
        r.name +
        ".create» не зарегистрирован». Это не ошибка клиента и не признак неверного тела.",
    );
  }

  return lines.join("\n");
}

function errorSection(r: Resource): string {
  const body = {
    type: "https://api.avgst.ru/problems/invalid-parameter",
    title: "Некорректный параметр",
    status: 400,
    detail: "Параметр limit должен быть положительным числом",
    request_id: META_TAIL.request_id,
    took_ms: 2,
    errors: [
      {
        field: "limit",
        detail: "Параметр limit должен быть положительным числом",
      },
    ],
  };

  const lines = [
    "## Ошибки",
    "",
    `Ошибка — ${c("application/problem+json")} по RFC 9457. Пример — ${c("GET /v1/" + r.name + "?limit=0")}:`,
    "",
    json(body),
    "",
    "`type` — ссылка на описание класса проблемы, `title` — короткая формулировка, `detail` — что именно не так. `errors[]` появляется, когда ошибка относится к конкретным полям: `field` называет поле параметра или тела, `detail` повторяет причину. У `unknown-parameter` массива `errors[]` нет — имя параметра есть только в `detail`.",
  ];

  if (r.write?.status === "ready" && r.name === "morders") {
    lines.push(
      "",
      "Ошибка проверки тела — `400 validation-error`, `title` «Данные не прошли проверку», `detail` «Полей с ошибками: N. Подробности — в errors.». Поля строк адресуются с индексом: `lines[0].material_id`.",
    );
  }

  return lines.join("\n");
}

function writeFieldsTable(fields: WriteField[]): string {
  return table(
    ["Поле", "Тип", "Обязательное", "Описание"],
    fields.map((field) => [
      c(field.name),
      typeLabel(field.type),
      field.required ? "да" : "нет",
      field.title,
    ]),
  );
}

function buildWriteSection(r: Resource): string | null {
  const write = r.write;
  if (!write) {
    return null;
  }

  if (write.status === "schema-only") {
    return md(
      "## Запись: контракт без обработчика",
      "",
      `> В проверенной сборке ${c("POST /v1/" + r.name)} не работает: маршрут объявлен в реестре, ` +
        "попадает в `Allow` и OpenAPI, но обработчик не подключён и отвечает `404 not-found`. " +
        "Ниже — контракт `СхемаЗаписи()` из конфигурации. Это описание тела, которое примет маршрут, когда его подключат, а не обещание, что запрос уже проходит.",
      "",
      "### Тело создания",
      "",
      writeFieldsTable(write.fields),
      "",
      `Обязателен заголовок ${c("Content-Type: application/json; charset=utf-8")}. ` +
        "По контракту также нужен `Idempotency-Key`: повтор с тем же ключом не должен создавать второй документ. Длина ключа — не больше 200 символов.",
      write.lineFields?.length
        ? md(
            "",
            `### Строки (${r.linesName ?? "строки"})`,
            "",
            writeFieldsTable(write.lineFields),
            "",
            "В теле строки — массив `lines`; минимум одна строка.",
          )
        : "",
      "",
      "### Пример тела",
      "",
      json(write.sample),
      "",
      "### Чего в контракте нет",
      "",
      "- `PATCH` и `DELETE` карточки тоже объявлены, но не подключены: ответ — `404 not-found`.",
      "- Формат успешного ответа здесь не описан: обработчика нет, а придумывать тело ответа нельзя. Когда маршрут подключат, ответ будет в обычном конверте `data` + `meta`.",
      "- Неизвестное поле тела проверка не пропустит: `400 validation-error` с `errors[].field`, как у работающих методов записи.",
      "",
      `Проверить, подключён ли маршрут именно на вашем контуре, можно через ${c("GET /v1/meta")}: в поле \`methods\` ресурса будет \`POST\`, но наличие метода в описании ещё не значит, что обработчик есть. Надёжнее — один пробный запрос.`,
    );
  }

  if (r.name === "users") {
    return md(
      "## Создание",
      "",
      `Создание пользователя: ${c("POST /v1/users")}. Ответ — ${c("201")} и представление пользователя в конверте.`,
      "",
      writeFieldsTable(write.fields),
      "",
      "`name` — логин, по нему пользователь входит в базу. Занятое имя — `409 conflict`. Пароль в ответ не попадает.",
      "",
      curl({ method: "POST", path: "/users", body: write.sample }),
      "",
      json({
        data: r.sample,
        meta: cardMeta(r),
      }),
      "",
      "## Изменение",
      "",
      `Изменение: ${c("PATCH /v1/users/{id}")}. В пути — uuid или имя пользователя. Тело — те же поля, кроме \`name\`: имя при изменении игнорируется. Неизвестные поля тела молча игнорируются, а не дают ошибку.`,
      "",
      "`password: \"\"` очищает пароль; непустая строка задаёт новый. `roles` принимает массив имён или строку с именами через запятую и заменяет набор ролей целиком, а не дополняет его.",
      "",
      curl({
        method: "PATCH",
        path: `/users/${USER.id}`,
        body: {
          full_name: "Демо-Пользователь API (изменён)",
          roles: ["API_Чтение"],
          show_in_list: true,
        },
      }),
      "",
      json({
        data: { ...r.sample, full_name: "Демо-Пользователь API (изменён)" },
        meta: cardMeta(r),
      }),
      "",
      "## Удаление",
      "",
      `Удаление: ${c("DELETE /v1/users/{id}")}. Пользователь удаляется, а не помечается: повторное удаление того же uuid даёт \`404 not-found\`.`,
      "",
      curl({ method: "DELETE", path: `/users/${USER.id}` }),
      "",
      json({
        data: { id: USER.id, deleted: true },
        meta: { total: 0, count: 0, ...META_TAIL, has_more: false, truncated: false, next_cursor: null },
      }),
      "",
      "Код удаления — `200`, а не `204`: тело с `{id, deleted}` есть. Если платформа не даёт удалить пользователя, ответ — `400 cannot-delete` с причиной в `detail`.",
    );
  }

  const createMeta = cursorMeta(1, 1);
  const created = {
    id: String(r.sample.id ?? ""),
    number: String(r.sample.number ?? ""),
    date: String(r.sample.date ?? ""),
    posted: true,
    posting_refused: false,
    posting_refused_reason: "",
  };

  return md(
    "## Создание",
    "",
    `Создание: ${c("POST /v1/" + r.name)}. Ответ — ${c("201")} и короткое описание созданного документа: \`id\`, \`number\`, \`date\`, \`posted\`, \`posting_refused\`, \`posting_refused_reason\`.`,
    "",
    writeFieldsTable(write.fields),
    write.lineFields?.length
      ? md(
          "",
          `### Строки (${r.linesName ?? "строки"})`,
          "",
          writeFieldsTable(write.lineFields),
          "",
          "В теле строки — массив `lines`; минимум одна строка.",
        )
      : "",
    "",
    "### Пример тела",
    "",
    json(write.sample),
    "",
    "### Запрос",
    "",
    curl({
      method: "POST",
      path: `/${r.name}`,
      body: write.sample,
      idempotencyKey: "demo-morder-001",
    }),
    "",
    "`Idempotency-Key` необязателен. С ключом повтор возвращает сохранённый ответ, `meta.replayed = true`, и второй документ не создаётся; без ключа повтор создаст новый документ. Ключ длиннее 200 символов — `400 invalid-idempotency-key`; тот же ключ для другого ресурса — `409 idempotency-key-reused`.",
    "",
    "### Ответ",
    "",
    json({ data: created, meta: createMeta }),
    "",
    "Номер и дату присваивает 1С; в примере — значения демонстрационного набора. Если проведение отклонено, документ всё равно создан: ответ `201`, `posted = false`, причина — в `posting_refused_reason`.",
    "",
    "### Ошибки проверки",
    "",
    "Все неверные поля приходят сразу: `400 validation-error`, `errors[]` с `field` и `detail`. Поля строк адресуются с индексом — `lines[0].material_id`. Ссылки в теле — только uuid; имя вместо uuid даёт `400 validation-error`.",
  );
}

function buildResourceDoc(r: Resource): DocInput {
  const query = SAMPLE_QUERY[r.name] ?? "";
  const lines = [
    `# ${r.pageTitle}`,
    "",
    ...r.summary,
    "",
    addressSection(r),
    "",
    authSection(r),
    "",
    pagingSection(r),
    "",
    filtersSection(r),
    "",
    "## Пример запроса",
    "",
    `Запрос ниже берёт одну запись демонстрационного набора: ${c(query)}.`,
    "",
    curl({ path: `/${r.name}`, query }),
    "",
    "Значения из примера вымышлены. В своей базе подставьте её номера, коды и uuid: они видны в ответе списка без фильтров.",
    "",
    responseSection(r),
    linesSection(r),
    codesSection(r),
    errorSection(r),
    buildWriteSection(r),
    "",
    "## См. также",
    "",
    `- [Обзор API](/api/1c-upp/overview) — конверт, форматы значений, пагинация и демонстрационный набор.`,
    `- [Авторизация](/api/1c-upp/auth) — Basic, кодировка и переменные окружения.`,
    `- [Список методов](/api/1c-upp/methods) — все ресурсы \`/v1\`.`,
  ].filter((part): part is string => part !== null && part !== "");

  return {
    title: r.pageTitle,
    slug: r.slug,
    section: "1c-upp",
    navTitle: r.navTitle,
    order: r.order,
    content: lines.join("\n\n"),
  };
}

// ---------------------------------------------------------------------------
// Общие страницы
// ---------------------------------------------------------------------------

export const overviewDoc: DocInput = {
  title: "API 1С УПП",
  slug: "overview",
  section: "1c-upp",
  navTitle: "Обзор",
  order: 10,
  content: `# API 1С УПП

REST API к данным **1С УПП**. Один HTTP-сервис \`api\` отдаёт документы, справочники и отчёты по адресам \`/v1/<ресурс>\`; запись есть у пользователей и у заказов на производство, остальные маршруты записи пока объявлены, но не подключены.

Перечень ресурсов — в разделе [Список методов](/api/1c-upp/methods). Подключение — на странице [Авторизация](/api/1c-upp/auth), контуры — в [Окружениях](/api/1c-upp/environments).

## Базовый адрес

| Контур | Базовый URL | Состояние |
|---|---|---|
| \`stage\` | \`https://stage.avgst.ru/api/v1\` | Проверен; примеры в документации собраны здесь |
| \`prod\` | \`https://avgst.ru/api/v1\` | Адрес из контракта; доступность конкретной публикации уточняйте у администратора |
| Внутренний адрес публикации | \`http://<сервер>/<публикация>/hs/api/v1\` | Для обхода внешнего прокси; выдаёт администратор 1С |

Полный адрес запроса — базовый URL плюс путь ресурса, например \`https://stage.avgst.ru/api/v1/orders\`. В примерах используется \`stage\`; замените домен на свой.

## Как устроены вызовы

\`\`\`http
GET /v1/orders?number=SO-000142 HTTP/1.1
Host: stage.avgst.ru
Authorization: Basic <base64(логин:пароль)>
X-Request-Id: demo-request-001
\`\`\`

- **Метод и путь:** \`GET /v1/<ресурс>\` — список, \`GET /v1/<ресурс>/{id}\` — карточка.
- **Параметры:** только query string; тело у \`GET\` не читается.
- **Авторизация:** HTTP Basic, пользователь информационной базы 1С.
- **Ответ:** JSON в конверте \`{ "data": ..., "meta": ... }\`.
- **Служебные адреса:** \`/v1/health\`, \`/v1/meta\`, \`/v1/openapi.json\` отвечают объектом без конверта.

## Заголовки

| Заголовок | Когда нужен | Что делает |
|---|---|---|
| \`Authorization\` | Всегда | \`Basic\` от пары «пользователь:пароль» в UTF-8 |
| \`Content-Type\` | \`POST\`, \`PATCH\` | \`application/json; charset=utf-8\` |
| \`X-Request-Id\` | По желанию | Возвращается в ответе и в \`meta.request_id\` |
| \`Idempotency-Key\` | Запись документов | Повтор с тем же ключом не создаёт второй документ |

Каждый ответ несёт \`Cache-Control: no-store\` и \`X-Request-Id\`. Ответы не кэшируются: остатки и документы меняются, а прокси не должен отдавать вчерашнюю страницу.

## Форматы значений

| Что | В query | В теле запроса | В ответе |
|---|---|---|---|
| Дата | строго \`ГГГГ-ММ-ДД\`, 10 символов | \`ГГГГ-ММ-ДД\` или \`ГГГГ-ММ-ДДTЧЧ:ММ:СС\` | \`ГГГГ-ММ-ДДTЧЧ:ММ:СС\` без часового пояса |
| Число | \`1250.5\`, разделитель — точка | число или строка; принимается и запятая | число |
| Логическое | \`1\`, \`0\`, \`true\`, \`false\`, \`yes\`, \`no\`, \`да\`, \`нет\` | строго \`true\` или \`false\` | \`true\` / \`false\` |
| Ссылка | uuid или часть наименования, если это разрешено фильтром | uuid | \`{ "id": "...", "name": "..." }\` или \`null\` |
| Валюта | — | uuid | \`{ "id": "...", "name": "...", "code": "RUB" }\` |
| Пустая дата | — | — | \`null\` |
| Пустая строка | — | — | \`""\` |
| Пустое число | — | — | \`0\` |
| Пустой признак | — | — | \`false\` |

Даты в query разбираются строго: \`2026-1-1\`, \`01.01.2026\` и \`вчера\` дают \`400 invalid-parameter\` с \`errors[].field\`, равным имени параметра. Несуществующая дата вроде \`2026-02-31\` — тоже \`400\`.

### Кодирование query

Пробел кодируйте как \`%20\`, кириллицу — как UTF-8 в percent-encoding. \`curl\` умеет это сам:

\`\`\`bash
curl -G -u "$API_USER:$API_PASSWORD" \\
  --data-urlencode "q=Демо-Снаб" \\
  "https://stage.avgst.ru/api/v1/suppliers"
\`\`\`

В примерах методов намеренно используются латинские номера и коды (\`SO-000142\`, \`DEMO-0001\`): их можно подставить в URL без кодирования. В вашей базе номера могут быть кириллическими — тогда кодирование обязательно.

### Пустые и лишние параметры

- Пустая строка в текстовом фильтре равносильна отсутствию фильтра.
- Пустые \`posted=\`, \`limit=\`, \`date=\` — не «значение по умолчанию», а \`400\`: булевы и числовые параметры не принимают пустую строку.
- Неизвестное имя параметра списка — \`400 unknown-parameter\`. Опечатка не должна молча возвращать весь список.
- Неизвестное имя в \`fields\` — \`400 unknown-field\`.

## Пагинация

Документы листаются курсором, справочники и отчёты — смещением. Признак — в \`meta\`, а не в адресе.

\`\`\`json
{
  "total": 1,
  "count": 1,
  "has_more": false,
  "truncated": false,
  "next_cursor": null,
  "request_id": "9f2c1d7a4b6e4f0c8a3d5e7b1c2f4a68",
  "took_ms": 4
}
\`\`\`

- \`total\` — сколько записей подходит под фильтр, \`count\` — сколько в этой странице.
- \`has_more\` — есть ли следующая страница. \`next_cursor\` — непрозрачная строка для неё; при \`false\` там \`null\`.
- У ресурсов со смещением в \`meta\` есть \`offset\`, а \`next_cursor\` всегда \`null\`.
- \`truncated\` в обычной работе \`false\`. Если \`true\`, сервер не считал общее количество и остановился на странице.
- Курсор и смещение не взаимозаменяемы: ресурс использует один режим, второй параметр принимает, но игнорирует.

## Ошибки

Ошибка — \`application/problem+json\` по RFC 9457:

\`\`\`json
{
  "type": "https://api.avgst.ru/problems/invalid-parameter",
  "title": "Некорректный параметр",
  "status": 400,
  "detail": "Параметр limit должен быть положительным числом",
  "request_id": "9f2c1d7a4b6e4f0c8a3d5e7b1c2f4a68",
  "took_ms": 2,
  "errors": [
    {
      "field": "limit",
      "detail": "Параметр limit должен быть положительным числом"
    }
  ]
}
\`\`\`

- \`type\` — ссылка на класс проблемы, \`title\` — короткая формулировка, \`detail\` — конкретика.
- \`errors[]\` есть у ошибок конкретных полей; у \`unknown-parameter\` его нет.
- \`401\` может вернуть веб-сервер перед 1С; на проверенном стенде тело такого ответа пустое.
- \`405\` всегда несёт \`Allow\` — какие методы у адреса есть на самом деле. \`OPTIONS\` отвечает \`204\` и тем же \`Allow\`.
- \`500\` — сбой 1С; в \`detail\` текст ошибки, в обращениях в поддержку указывайте \`request_id\`.

## Лимиты

| Ресурсы | \`limit\` по умолчанию | Максимум |
|---|---:|---:|
| Документы и авансовые отчёты (orders, sorders, morders, receipts, transfers, demands, payments, advancedreports) | 50 | 500 |
| Справочники (suppliers, materials, warehouses, specifications, orgbankaccounts, users) | 50 | 500 |
| Остатки товаров, стоимость остатков | 100 | 1000 |
| Ведомость по денежным средствам | 100 | 1000 |

\`limit\` меньше или равен нулю, а также больше максимума — \`400 invalid-parameter\`. Отрицательный \`offset\` — тоже \`400\`. Ограничения частоты запросов в коде нет; \`429\` заявлен в OpenAPI, но обработчик его не возвращает.

## Демонстрационный набор

Все значения ниже вымышлены и нужны только для того, чтобы примеры можно было скопировать целиком. В своей базе подставьте её идентификаторы.

| Сущность | Идентификатор | Наименование в примерах |
|---|---|---|
| Организация | \`${ORG.id}\` | ${ORG.name} |
| Покупатель | \`${CUSTOMER.id}\` | ${CUSTOMER.name} |
| Поставщик | \`${SUPPLIER.id}\` | ${SUPPLIER.name} |
| Склад | \`${WAREHOUSE.id}\` | ${WAREHOUSE.name} |
| Склад цеха | \`${SHOP_WAREHOUSE.id}\` | ${SHOP_WAREHOUSE.name} |
| Номенклатура | \`${MATERIAL.id}\` | ${MATERIAL.name}, код \`DEMO-0001\`, артикул \`DEMO-ART-01\` |
| Единица измерения | \`${UNIT.id}\` | ${UNIT.name} |
| Валюта | \`${CURRENCY.id}\` | ${CURRENCY.name} (\`RUB\`) |
| Договор | \`${CONTRACT.id}\` | ${CONTRACT.name} |
| Подразделение | \`${DEPARTMENT.id}\` | ${DEPARTMENT.name} |
| Сотрудник | \`${EMPLOYEE.id}\` | ${EMPLOYEE.name} |
| Пользователь | \`${USER.id}\` | \`demo_api\` |

Документы демонстрационного набора:

| Ресурс | Номер | Идентификатор | Дата |
|---|---|---|---|
| Заказ покупателя | \`SO-000142\` | \`a1b2c3d4-0000-4000-8000-000000000142\` | 2026-12-14 |
| Заказ поставщику | \`PO-000058\` | \`b2c3d4e5-0000-4000-8000-000000000058\` | 2026-12-11 |
| Заказ на производство | \`MO-000037\` | \`c3d4e5f6-0000-4000-8000-000000000037\` | 2026-12-15 |
| Поступление товаров и услуг | \`RC-000091\` | \`d4e5f6a7-0000-4000-8000-000000000091\` | 2026-12-16 |
| Перемещение товаров | \`TR-000024\` | \`e5f6a7b8-0000-4000-8000-000000000024\` | 2026-12-17 |
| Требование-накладная | \`DM-000033\` | \`f6a7b8c9-0000-4000-8000-000000000033\` | 2026-12-18 |
| Заявка на расходование | \`PR-000045\` | \`a7b8c9d0-0000-4000-8000-000000000045\` | 2026-12-21 |
| Авансовый отчёт | \`AR-000019\` | \`b8c9d0e1-0000-4000-8000-000000000019\` | 2026-12-09 |
| Спецификация | \`SP-000012\` | \`c9d0e1f2-0000-4000-8000-000000000012\` | 2026-11-30 |

Остатки: материал \`DEMO-0001\` на складе \`WH-01\` — 25 единиц на 2026-12-24.

## Сквозной сценарий

Цепочка «создал заказ → получил список → проверил остатки» на одном наборе.

### 1. Создать заказ на производство

\`\`\`bash
curl -X POST \\
  -u "$API_USER:$API_PASSWORD" \\
  -H "Content-Type: application/json; charset=utf-8" \\
  -H "Idempotency-Key: demo-morder-001" \\
  --data-binary '{
    "date": "2026-12-15",
    "organization_id": "${ORG.id}",
    "department_id": "${WORKSHOP.id}",
    "planned_date": "2026-12-25",
    "start_date": "2026-12-16",
    "customer_order_id": "a1b2c3d4-0000-4000-8000-000000000142",
    "responsible_id": "${USER.id}",
    "comment": "Демонстрационный заказ на производство",
    "posted": true,
    "lines": [
      {
        "material_id": "${MATERIAL.id}",
        "quantity": 10,
        "unit_id": "${UNIT.id}",
        "coefficient": 1,
        "specification_id": "c9d0e1f2-0000-4000-8000-000000000012"
      }
    ]
  }' \\
  "https://stage.avgst.ru/api/v1/morders"
\`\`\`

\`\`\`json
{
  "data": {
    "id": "c3d4e5f6-0000-4000-8000-000000000037",
    "number": "MO-000037",
    "date": "2026-12-15T00:00:00",
    "posted": true,
    "posting_refused": false,
    "posting_refused_reason": ""
  },
  "meta": {
    "total": 1,
    "count": 1,
    "has_more": false,
    "truncated": false,
    "next_cursor": null,
    "request_id": "9f2c1d7a4b6e4f0c8a3d5e7b1c2f4a68",
    "took_ms": 4
  }
}
\`\`\`

Номер \`MO-000037\` и uuid в ответе — значения демонстрационного набора. В вашей базе 1С присвоит свои; дальше подставляйте их, а не значения из примера.

### 2. Получить заказ по номеру

\`\`\`bash
curl -u "$API_USER:$API_PASSWORD" \\
  "https://stage.avgst.ru/api/v1/morders?number=MO-000037"
\`\`\`

Ответ — конверт с массивом \`data\`; номер однозначен, поэтому в массиве одна строка. Если номер в базе другой, ищите по \`date\` и \`organization\`.

### 3. Проверить остаток материала на складе

\`\`\`bash
curl -u "$API_USER:$API_PASSWORD" \\
  "https://stage.avgst.ru/api/v1/balances?material=DEMO-0001&warehouse_id=${WAREHOUSE.id}"
\`\`\`

\`material=DEMO-0001\` — код номенклатуры; фильтр принимает и uuid, и часть наименования, артикула или кода. \`warehouse_id\` — только uuid склада. Ответ покажет остаток на дату среза; по умолчанию это сегодня.

## Что доступно

| Категория | Ресурсы |
|---|---|
${buildOverviewMethodsTable()}

## Запись

- \`POST /v1/morders\` — работает.
- \`POST /v1/users\`, \`PATCH /v1/users/{id}\`, \`DELETE /v1/users/{id}\` — работают.
- \`POST\`, \`PATCH\`, \`DELETE\` остальных документов объявлены в реестре и OpenAPI, но обработчик не подключён: ответ \`404 not-found\`. Контракт тела описан на страницах методов, но проходить такие запросы начнут только после подключения маршрута.

Подробности — в [Changelog](/api/1c-upp/changelog).

## Поддержка

В обращении указывайте контур, адрес, HTTP-код, время запроса и \`X-Request-Id\` из ответа. Прежние страницы упоминали \`traceId\`; в \`/v1\` такого поля нет — идентификатор запроса называется \`X-Request-Id\` и дублируется в \`meta.request_id\`.`,
};

export const authDoc: DocInput = {
  title: "Авторизация",
  slug: "auth",
  section: "1c-upp",
  navTitle: "Авторизация",
  order: 20,
  content: `# Авторизация

Доступ к API — **HTTP Basic** по паре «пользователь информационной базы 1С» и «пароль». Токенов, ключей API и отдельного логина для интеграции нет.

## Заголовок

\`\`\`http
Authorization: Basic <base64(пользователь:пароль)>
\`\`\`

Строка \`пользователь:пароль\` кодируется в Base64 **из UTF-8**. Если в логине или пароле есть кириллица, кодировка Windows-1251 и посимвольное кодирование через Latin-1 дают неверный заголовок и \`401\`.

Учётные данные выдаёт администратор 1С УПП. В документации их нет; примеры берут значения из переменных окружения \`API_USER\` и \`API_PASSWORD\`.

## curl

\`curl -u\` сам собирает заголовок и кодирует пару в UTF-8:

\`\`\`bash
export API_USER="demo_api"
export API_PASSWORD="DemoPass2026!"

curl -u "$API_USER:$API_PASSWORD" \\
  "https://stage.avgst.ru/api/v1/health"
\`\`\`

Логин \`demo_api\` и пароль \`DemoPass2026!\` — вымышленные. Не подставляйте их в рабочую систему.

## Node.js

\`\`\`javascript
const user = process.env.API_USER;
const password = process.env.API_PASSWORD;
const credentials = Buffer.from(\`\${user}:\${password}\`, "utf8").toString("base64");

const response = await fetch("https://stage.avgst.ru/api/v1/orders?number=SO-000142", {
  headers: {
    Authorization: \`Basic \${credentials}\`,
    Accept: "application/json",
    "X-Request-Id": "demo-request-001",
  },
});

const payload = await response.json();
console.log(payload.data, payload.meta.request_id);
\`\`\`

## Python

\`\`\`python
import base64
import os
import urllib.request

user = os.environ["API_USER"]
password = os.environ["API_PASSWORD"]
token = base64.b64encode(f"{user}:{password}".encode("utf-8")).decode("ascii")

request = urllib.request.Request(
    "https://stage.avgst.ru/api/v1/orders?number=SO-000142",
    headers={"Authorization": f"Basic {token}", "Accept": "application/json"},
)

with urllib.request.urlopen(request) as response:
    print(response.read().decode("utf-8"))
\`\`\`

## Права

- Чтение ресурса требует права на просмотр соответствующего объекта или отчёта в 1С.
- \`POST /v1/morders\` требует права добавления на документ «Заказ на производство».
- Пользователи — отдельная история: список \`GET /v1/users\` платформа отдаёт только администратору. Без этого права ответ — \`403 forbidden\` с текстом «Нет доступа к пользователям». Создание, изменение и удаление работают у учётной записи с правами администрирования пользователей.

Права проверяет 1С, а не gateway. Если ресурс отвечает \`403\` или \`500\` с текстом про недостаток прав, обращайтесь к администратору 1С.

## Запись

Для \`POST\` и \`PATCH\` обязателен заголовок:

\`\`\`http
Content-Type: application/json; charset=utf-8
\`\`\`

Тело — JSON-объект в UTF-8. Для создания заказа на производство можно передать \`Idempotency-Key\`; для пользователей он не поддерживается. Подробности — на страницах методов.

## Ошибки доступа

| Код | Причина | Что делать |
|---|---|---|
| \`401\` | Заголовка нет, пара неверна, Base64 собран не из UTF-8, доступ отозван | Проверить \`Authorization\`, кодировку и учётную запись |
| \`403\` | Учётная запись без нужного права | Запросить право у администратора 1С |
| \`404\` | Маршрут записи объявлен, но не подключён | Свериться с [Changelog](/api/1c-upp/changelog) |

На проверенном стенде \`401\` приходит от веб-сервера перед 1С и может иметь пустое тело. Ориентируйтесь на код ответа, а не на JSON.

## Гигиена

- Храните логин и пароль в секретах окружения или vault, не в коде и не во фронтенде.
- Не передавайте учётные данные в query string: они попадут в журналы прокси.
- Работайте только по HTTPS.
- Для трассировки используйте \`X-Request-Id\`, а не учётные данные.
- При смене сотрудника или компрометации запросите перевыпуск доступа.`,
};

export const environmentsDoc: DocInput = {
  title: "Окружения",
  slug: "environments",
  section: "1c-upp",
  navTitle: "Окружения",
  order: 30,
  content: `# Окружения

Контуры, на которых работает API, и чем они отличаются для интеграции.

## Адреса

| Контур | Базовый URL | Назначение | Состояние |
|---|---|---|---|
| \`stage\` | \`https://stage.avgst.ru/api/v1\` | Приёмка и отладка интеграции | Проверен; на нём собраны примеры |
| \`prod\` | \`https://avgst.ru/api/v1\` | Рабочая интеграция | Адрес из контракта; доступность и права уточняйте у администратора |
| Внутренний адрес | \`http://<сервер>/<публикация>/hs/api/v1\` | Обход внешнего прокси внутри сети | Выдаёт администратор 1С |

Внешний адрес \`/api/v1/...\` проксируется на внутренний \`/hs/api/v1/...\`. Если запрос идёт напрямую на опубликованную базу, используйте внутренний путь; если через gateway — внешний.

## Что одинаково

- Контракт \`/v1/<ресурс>\`, конверт \`data\` + \`meta\`, ошибки RFC 9457.
- HTTP Basic с пользователем информационной базы.
- Форматы дат, чисел, ссылок и пустых значений.
- Набор ресурсов и методов, если публикации собраны из одной версии конфигурации.

## Что может отличаться

- **Данные.** Номера документов, uuid и остатки на \`stage\` и \`prod\` свои. Примеры в документации — демонстрационный набор, не срез стенда.
- **Права.** Одна и та же учётная запись может читать ресурс на одном контуре и получать \`403\` на другом.
- **Подключённые маршруты записи.** На проверенной сборке работает \`POST /v1/morders\` и CRUD пользователей; остальные маршруты записи отвечают \`404\`. На другом контуре сборка может быть новее или старее.
- **Ответ \`401\`.** На \`stage\` его возвращает веб-сервер перед 1С, тело может быть пустым.

## Проверка контура

1. \`GET /v1/health\` — ожидается \`200\` и \`status: "ok"\`. Поле \`config_version\` показывает версию конфигурации.
2. \`GET /v1/meta\` — список ресурсов и их методы. Если ресурса нет в \`meta\`, его нет и в этой публикации.
3. Один прикладной запрос с минимальным фильтром, например \`GET /v1/warehouses?code=WH-01\`.

\`\`\`bash
curl -u "$API_USER:$API_PASSWORD" "https://stage.avgst.ru/api/v1/health"
curl -u "$API_USER:$API_PASSWORD" "https://stage.avgst.ru/api/v1/meta"
curl -u "$API_USER:$API_PASSWORD" "https://stage.avgst.ru/api/v1/warehouses?code=WH-01"
\`\`\`

## Правила

- Не запускайте запись в \`prod\` в рамках автотестов.
- Не используйте \`prod\` для нагрузки и экспериментов.
- Для каждого контура — свои секреты; не переносите пароль со \`stage\` на \`prod\`.
- В обращениях указывайте контур, адрес, время, HTTP-код и \`X-Request-Id\` из ответа.`,
};

export const healthDoc: DocInput = {
  title: "Проверка доступности API",
  slug: "methods/health",
  section: "1c-upp",
  navTitle: "Health",
  order: 100,
  content: `# Проверка доступности API

HTTP-проверка: служебный адрес \`GET /v1/health\` показывает, что HTTP-сервис отвечает, какая конфигурация опубликована и что видит сеанс. Это проверка живости, а не бизнес-данные.

## Адрес

\`\`\`http
GET /v1/health
\`\`\`

Параметров нет. Ответ — объект **без конверта** \`data\`/\`meta\`, но с обычными заголовками \`Cache-Control: no-store\` и \`X-Request-Id\`.

Разрешённые методы: \`GET, HEAD, OPTIONS\`. \`HEAD\` возвращает те же заголовки без тела, \`OPTIONS\` — \`204\` и \`Allow\`. Любой другой метод — \`405\` с \`Allow\`.

## Запрос

\`\`\`bash
curl -u "$API_USER:$API_PASSWORD" \\
  "https://stage.avgst.ru/api/v1/health"
\`\`\`

Авторизация — HTTP Basic, как у остальных адресов: [Авторизация](/api/1c-upp/auth).

## Ответ

\`\`\`json
{
  "status": "ok",
  "service": "test2-api",
  "api_version": "v1",
  "config": "УправлениеПроизводственнымПредприятием",
  "config_version": "1.3.999.1",
  "resources": 17,
  "server_time": "2026-12-24T10:15:00",
  "session": {
    "ib_user": "demo_api",
    "ib_users": 3,
    "full_rights": false,
    "can_add_morders": true,
    "params_before": {
      "current_user": "ПользовательСсылка",
      "date_bounds": "Дата",
      "common_values": "Структура"
    },
    "ensure": {
      "current_user": "ok",
      "date_bounds": "ok",
      "common_values": "ok"
    },
    "params_after": {
      "current_user": "ПользовательСсылка",
      "date_bounds": "Дата",
      "common_values": "Структура"
    }
  }
}
\`\`\`

Значения \`config\`, \`config_version\`, \`ib_user\`, \`ib_users\` и \`server_time\` — пример. На вашем контуре они будут своими.

## Поля ответа

| Поле | Тип | Описание |
|---|---|---|
| \`status\` | string | При успехе всегда \`"ok"\` |
| \`service\` | string | Имя HTTP-сервиса |
| \`api_version\` | string | Версия контракта, \`"v1"\` |
| \`config\` | string | Имя конфигурации |
| \`config_version\` | string | Версия конфигурации |
| \`resources\` | number | Сколько ресурсов в реестре |
| \`server_time\` | date-time | Время сервера 1С |
| \`session\` | object | Диагностика сеанса |

### Диагностика сеанса

| Поле | Тип | Описание |
|---|---|---|
| \`ib_user\` | string | Пользователь информационной базы, под которым выполняется запрос |
| \`ib_users\` | number | Сколько пользователей видит сеанс |
| \`full_rights\` | boolean | Доступна ли роль полных прав |
| \`can_add_morders\` | boolean | Есть ли право добавления на документ «Заказ на производство» |
| \`params_before\` | object | Проба параметров сеанса до инициализации |
| \`ensure\` | object | Результат инициализации параметров сеанса |
| \`params_after\` | object | Проба параметров сеанса после инициализации |

\`params_before\`/\`ensure\`/\`params_after\` — диагностические структуры. Значения \`"ok"\` в \`ensure\` означают, что параметр удалось прочитать или установить; текст вида \`"ошибка: ..."\` показывает, на чём именно спотыкается сеанс. Это удобно при разборе \`500\` на прикладных методах.

## Коды ответов

| Код | Когда | Тело |
|---|---|---|
| \`200\` | Сервис отвечает | Объект выше |
| \`204\` | \`OPTIONS\` | Нет, есть \`Allow\` |
| \`401\` | Нет или неверные учётные данные | Зависит от веб-сервера |
| \`405\` | Метод не поддерживается | \`application/problem+json\` + \`Allow\` |
| \`500\` | Ошибка 1С | \`application/problem+json\` |

## Примечания

- Проверка не доказывает, что доступны бизнес-данные: права на конкретный документ могут отличаться. После \`health\` вызовите один прикладной ресурс.
- \`full_rights: false\` — нормальное состояние рабочей учётной записи API. Это не ошибка.
- \`resources\` в примере — 17: столько ресурсов в реестре на проверенной сборке. Служебные \`health\`, \`meta\` и \`openapi.json\` в это число не входят.
- Для мониторинга достаточно кода \`200\` и \`status: "ok"\`; остальные поля — для разбора инцидентов.`,
};

const RESOURCE_LIST: Resource[] = [
  ordersResource,
  sordersResource,
  mordersResource,
  receiptsResource,
  transfersResource,
  demandsResource,
  paymentsResource,
  advancedreportsResource,
  orgbankaccountsResource,
  suppliersResource,
  warehousesResource,
  specificationsResource,
  materialsResource,
  cashflowsResource,
  stockbalancesResource,
  balancesResource,
  usersResource,
];

const metaSample = {
  service: "test2-api",
  api_version: "v1",
  config: "УправлениеПроизводственнымПредприятием",
  config_version: "1.3.999.1",
  server_time: "2026-12-24T10:15:00",
  resources: RESOURCE_LIST.map((resource) => ({
    name: resource.name,
    path: `/v1/${resource.name}`,
    title: resource.title,
    item: resource.item,
    paging: resource.paging,
    fields: resource.fields.length,
    filters: resource.filters.length,
    methods: listAllow(resource),
    ...(resource.item ? { item_methods: itemAllow(resource) } : {}),
  })),
};

export const metaDoc: DocInput = {
  title: "Состав API и OpenAPI",
  slug: "methods/meta",
  section: "1c-upp",
  navTitle: "Meta",
  order: 110,
  content: `# Состав API и OpenAPI

\`GET /v1/meta\` — машинное описание этой публикации: какие ресурсы есть, по каким адресам, сколько у них полей и фильтров и какие методы разрешены. \`GET /v1/openapi.json\` — спецификация OpenAPI 3.0.3, собранная из того же реестра.

Оба адреса отвечают объектом **без конверта** \`data\`/\`meta\`.

## Адреса

| Метод | Путь | Назначение |
|---|---|---|
| \`GET\` | \`/v1/meta\` | Состав ресурсов и методы |
| \`GET\` | \`/v1/openapi.json\` | Спецификация OpenAPI 3.0.3 |
| \`HEAD\` | Оба адреса | Те же заголовки без тела |
| \`OPTIONS\` | Оба адреса | \`204\` и \`Allow\` |

Параметров нет. Авторизация — HTTP Basic.

## Запрос

\`\`\`bash
curl -u "$API_USER:$API_PASSWORD" \\
  "https://stage.avgst.ru/api/v1/meta"
\`\`\`

## Ответ meta

\`\`\`json
${JSON.stringify(metaSample, null, 2)}
\`\`\`

Значения \`config\`, \`config_version\` и \`server_time\` — пример. Состав \`resources\` на вашем контуре зависит от опубликованной версии конфигурации.

## Поля meta

| Поле | Тип | Описание |
|---|---|---|
| \`service\` | string | Имя HTTP-сервиса |
| \`api_version\` | string | Версия контракта |
| \`config\` | string | Имя конфигурации |
| \`config_version\` | string | Версия конфигурации |
| \`server_time\` | date-time | Время сервера 1С |
| \`resources\` | array | Ресурсы публикации |

### Элемент resources

| Поле | Тип | Описание |
|---|---|---|
| \`name\` | string | Имя ресурса в адресе |
| \`path\` | string | Путь ресурса |
| \`title\` | string | Человекочитаемое название |
| \`item\` | boolean | Есть ли карточка |
| \`paging\` | string | \`cursor\` или \`offset\` |
| \`fields\` | number | Сколько полей в описании ресурса |
| \`filters\` | number | Сколько фильтров |
| \`methods\` | string | Разрешённые методы списка |
| \`item_methods\` | string | Разрешённые методы карточки; только если \`item = true\` |

## OpenAPI

\`\`\`bash
curl -u "$API_USER:$API_PASSWORD" \\
  "https://stage.avgst.ru/api/v1/openapi.json" \\
  -o openapi.json
\`\`\`

Спецификация не пишется руками: она строится из реестра ресурсов, поэтому адреса, фильтры и схемы совпадают с кодом. В ней есть:

- пути \`/v1/<ресурс>\` и \`/v1/<ресурс>/{id}\`;
- операции \`get\`, \`head\`, \`options\` и объявленные операции записи;
- схемы ресурсов, \`Problem\` для ошибок и \`PageMeta\` для метаданных страницы.

Важно: наличие операции в OpenAPI означает, что маршрут **объявлен**, а не что обработчик подключён. На проверенной сборке \`POST\`, \`PATCH\` и \`DELETE\` большинства документов отвечают \`404 not-found\`, хотя присутствуют в спецификации. Рабочие операции записи — \`POST /v1/morders\` и CRUD пользователей.

## Коды ответов

| Код | Когда |
|---|---|
| \`200\` | Описание отдано |
| \`204\` | \`OPTIONS\` |
| \`401\` | Нет или неверные учётные данные |
| \`405\` | Метод не поддерживается, есть \`Allow\` |
| \`500\` | Ошибка 1С |

## Примечания

- \`fields\` в \`meta\` — количество полей в описании ресурса, а не в карточке. Поля карточки и строк смотрите на странице метода.
- \`paging\` определяет, какой параметр страницы использовать: \`cursor\` или \`offset\`.
- Если ресурса нет в \`meta\`, его нет и в этой публикации: \`GET /v1/<ресурс>\` вернёт \`404 not-found\`.`,
};

export const methodsIndexDoc: DocInput = {
  title: "Методы API",
  slug: "methods",
  section: "1c-upp",
  navTitle: "Список методов",
  order: 40,
  content: buildMethodsIndexMarkdown(),
};

export const changelogDoc: DocInput = {
  title: "Changelog API 1С УПП",
  slug: "changelog",
  section: "1c-upp",
  navTitle: "Changelog",
  order: 60,
  content: `# Changelog API 1С УПП

## 2026-12-24

**Документация приведена в соответствие с реализацией контракта \`/v1\`.** Отдельной даты релиза API в данных нет, поэтому указана дата выхода этой правки документации.

**Чтение ресурсов** — \`GET /v1/<ресурс>\` для списка и \`GET /v1/<ресурс>/{id}\` для карточки. Все ресурсы обслуживает один HTTP-сервис \`api\`; прежние адреса \`/main/hs/<сервис>/get\` в актуальном контракте не используются. В пути карточки — uuid; у \`users\` дополнительно принимается имя пользователя.

**Служебные адреса** — \`GET /v1/health\`, \`GET /v1/meta\` и \`GET /v1/openapi.json\`. Они отвечают объектом без конверта \`data\`/\`meta\`. \`meta\` перечисляет ресурсы, их пути, число полей и фильтров и разрешённые методы; \`openapi.json\` — спецификация OpenAPI 3.0.3, собранная из того же реестра.

**Новые страницы ресурсов** — [Пользователи](/api/1c-upp/methods/users) (\`GET\`, \`POST\`, \`PATCH\`, \`DELETE\`), [Состав API и OpenAPI](/api/1c-upp/methods/meta), [Авансовые отчёты](/api/1c-upp/methods/advancedreports-get), [Банковские счета организаций](/api/1c-upp/methods/orgbankaccounts-get). Прежние \`cashorders\`, \`bankpayments\`, \`orderclosings\` и \`debtadjustments\` не вошли в \`/v1\`: их страницы удалены, а записи об этих методах ниже сохранены как история.

**Методы и заголовки** — у справочников и отчётов \`Allow\` содержит \`GET, HEAD, OPTIONS\`, у документов список также объявляет \`POST\`, а карточка — \`PATCH\`, \`DELETE\`; у \`morders\` карточка доступна только через \`GET, HEAD, OPTIONS\`. \`OPTIONS\` отвечает \`204\` и заголовком \`Allow\`, неподдерживаемый метод — \`405\` с тем же \`Allow\`. \`HEAD\` возвращает заголовки без тела. Успешный \`201\` не добавляет \`Location\`: идентификатор созданного объекта возвращается в \`data\`.

**Формат ответа и пагинация** — обычный ответ — конверт \`{ data, meta }\`. В \`meta\` есть \`total\`, \`count\`, \`has_more\`, \`truncated\`, \`next_cursor\`, \`request_id\`, \`took_ms\`; у ресурсов со смещением — ещё \`offset\`. Документы листаются курсором (\`next_cursor\`), справочники и отчёты — \`limit\`/\`offset\`. В обычной работе \`truncated = false\`.

**Поля ответа** — строки документа приходят только в карточке, в массиве \`lines\`; в списке — шапки. В \`stockbalances\` одна строка — один склад с суммами по номенклатуре, а не строка на каждую номенклатуру. У документов есть признак \`posted\`; ответ создания \`morders\` также содержит \`posting_refused\` и \`posting_refused_reason\`.

**Параметры и фильтры** — имена фильтров регистронезависимы. Неизвестный параметр списка — \`400 unknown-parameter\`, неизвестное поле в \`fields\` — \`400 unknown-field\`, повреждённый курсор — \`400 invalid-cursor\`, \`limit\` меньше или равен нулю либо больше максимума — \`400 invalid-parameter\`. У заказов покупателей нет отдельного фильтра \`date\`: используйте \`from\` и \`to\`. У заявок на расходование \`from\`/\`to\` считаются по дате расхода. У ведомости по денежным средствам период по умолчанию — с 1 января текущего года по сегодня, а \`date\` заменяет \`from\` и \`to\`. \`month\` у спецификаций работает только вместе с \`year\`. \`suppliers\` по умолчанию отдаёт только поставщиков (\`supplier=true\`); \`materials\` и \`warehouses\` включают группы, пока не передан \`is_folder=false\`; \`balances\` с \`full=true\` добавляет номенклатуру с нулевым остатком, а \`q\` ищет по номенклатуре; \`stockbalances\` ищет \`q\` по складу; \`cashflows\` переключает учёт фильтром \`mgmt\`.

**Коды ошибок** — ошибки приходят как \`application/problem+json\` по RFC 9457 с \`type\`, \`title\`, \`status\`, \`detail\`, \`request_id\`, \`took_ms\` и, у ошибок полей, \`errors[]\`. Используются \`400\` (\`invalid-parameter\`, \`unknown-parameter\`, \`unknown-field\`, \`invalid-cursor\`, \`validation-error\`), \`401\`, \`403\`, \`404\`, \`405\` с \`Allow\`, \`409\` (занятое имя пользователя) и \`500\`. У \`unknown-parameter\` массива \`errors[]\` нет. \`429\` заявлен в OpenAPI, но обработчик его не возвращает.

**Форматы значений** — даты в query — строго \`ГГГГ-ММ-ДД\`; в ответе — \`ГГГГ-ММ-ДДTЧЧ:ММ:СС\` без часового пояса. Пустая дата — \`null\`, пустая строка — \`""\`, пустое число — \`0\`, пустой признак — \`false\`. Ссылки — \`{ id, name }\` или \`null\`, у валюты есть \`code\`. В query логические значения принимают \`1\`, \`0\`, \`true\`, \`false\`, \`yes\`, \`no\`, \`да\`, \`нет\`; в теле — только \`true\` и \`false\`. Числа в теле принимают и запятую как разделитель.

**Роли** — чтение выполняется под ролью \`API_Чтение\`, запись документов — под \`API_Запись\`; это отдельная узкая роль, а не расширение читающей. Список \`GET /v1/users\` доступен только администратору, иначе \`403 forbidden\`.

**Запись** — \`POST /v1/morders\` работает и принимает необязательный \`Idempotency-Key\`; повтор с тем же ключом возвращает сохранённый ответ с \`meta.replayed = true\`. Ответ создания — \`{ id, number, date, posted, posting_refused, posting_refused_reason }\`. \`POST /v1/users\`, \`PATCH /v1/users/{id}\` и \`DELETE /v1/users/{id}\` работают. \`POST\`, \`PATCH\` и \`DELETE\` остальных документов объявлены в реестре и OpenAPI, но обработчик не подключён и отвечает \`404 not-found\`.

**Правка документации** — примеры избавлены от шаблонных подстановок: вместо них конкретные пути, номера, коды и uuid, которые можно скопировать целиком. Все страницы используют один демонстрационный набор (\`SO-000142\`, \`MO-000037\`, \`DEMO-0001\`, склад \`WH-01\`) и сквозной сценарий «создал заказ → получил список → проверил остатки». Явно описаны заголовки (\`Authorization\`, \`Content-Type\`, \`X-Request-Id\`, \`Idempotency-Key\`), передача параметров в query, кодирование кириллицы и пробелов, форматы дат, чисел и булевых значений, лимиты и пагинация.

**Удалённые страницы** — \`cashorders\`, \`bankpayments\`, \`orderclosings\` и \`debtadjustments\` не имеют ресурсов в \`/v1\`. Если на их прежние адреса ведут внешние ссылки, их нужно обновить.

Записи ниже сохранены как история и относятся к прежнему контракту \`/main/hs/<сервис>/get\`; в текущей публикации этих адресов нет.

## 2026-09-10

Добавлен метод **Закрытие заказов покупателей** — \`GET /main/hs/orderclosings/get\` (\`GetOrderClosings\`). Документы \`Документ.ЗакрытиеЗаказовПокупателей\` с перечнем закрываемых заказов и причинами закрытия. В шапке документа нет ни контрагента, ни суммы, поэтому массив \`Заказы\` приходит **всегда**, в том числе без \`full\` - перечень закрываемых заказов и есть содержание документа. \`full\` не включает заказы, а дополняет каждую строку данными самого заказа. Фильтры \`contractor\`, \`order\` и \`reason\` работают по строкам.

Добавлен метод **Корректировки долга** — \`GET /main/hs/debtadjustments/get\` (\`GetDebtAdjustments\`). Взаимозачёты, переносы и списания задолженности. Два отличия от остальных методов: у документа **нет реквизита** \`СуммаДокумента\` (поле в ответе — расчётный итог по ТЧ \`СуммыДолга\`, поэтому фильтр \`summ\` применяется после расчёта), и контрагент хранится двумя реквизитами — \`КонтрагентДебитор\` и \`КонтрагентКредитор\` (поиск по любой из сторон — \`contractor\`).

Вместе с [заказами покупателей](/api/1c-upp/methods/orders-get) эти два метода закрывают блок взаиморасчётов с покупателями.

**bankpayments/get:** в **базовый** ответ (без \`full\`) добавлены поля \`Договор\` (представление \`ДоговорКонтрагента\`) и \`НазначениеПлатежа\`, а также фильтры \`contract\` и \`purpose\`. Для банковских документов связь с заказом покупателя идёт именно через договор. \`НазначениеПлатежа\` есть у трёх типов из четырёх: у \`ПлатежныйОрдерСписаниеДенежныхСредств\` такого реквизита нет, для него поле всегда пустая строка.

**orders/get:** в базовый ответ добавлен массив \`ДоговорыФинансирования\` — договоры контрагентов, у которых реквизит \`ЗаказПокупателя\` ссылается на этот заказ. Так видно, под какой наш договор с покупателем банк открыл целевой кредит или кредитную линию. У элемента есть признак \`Банк\`: контрагент входит в иерархию группы справочника \`Контрагенты\` с наименованием **Банки** — другого структурного признака банка в конфигурации нет. Добавлен фильтр \`bank\`.

## 2026-09-04

Добавлен метод **Кассовые документы** — \`GET /main/hs/cashorders/get\` (\`GetCashOrders\`). Приходные и расходные кассовые ордера одной выборкой.

Добавлен метод **Банковские документы** — \`GET /main/hs/bankpayments/get\` (\`GetBankPayments\`). Платёжные поручения (входящие и исходящие) и платёжные ордера поступления и списания.

Оба метода отдают шапку документа, а при \`full=true\` — все реквизиты шапки и все табличные части построчно, парами ключ-значение. Состав ключей читается из метаданных документа и поэтому различается между типами: перед чтением конкретного ключа проверяйте его наличие.

Параметр \`type\` в обоих методах применяется при построении запроса: опрашиваются только подходящие типы документов. Если не подошёл ни один, \`data\` пустой, а причина в \`errors\`.

**cashflows/get:** в ответ добавлено поле \`НомерСчета\` (номер банковского счёта; у кассы пусто) и фильтр \`accountNo\` по подстроке в нём.

## 2026-06-26

**cashflows/get:** период опционален (по умолчанию с 01.01.0001 по текущий день); \`from\` и \`to\` можно передавать по отдельности; добавлены фильтры \`closed\`, \`kind\`, \`accountType\`, \`currency\`.

Добавлена документация метода **Ведомость по денежным средствам** — \`GET /main/hs/cashflows/get\` (\`GetCashFlows\`).

Добавлена документация метода **Поступления товаров и услуг** — \`GET /main/hs/receipts/get\` (\`GetReceipts\`).

## 2026-06-25

Опубликована первая версия описания HTTP API 1С УПП для интеграторов. Контракты методов на стороне 1С не менялись — зафиксировано текущее поведение.

### Методы

Добавлены страницы с параметрами, примерами ответов и обработкой ошибок:

| Метод | Endpoint |
|-------|----------|
| Заказы на производство | \`GET /main/hs/morders/get\` |
| Заказы покупателей | \`GET /main/hs/orders/get\` |
| Заказы поставщикам | \`GET /main/hs/sorders/get\` |
| Заявки на расходование | \`GET /main/hs/payments/get\` |
| Ведомость по денежным средствам | \`GET /main/hs/cashflows/get\` |
| Поступления товаров и услуг | \`GET /main/hs/receipts/get\` |
| Номенклатура | \`GET /main/hs/materials/get\` |
| Перемещения товаров | \`GET /main/hs/transfers/get\` |
| Поставщики | \`GET /main/hs/suppliers/get\` |
| Склады | \`GET /main/hs/warehouses/get\` |
| Спецификации | \`GET /main/hs/specifications/get\` |
| Остатки товаров | \`GET /main/hs/balances/get\` |
| Стоимость остатков | \`GET /<публикация>/hs/stockbalances/get\` |
| Требования-накладные | \`GET /main/hs/demands/get\` |
| Health check | \`GET /main/hs/health\` |

Сводный перечень — на странице [Список методов](/api/1c-upp/methods).

### Общие разделы

- **Обзор** — как вызывать API: путь \`/main/hs/<сервис>/<действие>\`, формат \`{ data, errors }\`, параметр \`full\`, фильтры и даты, HTTP-коды **200** / **401** / **500**.
- **Авторизация** — HTTP Basic (**Пользователь** / **Пароль**), кодировка UTF-8 для кириллицы, примеры на JavaScript, Python и curl; **Base URL** (домен или поддомен, привязанный через DNS к серверу с опубликованной базой 1С) и **Content-Type** ответа описаны здесь, адреса gateway в документации не публикуются.
- **Окружения** — назначение контуров \`dev\`, \`test\`, \`stage\`, \`prod\`; Base URL для каждого контура выдаёт администратор 1С УПП.`,
};

export const mordersGetDoc: DocInput = buildResourceDoc(mordersResource);

const methodDocs: DocInput[] = RESOURCE_LIST.map(buildResourceDoc);

/** Документы, которые можно перезаписать через sync без потери остальных страниц */
export const syncableDocs: DocInput[] = [
  overviewDoc,
  authDoc,
  environmentsDoc,
  methodsIndexDoc,
  healthDoc,
  metaDoc,
  ...methodDocs,
  changelogDoc,
];

export const seedDocs: DocInput[] = [
  overviewDoc,
  authDoc,
  environmentsDoc,
  methodsIndexDoc,
  healthDoc,
  metaDoc,
  ...methodDocs,
  changelogDoc,
];
