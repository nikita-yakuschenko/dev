import { AppSidebar } from "@/components/app-sidebar";
import { SiteHeader } from "@/components/site-header";

type PortalShellProps = {
  children: React.ReactNode;
  canEdit?: boolean;
  userName?: string | null;
  userPhoto?: string | null;
  unread?: number;
};

export function PortalShell({
  children,
  canEdit = false,
  userName = null,
  userPhoto = null,
  unread = 0,
}: PortalShellProps) {
  return (
    <div data-testid="portal-shell" className="h-svh overflow-hidden lg:grid lg:grid-cols-[18rem_1fr]">
      <AppSidebar canEdit={canEdit} userName={userName} userPhoto={userPhoto} unread={unread} />
      <div className="flex h-svh min-w-0 flex-col overflow-hidden">
        <SiteHeader canEdit={canEdit} userName={userName} userPhoto={userPhoto} />
        <main className="min-h-0 flex-1 overflow-y-auto">
          <div className="w-full px-4 py-4 sm:px-6 lg:px-8">{children}</div>
        </main>
      </div>
    </div>
  );
}
