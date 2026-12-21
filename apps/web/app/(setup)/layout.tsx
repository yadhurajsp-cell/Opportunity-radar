import { requireUser } from "@/lib/auth";
import { Logo } from "@/components/brand";

// Onboarding gets a focused layout without the sidebar, but still requires a session.
export default async function SetupLayout({ children }: { children: React.ReactNode }) {
  await requireUser();
  return (
    <div className="bg-radar-dots min-h-svh">
      <header className="border-b-2 border-on-surface bg-surface-container-lowest">
        <div className="mx-auto flex h-16 max-w-2xl items-center px-6">
          <Logo href="/home" />
        </div>
      </header>
      <main className="mx-auto max-w-2xl px-6 pb-16">{children}</main>
    </div>
  );
}
