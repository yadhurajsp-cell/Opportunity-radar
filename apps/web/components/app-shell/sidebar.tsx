"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { Bell, Bookmark, CalendarDays, Compass, Home, Map as MapIcon, Menu, Settings, Shield, X, Database } from "lucide-react";
import { Logo } from "@/components/brand";
import { SignOutButton } from "./sign-out-button";
import { cn } from "@/lib/utils";

// Pages not built yet are shown as disabled with the milestone that delivers them,
// so no control in the UI pretends to do something it can't.
const NAV = [
  { href: "/home", label: "Home", icon: Home, ready: true },
  { href: "/explore", label: "Explore", icon: Compass, ready: true },
  { href: "/map", label: "Map", icon: MapIcon, ready: true },
  { href: "/saved", label: "Saved", icon: Bookmark, ready: true },
  { href: "/calendar", label: "Deadlines", icon: CalendarDays, ready: true },
  { href: "/notifications", label: "Notifications", icon: Bell, ready: true },
  { href: "/sources", label: "Sources", icon: Database, ready: true },
  { href: "/settings", label: "Settings", icon: Settings, ready: true },
] as const;

type User = { name: string; email: string; role: string; subtitle?: string };

function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join("");
}

function NavList({ role, onNavigate, counts }: { role: string; onNavigate?: () => void; counts?: Record<string, number> }) {
  const pathname = usePathname();
  const items =
    role === "admin" ? [...NAV, { href: "/admin", label: "Admin", icon: Shield, ready: true as const }] : NAV;
  return (
    <nav aria-label="Main" className="flex flex-col gap-1">
      {items.map((item) => {
        const Icon = item.icon;
        const active = pathname === item.href || pathname.startsWith(item.href + "/");
        if (!item.ready) {
          return (
            <span
              key={item.href}
              aria-disabled="true"
              title={`Arrives in Milestone ${"milestone" in item ? item.milestone : ""}`}
              className="flex cursor-not-allowed items-center gap-3 rounded-[8px] border-2 border-transparent px-3 py-2 text-body-md text-on-surface-variant/60"
            >
              <Icon className="size-[18px]" aria-hidden="true" />
              {item.label}
              <span className="ml-auto rounded-[6px] bg-surface-container px-1.5 py-0.5 font-mono text-[10px] uppercase text-on-surface-variant">
                Soon
              </span>
            </span>
          );
        }
        return (
          <Link
            key={item.href}
            href={item.href}
            onClick={onNavigate}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex items-center gap-3 rounded-[8px] border-2 px-3 py-2 text-body-md transition-colors",
              active
                ? "border-on-surface bg-secondary-container font-semibold text-on-secondary-container"
                : "border-transparent text-on-surface hover:bg-surface-container-low",
            )}
          >
            <Icon className="size-[18px]" aria-hidden="true" />
            {item.label}
            {counts?.[item.href] ? (
              <span className="ml-auto rounded-full border-2 border-on-surface bg-surface-container-lowest px-1.5 font-mono text-[11px] font-semibold text-on-surface">
                {counts[item.href]}
                <span className="sr-only">{item.href === "/notifications" ? " unread" : " tracked"}</span>
              </span>
            ) : null}
          </Link>
        );
      })}
    </nav>
  );
}

function UserBlock({ user }: { user: User }) {
  return (
    <div className="flex flex-col gap-3 border-t-2 border-on-surface px-4 py-4">
      <div className="flex items-center gap-3">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-[8px] border-2 border-on-surface bg-primary font-mono text-mono-sm text-on-primary">
          {initials(user.name) || "?"}
        </span>
        <div className="min-w-0">
          <p className="truncate text-title-sm font-semibold">{user.name}</p>
          <p className="truncate text-body-sm text-on-surface-variant">{user.subtitle ?? user.email}</p>
        </div>
      </div>
      <SignOutButton />
    </div>
  );
}

export function Sidebar({ user, counts }: { user: User; counts?: Record<string, number> }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      {/* Desktop rail */}
      <aside className="sticky top-0 hidden h-svh w-60 shrink-0 flex-col border-r-2 border-on-surface bg-surface-container-lowest lg:flex">
        <div className="flex h-16 items-center border-b-2 border-on-surface px-4">
          <Logo href="/home" />
        </div>
        <div className="flex-1 overflow-y-auto px-2 py-3">
          <NavList counts={counts} role={user.role} />
        </div>
        <UserBlock user={user} />
      </aside>

      {/* Mobile top bar + drawer */}
      <div className="sticky top-0 z-30 flex h-14 items-center justify-between border-b-2 border-on-surface bg-surface-container-lowest px-4 lg:hidden">
        <Logo href="/home" />
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="flex size-10 items-center justify-center rounded-[8px] border-2 border-on-surface"
          aria-label="Open menu"
          aria-expanded={open}
        >
          <Menu className="size-5" aria-hidden="true" />
        </button>
      </div>
      {open ? (
        <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true" aria-label="Menu">
          <button type="button" className="absolute inset-0 bg-on-surface/40" aria-label="Close menu" onClick={() => setOpen(false)} />
          <div className="absolute inset-y-0 left-0 flex w-72 flex-col border-r-2 border-on-surface bg-surface-container-lowest">
            <div className="flex h-14 items-center justify-between border-b-2 border-on-surface px-4">
              <Logo href="/home" />
              <button type="button" onClick={() => setOpen(false)} className="flex size-9 items-center justify-center" aria-label="Close menu">
                <X className="size-5" aria-hidden="true" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto px-2 py-3">
              <NavList counts={counts} role={user.role} onNavigate={() => setOpen(false)} />
            </div>
            <UserBlock user={user} />
          </div>
        </div>
      ) : null}
    </>
  );
}
