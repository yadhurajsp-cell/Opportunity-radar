import { requireUser } from "@/lib/auth";
import { Sidebar } from "@/components/app-shell/sidebar";
import { db } from "@/lib/db";
import { trackedCounts } from "@/lib/tracking/data";
import { unreadCount } from "@radar/catalog";
import { getPreferences } from "@/lib/preferences/data";

// Every page inside (app) requires a signed-in user. The check runs on the server.
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  const [counts, unread, prefs] = await Promise.all([trackedCounts(db, user.id), unreadCount(db, user.id), getPreferences(db, user.id)]);
  return (
    <div className="flex min-h-svh flex-col lg:flex-row">
      <Sidebar user={{ name: user.name, email: user.email, role: (user as { role?: string }).role ?? "user" }} counts={{ "/saved": counts.active, "/notifications": prefs.notifications.inApp ? unread : 0 }} />
      <div className="bg-radar-dots flex min-w-0 flex-1 flex-col">{children}</div>
    </div>
  );
}
