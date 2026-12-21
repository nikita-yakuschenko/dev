import Image from "next/image";
import Link from "next/link";
import {
  IconBell,
  IconBraces,
  IconChevronDown,
  IconEdit,
  IconGauge,
  IconLogout,
  IconPlugConnected,
  IconUsers,
} from "@tabler/icons-react";

import { cn, userInitials } from "@/lib/utils";

type SidebarProps = {
  canEdit?: boolean;
  userName?: string | null;
  userPhoto?: string | null;
  unread?: number;
};

export function AppSidebar({
  canEdit = false,
  userName = null,
  userPhoto = null,
  unread = 0,
}: SidebarProps) {
  const signedIn = canEdit || !!userName || !!userPhoto;
  return (
    <aside className="hidden h-svh w-72 shrink-0 overflow-hidden border-r border-sidebar-border bg-sidebar backdrop-blur-xl lg:block">
      <div className="flex h-full flex-col gap-6 px-4 py-5">
        <Link href="/" className="group flex items-center gap-3 rounded-lg px-2 py-2">
          <Image
            src="/icon.svg"
            alt=""
            width={40}
            height={40}
            className="size-10 shrink-0"
            priority
          />
          <span className="text-sm font-semibold tracking-wide text-sidebar-foreground">
            dev.avgst
          </span>
        </Link>

        <nav className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto">
          <Link
            href="/"
            className={cn(
              "group flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm text-sidebar-foreground/72 transition",
              "hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
            )}
          >
            <IconGauge className="size-4 text-sidebar-foreground/50 transition group-hover:text-primary" />
            <span className="flex-1">Обзор</span>
          </Link>

          <details open className="group/catalog">
            <summary
              className={cn(
                "flex cursor-pointer list-none items-center gap-3 rounded-lg px-3 py-2.5 text-sm text-sidebar-foreground/72 transition",
                "hover:bg-sidebar-accent hover:text-sidebar-accent-foreground [&::-webkit-details-marker]:hidden",
              )}
            >
              <IconBraces className="size-4 text-sidebar-foreground/50 transition group-hover/catalog:text-primary" />
              <span className="flex-1">Каталог API</span>
              <IconChevronDown className="size-4 text-sidebar-foreground/45 transition group-open/catalog:rotate-180" />
            </summary>

            <div className="mt-1 space-y-1 pl-7">
              <Link
                href="/api/1c-upp"
                className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm text-sidebar-foreground/64 transition hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
              >
                <IconPlugConnected className="size-4 text-sidebar-foreground/45" />
                API 1С УПП
              </Link>
            </div>
          </details>

          {signedIn ? (
            <Link
              href="/notifications"
              className="group flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm text-sidebar-foreground/72 transition hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
            >
              <IconBell className="size-4 text-sidebar-foreground/50 transition group-hover:text-primary" />
              <span className="flex-1">Уведомления</span>
              {unread > 0 ? (
                <span className="rounded-full bg-primary px-2 py-0.5 text-[10px] font-semibold text-primary-foreground">
                  {unread > 99 ? "99+" : unread}
                </span>
              ) : null}
            </Link>
          ) : null}

          {canEdit ? (
            <Link
              href="/admin/docs"
              className="flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm text-sidebar-foreground/72 transition hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
            >
              <IconEdit className="size-4 text-sidebar-foreground/50" />
              <span className="flex-1">Редактор</span>
            </Link>
          ) : null}

          {canEdit ? (
            <Link
              href="/admin/users"
              className="flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm text-sidebar-foreground/72 transition hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
            >
              <IconUsers className="size-4 text-sidebar-foreground/50" />
              <span className="flex-1">Пользователи</span>
            </Link>
          ) : null}
        </nav>

        {userName || userPhoto ? (
          <div className="flex items-center gap-3 rounded-lg px-2 py-2">
            {userPhoto ? (
              // Bitrix24 photos come from the portal host, which is not known at build time.
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={userPhoto}
                alt=""
                referrerPolicy="no-referrer"
                className="size-9 shrink-0 rounded-full object-cover"
              />
            ) : (
              <span
                aria-hidden
                className="flex size-9 shrink-0 items-center justify-center rounded-full bg-sidebar-accent text-xs font-semibold text-sidebar-accent-foreground"
              >
                {userInitials(userName ?? "")}
              </span>
            )}
            <span className="min-w-0 flex-1 truncate text-sm font-medium text-sidebar-foreground">
              {userName}
            </span>
          </div>
        ) : null}

        <form action="/auth/logout" method="post" className="border-t border-sidebar-border pt-4">
          <button
            type="submit"
            className={cn(
              "group flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm text-sidebar-foreground/72 transition",
              "hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
            )}
          >
            <IconLogout className="size-4 text-sidebar-foreground/50 transition group-hover:text-primary" />
            <span className="flex-1 text-left">Выйти</span>
          </button>
        </form>
      </div>
    </aside>
  );
}
