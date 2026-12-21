import Link from "next/link";

import { Button } from "@/components/ui/button";
import { requireAdmin } from "@/lib/admin/auth";
import { listPortalUsers } from "@/lib/admin/user-directory";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Пользователи",
  robots: { index: false, follow: false },
};

const errors: Record<string, string> = {
  self: "Нельзя закрыть доступ себе.",
  user: "Не удалось определить пользователя, обновите страницу.",
};

function lastSeenLabel(value: number | null) {
  if (!value) return "не входил";
  return new Intl.DateTimeFormat("ru-RU", {
    dateStyle: "short",
    timeStyle: "short",
    timeZone: "Europe/Moscow",
  }).format(new Date(value));
}

export default async function AdminUsersPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  await requireAdmin();
  const { error } = await searchParams;
  const { users, fromBitrix24 } = await listPortalUsers();

  return (
    <main className="min-h-svh bg-background p-6">
      <div className="mx-auto max-w-5xl">
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div>
            <h1 className="text-3xl font-semibold tracking-tight">Пользователи</h1>
            <p className="mt-2 text-muted-foreground">
              Все пользователи портала и доступ к нему.
            </p>
          </div>
          <div className="flex gap-2">
            <Button asChild variant="outline">
              <Link href="/">На главную</Link>
            </Button>
            <Button asChild variant="outline">
              <Link href="/admin/docs">Редактор</Link>
            </Button>
          </div>
        </div>

        {error ? (
          <p role="alert" className="mt-4 rounded-lg border border-destructive/40 px-3 py-2 text-sm text-destructive">
            {errors[error] ?? errors.user}
          </p>
        ) : null}

        {!fromBitrix24 ? (
          <p className="mt-4 text-sm text-muted-foreground">
            Список из Б24 недоступен, показаны входившие пользователи
          </p>
        ) : null}

        <div className="mt-3 overflow-x-auto rounded-2xl border border-border bg-card">
          <table className="w-full min-w-[44rem] text-sm">
            <thead className="text-left text-muted-foreground">
              <tr className="border-b border-border">
                <th className="px-4 py-3 font-medium">Пользователь</th>
                <th className="px-4 py-3 font-medium">Роль</th>
                <th className="px-4 py-3 font-medium">Последний вход</th>
                <th className="px-4 py-3 font-medium">Доступ</th>
                <th className="px-4 py-3 text-right font-medium">Действие</th>
              </tr>
            </thead>
            <tbody>
              {users.map((user) => (
                <tr key={user.userId} className="border-b border-border last:border-b-0">
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-3">
                      {user.photo ? (
                        // Bitrix24 photos come from the portal host, which is not known at build time.
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={user.photo}
                          alt=""
                          referrerPolicy="no-referrer"
                          className="size-8 shrink-0 rounded-full object-cover"
                        />
                      ) : null}
                      <span className="font-medium">{user.name}</span>
                    </div>
                  </td>
                  <td className="px-4 py-3 text-muted-foreground">
                    {user.isAdmin ? "Админ Б24" : "Сотрудник"}
                  </td>
                  <td className="px-4 py-3 text-muted-foreground">
                    {lastSeenLabel(user.lastSeenAt)}
                  </td>
                  <td className="px-4 py-3">{user.blocked ? "закрыт" : "открыт"}</td>
                  <td className="px-4 py-3 text-right">
                    <form action="/api/admin/users" method="post">
                      <input type="hidden" name="userId" value={user.userId} />
                      <input type="hidden" name="name" value={user.name} />
                      <input
                        type="hidden"
                        name="action"
                        value={user.blocked ? "unblock" : "block"}
                      />
                      <Button
                        type="submit"
                        size="sm"
                        variant={user.blocked ? "outline" : "destructive"}
                      >
                        {user.blocked ? "Вернуть доступ" : "Закрыть доступ"}
                      </Button>
                    </form>
                  </td>
                </tr>
              ))}

              {users.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-10 text-center text-sm text-muted-foreground">
                    Пользователи не найдены.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </div>
    </main>
  );
}
