"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { PortalPagination } from "@/components/portal-pagination";
import { Button } from "@/components/ui/button";
import type { PortalUser } from "@/lib/admin/user-directory";

type UsersPanelProps = {
  users: PortalUser[];
  total: number;
  blocked: number;
  fromBitrix24: boolean;
  technical: boolean;
  currentUserId: string | null;
  page: number;
  pages: number;
  q: string;
};

type Toast = { text: string; error: boolean };

function lastSeenLabel(value: number | null) {
  if (!value) return "не входил";
  return new Intl.DateTimeFormat("ru-RU", {
    dateStyle: "short",
    timeStyle: "short",
    timeZone: "Europe/Moscow",
  }).format(new Date(value));
}

export function UsersPanel({
  users: initialUsers,
  total,
  blocked: initialBlocked,
  fromBitrix24,
  technical,
  currentUserId,
  page,
  pages,
  q,
}: UsersPanelProps) {
  const [users, setUsers] = useState(initialUsers);
  const [blocked, setBlocked] = useState(initialBlocked);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [toast, setToast] = useState<Toast | null>(null);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(timer);
  }, [toast]);

  async function toggleAccess(user: PortalUser) {
    setPendingId(user.userId);
    try {
      const body = new FormData();
      body.set("userId", user.userId);
      body.set("name", user.name);
      body.set("action", user.blocked ? "unblock" : "block");
      const res = await fetch("/api/admin/users", {
        method: "POST",
        body,
        headers: { accept: "application/json" },
      });
      const data = (await res.json().catch(() => null)) as
        | { ok?: boolean; blocked?: boolean; message?: string }
        | null;
      if (!res.ok || !data?.ok || typeof data.blocked !== "boolean") {
        setToast({ text: data?.message ?? "Не удалось изменить доступ, обновите страницу.", error: true });
        return;
      }
      setUsers((list) =>
        list.map((item) =>
          item.userId === user.userId ? { ...item, blocked: data.blocked! } : item,
        ),
      );
      setBlocked((count) => Math.max(0, count + (data.blocked ? 1 : -1)));
      setToast({ text: data.blocked ? "Доступ закрыт" : "Доступ возвращён", error: false });
    } catch {
      setToast({ text: "Не удалось изменить доступ, проверьте связь.", error: true });
    } finally {
      setPendingId(null);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-muted-foreground">
        Всего сотрудников: {total} · с закрытым доступом: {blocked}
      </p>

      {technical ? (
        <div className="rounded-xl border border-border/80 bg-card px-4 py-3 text-sm">
          <span className="font-medium">Технический вход по паролю (не сотрудник)</span>
          <span className="ml-2 text-muted-foreground">
            в таблице сотрудников не показывается и не блокируется
          </span>
        </div>
      ) : null}

      {!fromBitrix24 ? (
        <p className="text-sm text-muted-foreground">
          Список из Б24 недоступен, показаны входившие пользователи.
        </p>
      ) : null}

      <form action="/admin/users" method="get" className="flex flex-wrap items-center gap-2">
        <input
          type="search"
          name="q"
          defaultValue={q}
          placeholder="Поиск по имени"
          aria-label="Поиск по имени"
          className="h-9 w-full max-w-xs rounded-lg border border-border bg-background px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px]"
        />
        <Button type="submit" variant="outline" size="sm">
          Найти
        </Button>
        {q ? (
          <Button asChild variant="ghost" size="sm">
            <Link href="/admin/users">Сбросить</Link>
          </Button>
        ) : null}
      </form>

      <div className="overflow-x-auto rounded-2xl border border-border bg-card">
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
            {users.map((user) => {
              const self = currentUserId === user.userId;
              return (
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
                    <Button
                      type="button"
                      size="sm"
                      variant={user.blocked ? "outline" : "destructive"}
                      disabled={self || pendingId === user.userId}
                      title={self ? "Нельзя закрыть доступ себе" : undefined}
                      onClick={() => toggleAccess(user)}
                    >
                      {user.blocked ? "Вернуть доступ" : "Закрыть доступ"}
                    </Button>
                  </td>
                </tr>
              );
            })}

            {users.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-4 py-10 text-center text-muted-foreground">
                  {q ? "Сотрудники не найдены." : "Список сотрудников пуст."}
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>

      {total > 0 ? (
        <PortalPagination path="/admin/users" query={{ q }} page={page} pages={pages} />
      ) : null}

      {toast ? (
        <div
          role="status"
          className={
            toast.error
              ? "fixed right-4 bottom-4 z-50 rounded-lg border border-destructive/40 bg-card px-4 py-2 text-sm text-destructive shadow-lg"
              : "fixed right-4 bottom-4 z-50 rounded-lg border border-border bg-card px-4 py-2 text-sm shadow-lg"
          }
        >
          {toast.text}
        </div>
      ) : null}
    </div>
  );
}
