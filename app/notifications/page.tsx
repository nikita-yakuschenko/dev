import Link from "next/link";
import { redirect } from "next/navigation";

import { PortalPagination } from "@/components/portal-pagination";
import { PortalShell } from "@/components/portal-shell";
import { notificationViewer, portalViewer } from "@/lib/admin/auth";
import {
  markNotificationsRead,
  notificationFeed,
  notificationStamp,
  type NotificationTab,
} from "@/lib/notifications";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Уведомления",
  robots: { index: false, follow: false },
};

const tabs: { id: NotificationTab; label: string }[] = [
  { id: "new", label: "Новые" },
  { id: "archive", label: "Архив" },
];

export default async function NotificationsPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; page?: string }>;
}) {
  const viewer = await notificationViewer();

  if (!viewer) redirect("/login");

  const { tab, page } = await searchParams;
  const requested = Math.floor(Number(page ?? 1));
  // Read before marking: "Новые" shows what was new when the page opened.
  const feed = notificationFeed(viewer, {
    tab: tab === "archive" ? "archive" : "new",
    page: Number.isFinite(requested) ? requested : 1,
  });
  markNotificationsRead(viewer.key);
  const shell = await portalViewer();

  return (
    <PortalShell
      canEdit={shell.canEdit}
      userName={shell.name}
      userPhoto={shell.photo}
      unread={shell.unread}
    >
      <div className="flex flex-col gap-6">
        <header>
          <h1 className="text-3xl font-semibold tracking-tight">Уведомления</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Непрочитанных: {feed.unread} ·{" "}
            {viewer.isAdmin ? "входы и изменения доступа" : "изменения документации"}
          </p>
        </header>

        <nav aria-label="Разделы уведомлений" className="flex gap-1 border-b border-border">
          {tabs.map((item) => (
            <Link
              key={item.id}
              href={`/notifications?tab=${item.id}`}
              aria-current={feed.tab === item.id ? "page" : undefined}
              className={cn(
                "-mb-px border-b-2 px-3 py-2 text-sm transition",
                feed.tab === item.id
                  ? "border-primary font-medium text-foreground"
                  : "border-transparent text-muted-foreground hover:text-foreground",
              )}
            >
              {item.label}
            </Link>
          ))}
        </nav>

        <ul className="overflow-hidden rounded-2xl border border-border bg-card">
          {feed.items.map((item) => (
            <li
              key={item.id}
              className="flex gap-3 border-b border-border px-4 py-2.5 text-sm last:border-b-0"
            >
              <time
                dateTime={new Date(item.createdAt).toISOString()}
                className="w-24 shrink-0 tabular-nums text-muted-foreground"
              >
                {notificationStamp(item.createdAt)}
              </time>
              <span className="min-w-0">{item.text}</span>
            </li>
          ))}

          {feed.items.length === 0 ? (
            <li className="px-4 py-10 text-center text-sm text-muted-foreground">
              Пока ничего нет
            </li>
          ) : null}
        </ul>

        {feed.total > 0 ? (
          <PortalPagination
            path="/notifications"
            query={{ tab: feed.tab }}
            page={feed.page}
            pages={feed.pages}
          />
        ) : null}
      </div>
    </PortalShell>
  );
}
