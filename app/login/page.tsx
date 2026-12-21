import { Button } from "@/components/ui/button";
import { loginPath } from "@/lib/login-path";
import { SITE_TITLE } from "@/lib/seo/site";

export const metadata = { title: "Вход", robots: { index: false, follow: false } };

type Params = { error?: string | string[]; next?: string | string[] };

export default async function LoginPage({ searchParams }: { searchParams: Promise<Params> }) {
  const { error, next } = await searchParams;
  const path = loginPath(next);
  const href = path === "/" ? "/auth/bitrix" : "/auth/bitrix?next=" + encodeURIComponent(path);
  const message = error === "not_employee" ? "Доступ только для сотрудников компании"
    : error === "state" ? "Сессия входа истекла, попробуйте снова"
    : "Не удалось войти, попробуйте снова";

  return (
    <main className="flex min-h-svh items-center justify-center px-4">
      <section className="w-full max-w-md rounded-2xl border border-border bg-card p-6 shadow-xl sm:p-8">
        <h1 className="text-2xl font-semibold tracking-tight">{SITE_TITLE}</h1>
        <p className="mt-3 text-sm text-muted-foreground">
          Документация доступна только сотрудникам компании.
        </p>
        {error !== undefined && <p role="alert" className="mt-4 text-sm text-destructive">{message}</p>}
        <Button asChild className="mt-6 w-full">
          <a href={href}>Войти через Битрикс24</a>
        </Button>
      </section>
    </main>
  );
}
