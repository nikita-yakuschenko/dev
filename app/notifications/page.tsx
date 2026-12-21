import { redirect } from "next/navigation";

import { PortalShell } from "@/components/portal-shell";
import { notificationViewer, portalViewer } from "@/lib/admin/auth";
import { markNotificationsRead, notificationFeed } from "@/lib/notifications";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Уведомления",
  robots: { index: false, follow: false },
};

export default async function NotificationsPage() {
  const viewer = await notificationViewer();

  if (!viewer) redirect("/login");

  const feed = notificationFeed(viewer);
  markNotificationsRead(viewer.key);
  // Reading the page marks everything as read, so the shell counter is already fresh.
  const shell = await portalViewer();

  return (
    <PortalShell
      canEdit={shell.canEdit}
      userName={shell.name}
      userPhoto={shell.photo}
      unread={shell.unread}
    >
      <div className="mx-auto max-w-3xl">
        <h1 className="text-3xl font-semibold tracking-tight">Уведомления</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Непрочитанных: {feed.unread}
          {viewer.isAdmin
            ? " · входы и изменения доступа"
            : " · изменения документации"}
        </p>

        <ul className="mt-4 overflow-hidden rounded-2xl border border-border bg-card">
          {feed.items.map((item) => (
            <li
              key={item.id}
              className={cn(
                "border-b border-border px-4 py-3 text-sm last:border-b-0",
                item.unread && "bg-accent/60 font-medium",
              )}
            >
              {item.text}
            </li>
          ))}

          {feed.items.length === 0 ? (
            <li className="px-4 py-10 text-center text-sm text-muted-foreground">
              Пока нет уведомлений.
            </li>
          ) : null}
        </ul>
      </div>
    </PortalShell>
  );
}
