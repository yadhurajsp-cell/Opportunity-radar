import Link from "next/link";
import { Logo } from "@/components/brand";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="bg-radar-dots flex min-h-svh flex-col items-center px-6 py-8">
      <header className="flex w-full max-w-md items-center justify-between">
        <Logo />
        <Link href="/" className="text-label-md text-on-surface-variant hover:text-primary">
          Back to home
        </Link>
      </header>
      <main className="flex w-full flex-1 items-center justify-center py-10">
        <div className="funky-card w-full max-w-md rounded-md bg-surface-container-lowest p-8">{children}</div>
      </main>
    </div>
  );
}
