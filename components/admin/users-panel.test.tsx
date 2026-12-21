import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { UsersPanel } from "@/components/admin/users-panel";
import type { PortalUser } from "@/lib/admin/user-directory";

const ivan: PortalUser = {
  userId: "1",
  name: "Иван Петров",
  photo: null,
  isAdmin: false,
  lastSeenAt: null,
  blocked: false,
};

const petr: PortalUser = {
  userId: "2",
  name: "Пётр Сидоров",
  photo: null,
  isAdmin: true,
  lastSeenAt: Date.UTC(2026, 11, 21, 11, 36),
  blocked: true,
};

function renderPanel(overrides: Partial<Parameters<typeof UsersPanel>[0]> = {}) {
  return render(
    <UsersPanel
      users={[ivan]}
      total={1}
      blocked={0}
      fromBitrix24
      technical={false}
      currentUserId={null}
      page={1}
      pages={1}
      q=""
      {...overrides}
    />,
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("users panel", () => {
  it("shows the employee columns and the access state without a form reload", () => {
    renderPanel();

    expect(screen.getByText("Всего сотрудников: 1 · с закрытым доступом: 0")).toBeInTheDocument();
    expect(screen.getByText("Иван Петров")).toBeInTheDocument();
    expect(screen.getByText("Сотрудник")).toBeInTheDocument();
    expect(screen.getByText("не входил")).toBeInTheDocument();
    expect(screen.getByText("открыт")).toBeInTheDocument();

    const button = screen.getByRole("button", { name: "Закрыть доступ" });
    expect(button).toHaveAttribute("type", "button");
    expect(button.closest("form")).toBeNull();
  });

  it("renders the admin role, the visit time and the closed state", () => {
    renderPanel({ users: [petr], blocked: 1 });

    expect(screen.getByText("Админ Б24")).toBeInTheDocument();
    expect(screen.getByText("закрыт")).toBeInTheDocument();
    expect(screen.getByText("21.12.2026, 14:36")).toBeInTheDocument();
  });

  it("keeps the action disabled for the current user", () => {
    renderPanel({ currentUserId: "1" });

    const button = screen.getByRole("button", { name: "Закрыть доступ" });
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute("title", "Нельзя закрыть доступ себе");
  });

  it("shows the technical password login apart from the employees", () => {
    renderPanel({ technical: true });

    expect(screen.getByText("Технический вход по паролю (не сотрудник)")).toBeInTheDocument();
    // The technical login never gets a row of its own in the employee table.
    expect(screen.getAllByRole("row")).toHaveLength(2);
  });

  it("closes access through the API and updates the row and the counter", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(Response.json({ ok: true, userId: "1", blocked: true }));
    vi.stubGlobal("fetch", fetchMock);
    renderPanel();

    fireEvent.click(screen.getByRole("button", { name: "Закрыть доступ" }));

    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Вернуть доступ" })).toBeInTheDocument(),
    );
    expect(screen.getByText("закрыт")).toBeInTheDocument();
    expect(screen.getByText("Всего сотрудников: 1 · с закрытым доступом: 1")).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Доступ закрыт");

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/admin/users");
    expect(init).toMatchObject({ method: "POST" });
    const body = init.body as FormData;
    expect(body.get("action")).toBe("block");
    expect(body.get("userId")).toBe("1");
    expect(body.get("name")).toBe("Иван Петров");
  });

  it("returns access without reloading the page", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(Response.json({ ok: true, userId: "2", blocked: false })),
    );
    renderPanel({ users: [petr], blocked: 1 });

    fireEvent.click(screen.getByRole("button", { name: "Вернуть доступ" }));

    await waitFor(() => expect(screen.getByText("открыт")).toBeInTheDocument());
    expect(screen.getByRole("button", { name: "Закрыть доступ" })).toBeEnabled();
    expect(screen.getByText("Всего сотрудников: 1 · с закрытым доступом: 0")).toBeInTheDocument();
  });

  it("disables the button while the request is in flight", async () => {
    let answer: (value: Response) => void = () => {};
    vi.stubGlobal("fetch", vi.fn(() => new Promise<Response>((resolve) => {
      answer = resolve;
    })));
    renderPanel();

    fireEvent.click(screen.getByRole("button", { name: "Закрыть доступ" }));
    expect(screen.getByRole("button", { name: "Закрыть доступ" })).toBeDisabled();

    answer(Response.json({ ok: true, userId: "1", blocked: true }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Вернуть доступ" })).toBeEnabled());
  });

  it("shows the server error and keeps the state on failure", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        Response.json({ ok: false, error: "self", message: "Нельзя закрыть доступ себе." }, { status: 409 }),
      ),
    );
    renderPanel();

    fireEvent.click(screen.getByRole("button", { name: "Закрыть доступ" }));

    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent("Нельзя закрыть доступ себе."),
    );
    expect(screen.getByText("открыт")).toBeInTheDocument();
    expect(screen.getByText("Всего сотрудников: 1 · с закрытым доступом: 0")).toBeInTheDocument();
  });

  it("reports a broken connection without touching the row", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
    renderPanel();

    fireEvent.click(screen.getByRole("button", { name: "Закрыть доступ" }));

    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent("проверьте связь"),
    );
    expect(screen.getByRole("button", { name: "Закрыть доступ" })).toBeEnabled();
  });

  it("searches with a plain GET form that drops the page number", () => {
    renderPanel({ q: "иван" });

    const form = screen.getByRole("searchbox").closest("form")!;
    expect(form).toHaveAttribute("action", "/admin/users");
    expect(form).toHaveAttribute("method", "get");
    expect(within(form).queryByDisplayValue("1")).not.toBeInTheDocument();
    expect(form.querySelector('input[name="page"]')).toBeNull();
    expect(screen.getByRole("link", { name: "Сбросить" })).toHaveAttribute("href", "/admin/users");
  });

  it("pages with links that keep the query", () => {
    const users = Array.from({ length: 20 }, (_, index) => ({ ...ivan, userId: String(index) }));
    renderPanel({ users, total: 40, pages: 2, q: "иван" });

    expect(screen.getByText("Страница 1 из 2")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Вперёд" })).toHaveAttribute(
      "href",
      "/admin/users?q=%D0%B8%D0%B2%D0%B0%D0%BD&page=2",
    );
    expect(screen.getByRole("link", { name: "Назад" })).toHaveAttribute(
      "href",
      "/admin/users?q=%D0%B8%D0%B2%D0%B0%D0%BD",
    );
  });

  it("explains an empty search", () => {
    renderPanel({ users: [], total: 0, q: "никого" });

    expect(screen.getByText("Сотрудники не найдены.")).toBeInTheDocument();
    expect(screen.queryByRole("navigation", { name: "Страницы" })).not.toBeInTheDocument();
  });
});
