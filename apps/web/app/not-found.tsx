import Link from "next/link";
import { Compass } from "lucide-react";

export const metadata = { title: "Page not found" };

export default function NotFound() {
  return (
    <main className="bg-radar-dots flex min-h-svh flex-col items-center justify-center gap-4 px-gutter-lg py-gutter-lg text-center">
      <span className="funky-card flex size-14 items-center justify-center bg-secondary-container">
        <Compass aria-hidden className="size-7" />
      </span>
      <h1 className="text-headline-md font-semibold">Page not found</h1>
      <p className="max-w-[46ch] text-body-md text-on-surface-variant">
        Nothing lives at this address. The opportunity may have been folded into another listing, or the link may be
        mistyped.
      </p>
      <div className="flex flex-wrap items-center justify-center gap-3">
        <Link href="/home" className="funky-btn rounded-md bg-primary px-4 py-2 text-label-lg font-semibold text-on-primary">
          Go to Home
        </Link>
        <Link href="/explore" className="funky-btn rounded-md bg-surface-container-lowest px-4 py-2 text-label-lg font-semibold">
          Explore opportunities
        </Link>
      </div>
    </main>
  );
}
