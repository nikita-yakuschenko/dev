import { render, screen, within } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import ApiCatalogPage from "@/app/api/page";
import UppApiLayout from "@/app/api/1c-upp/layout";
import UppDocPage from "@/app/api/1c-upp/[[...slug]]/page";
import RootLayout, { metadata } from "@/app/layout";
import HomePage from "@/app/page";
import { AppSidebar } from "@/components/app-sidebar";
import { mdxComponents } from "@/components/mdx-components";
import { PortalShell } from "@/components/portal-shell";
import { SiteHeader } from "@/components/site-header";
import { useMDXComponents } from "@/mdx-components";

describe("portal shell and pages", () => {
  it("renders the AVGST sidebar navigation", () => {
    render(<AppSidebar />);

    expect(screen.getByText("dev.avgst")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Обзор" })).toHaveAttribute("href", "/");
    expect(screen.getByText("Каталог API")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "API 1С УПП" })).toHaveAttribute(
      "href",
      "/api/1c-upp",
    );
    expect(screen.queryByRole("link", { name: "Все API" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Редактор" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Уведомления" })).not.toBeInTheDocument();
    const logout = screen.getByRole("button", { name: "Выйти" });
    expect(logout).toHaveAttribute("type", "submit");
    expect(logout.closest("form")).toHaveAttribute("action", "/auth/logout");
    expect(logout.closest("form")).toHaveAttribute("method", "post");
  });

  it("shows the editor link only for admins and renders the Bitrix24 profile", () => {
    const { rerender } = render(<AppSidebar />);
    expect(screen.queryByRole("link", { name: "Редактор" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Пользователи" })).not.toBeInTheDocument();

    rerender(
      <AppSidebar
        canEdit
        userName="Иван Петров"
        userPhoto="https://example.org/photo.jpg"
        unread={3}
      />,
    );

    expect(screen.getByRole("link", { name: "Редактор" })).toHaveAttribute(
      "href",
      "/admin/docs",
    );
    expect(screen.getByRole("link", { name: "Пользователи" })).toHaveAttribute(
      "href",
      "/admin/users",
    );
    const notifications = screen.getByRole("link", { name: /Уведомления/ });
    expect(notifications).toHaveAttribute("href", "/notifications");
    expect(within(notifications).getByText("3")).toBeInTheDocument();
    expect(screen.getByText("Иван Петров")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Выйти" })).toBeInTheDocument();
  });

  it("hides the header editor action from non-admins", () => {
    const { rerender } = render(<SiteHeader />);
    expect(screen.queryByRole("link", { name: "Редактор" })).not.toBeInTheDocument();

    rerender(<SiteHeader canEdit />);
    expect(screen.getByRole("link", { name: "Редактор" })).toHaveAttribute(
      "href",
      "/admin/docs",
    );
  });

  it("renders exactly one logout per viewport with the mobile header variant", () => {
    render(<PortalShell userName="Иван Петров" />);

    expect(screen.getAllByRole("link", { name: /Уведомления/ })).toHaveLength(1);

    const buttons = screen.getAllByRole("button", { name: "Выйти" });
    expect(buttons).toHaveLength(2);

    const mobile = buttons
      .map((button) => button.closest("form"))
      .find((form) => form?.parentElement?.classList.contains("lg:hidden"));
    const desktop = buttons
      .map((button) => button.closest("form"))
      .find((form) => form?.closest("aside"));

    expect(mobile).toBeDefined();
    expect(mobile).toHaveAttribute("action", "/auth/logout");
    expect(mobile).toHaveAttribute("method", "post");
    expect(desktop).toBeDefined();
    expect(desktop).toHaveAttribute("action", "/auth/logout");
    expect(desktop?.closest("aside")).toHaveClass("hidden", "lg:block");
  });

  it("shows the Bitrix24 user and logout in the mobile header", () => {
    const { rerender } = render(<SiteHeader userName="Иван Петров" />);

    const logout = screen.getByRole("button", { name: "Выйти" });
    expect(screen.getByText("Иван Петров")).toBeInTheDocument();
    expect(logout.closest("form")).toHaveAttribute("action", "/auth/logout");
    expect(logout.closest("form")).toHaveAttribute("method", "post");
    expect(logout.closest("form")?.parentElement).toHaveClass("lg:hidden");

    rerender(<SiteHeader />);
    expect(screen.queryByRole("button", { name: "Выйти" })).not.toBeInTheDocument();
  });

  it("renders the sticky header with status and action", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          status: "ok",
          label: "MCP online",
          detail: "Сервис 1C UPP MCP и база документации доступны.",
        }),
      }),
    );

    render(<SiteHeader canEdit />);

    expect(await screen.findByText("MCP online")).toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "Поиск по документации" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Редактор" })).toHaveAttribute(
      "href",
      "/admin/docs",
    );

    vi.unstubAllGlobals();
  });

  it("wraps content into the dashboard shell", () => {
    render(
      <PortalShell>
        <h1>Inner portal content</h1>
      </PortalShell>,
    );

    expect(screen.getByTestId("portal-shell")).toBeInTheDocument();
    expect(screen.getByText("dev.avgst")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Inner portal content" })).toBeInTheDocument();
  });

  it("renders the home page with hero and portal cards", async () => {
    render(await HomePage());

    expect(
      screen.getByRole("heading", {
        name: /Dev-портал для разработки продуктов AVGST/i,
      }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Открыть API 1С УПП/i })).toHaveAttribute(
      "href",
      "/api/1c-upp",
    );
    expect(screen.getByText("Документация API 1С УПП")).toBeInTheDocument();
    expect(screen.getByText("Авторизация и доступы")).toBeInTheDocument();
    expect(screen.getByText("Окружения и стенды")).toBeInTheDocument();
  });

  it("renders the API catalog page", async () => {
    render(await ApiCatalogPage());

    expect(
      screen.getByRole("heading", { name: /API для разработки продуктов/i }),
    ).toBeInTheDocument();
    expect(screen.getByText("13 методов")).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: /Открыть/i })[0]).toHaveAttribute(
      "href",
      "/api/1c-upp",
    );
    expect(screen.getByText("Changelog")).toBeInTheDocument();
  });

  it("renders the 1C UPP docs layout and local docs navigation", async () => {
    render(
      await UppApiLayout({
        children: <h1>Документация метода</h1>,
      }),
    );

    expect(screen.getByRole("link", { name: "Каталог API" })).toBeInTheDocument();
    expect(screen.getAllByText("Документация").length).toBeGreaterThan(0);
    expect(screen.getByRole("link", { name: "Авторизация" })).toHaveAttribute(
      "href",
      "/api/1c-upp/auth",
    );
    expect(screen.getByRole("link", { name: "Окружения" })).toHaveAttribute(
      "href",
      "/api/1c-upp/environments",
    );
    expect(screen.getByRole("heading", { name: "Документация метода" })).toBeInTheDocument();
  });

  it("renders public documentation from SQLite content", async () => {
    render(await UppDocPage({ params: Promise.resolve({}) }));

    expect(screen.getByRole("heading", { name: "API 1С УПП" })).toBeInTheDocument();
    expect(screen.getByText(/Как устроены вызовы/i)).toBeInTheDocument();
  });

  it("returns not found for missing documentation page", async () => {
    await expect(
      UppDocPage({ params: Promise.resolve({ slug: ["missing-page"] }) }),
    ).rejects.toThrow("NEXT_NOT_FOUND");
  });

  it("exports metadata and renders the root layout with the font variable", () => {
    const markup = renderToStaticMarkup(
      <RootLayout>
        <main>Root content</main>
      </RootLayout>,
    );

    expect(metadata.title).toEqual({
      default: "dev.avgst — портал разработчика AVGST",
      template: "%s · dev.avgst",
    });
    expect(metadata.description).toContain("разработки продуктов");
    expect(markup).toContain('lang="ru"');
    expect(markup).not.toContain('class="dark"');
    expect(markup).toContain("medeo-sans");
    expect(markup).toContain("medeo-mono");
    expect(markup).toContain("Root content");
  });

  it("provides MDX components and allows overrides", () => {
    const mergedComponents = useMDXComponents({
      h1: (props) => <h1 data-testid="custom-heading" {...props} />,
    });
    type TestComponent = React.ComponentType<{ children: string }>;
    const StatusBadge = mdxComponents.StatusBadge as TestComponent;
    const Heading = mergedComponents.h1 as TestComponent;

    expect(StatusBadge).toBeDefined();
    expect(Heading).toBeDefined();

    render(
      <div>
        <StatusBadge>Готово</StatusBadge>
        <Heading>Заголовок</Heading>
      </div>,
    );

    expect(screen.getByText("Готово")).toHaveAttribute("data-slot", "badge");
    expect(screen.getByTestId("custom-heading")).toHaveTextContent("Заголовок");
  });
});
