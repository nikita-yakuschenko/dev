import { DocsSearch } from "@/components/docs-search";
import Link from "next/link";
import { IconEdit, IconLogout } from "@tabler/icons-react";

import { McpStatusIndicator } from "@/components/mcp-status-indicator";
import { Button } from "@/components/ui/button";
import { userInitials } from "@/lib/utils";

type SiteHeaderProps = {
  canEdit?: boolean;
  userName?: string | null;
  userPhoto?: string | null;
};

export function SiteHeader({ canEdit = false, userName = null, userPhoto = null }: SiteHeaderProps) {
  const signedIn = canEdit || !!userName || !!userPhoto;

  return (
    <header className="sticky top-0 z-30 border-b border-border/80 bg-background/90 backdrop-blur-xl">
      <div className="relative flex h-16 items-center px-4 sm:px-6">
        <div className="z-10 flex shrink-0 items-center">
          <McpStatusIndicator />
        </div>

        <div className="pointer-events-none absolute inset-0 hidden items-center justify-center px-28 sm:px-36 md:flex">
          <div className="pointer-events-auto w-full max-w-2xl">
            <DocsSearch />
          </div>
        </div>

        <div className="z-10 ml-auto flex shrink-0 items-center gap-2">
          {canEdit ? (
            <Button asChild variant="outline" size="sm">
              <Link href="/admin/docs">
                <IconEdit className="size-4" />
                Редактор
              </Link>
            </Button>
          ) : null}

          {signedIn ? (
            <div className="flex items-center gap-2 lg:hidden">
              <div className="flex min-w-0 items-center gap-2">
                {userPhoto ? (
                  // Bitrix24 photos come from the portal host, which is not known at build time.
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={userPhoto}
                    alt=""
                    referrerPolicy="no-referrer"
                    className="size-8 shrink-0 rounded-full object-cover"
                  />
                ) : (
                  <span
                    aria-hidden
                    className="flex size-8 shrink-0 items-center justify-center rounded-full bg-accent text-xs font-semibold text-accent-foreground"
                  >
                    {userInitials(userName ?? "")}
                  </span>
                )}
                {userName ? (
                  <span className="max-w-24 truncate text-sm font-medium sm:max-w-40">
                    {userName}
                  </span>
                ) : null}
              </div>

              <form action="/auth/logout" method="post">
                <Button type="submit" variant="ghost" size="icon" aria-label="Выйти" title="Выйти">
                  <IconLogout className="size-4" />
                </Button>
              </form>
            </div>
          ) : null}
        </div>
      </div>
    </header>
  );
}
