import { cookies } from "next/headers";

import { UsersPanel } from "@/components/admin/users-panel";
import { PortalShell } from "@/components/portal-shell";
import { isAdminAuthenticated, portalViewer, requireAdmin } from "@/lib/admin/auth";
import { sessionView } from "@/lib/admin/roles";
import { listPortalUsers, pagePortalUsers } from "@/lib/admin/user-directory";
import { session, sessionUserId } from "@/lib/session";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Пользователи",
  robots: { index: false, follow: false },
};

export default async function AdminUsersPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string; q?: string }>;
}) {
  await requireAdmin();
  const { page, q } = await searchParams;
  const shell = await portalViewer();

  const cookieStore = await cookies();
  const cookie = cookieStore.get(session)?.value;
  const currentUserId = sessionUserId(cookie) ?? null;
  // The role comes from the same check that grants editor rights: user.admin cached for five minutes.
  const view = await sessionView(cookie);
  const [technical, directory] = await Promise.all([
    isAdminAuthenticated(),
    listPortalUsers({ userId: currentUserId, isAdmin: view.role === "admin" }),
  ]);
  const { users, fromBitrix24 } = directory;

  const listed = pagePortalUsers(users, { q, page: Number(page ?? 1) });

  return (
    <PortalShell
      canEdit={shell.canEdit}
      userName={shell.name}
      userPhoto={shell.photo}
      unread={shell.unread}
    >
      <div className="flex flex-col gap-6">
        <header>
          <h1 className="text-3xl font-semibold tracking-tight">Пользователи</h1>
          <p className="mt-2 text-muted-foreground">Сотрудники портала и доступ к нему.</p>
        </header>

        <UsersPanel
          users={listed.rows}
          total={users.length}
          blocked={users.filter((user) => user.blocked).length}
          fromBitrix24={fromBitrix24}
          technical={technical}
          currentUserId={currentUserId}
          page={listed.page}
          pages={listed.pages}
          q={(q ?? "").trim()}
        />
      </div>
    </PortalShell>
  );
}
