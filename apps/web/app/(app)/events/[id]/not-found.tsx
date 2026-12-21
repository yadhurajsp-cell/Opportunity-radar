import Link from "next/link";

export default function EventNotFound() {
  return (
    <div className="mx-auto flex max-w-xl flex-col items-center gap-3 px-gutter-lg py-24 text-center">
      <h1 className="text-headline-md font-bold">We can't find that opportunity</h1>
      <p className="text-body-lg text-on-surface-variant">It may have been removed by its source, or the link is wrong.</p>
      <Link href="/explore" className="funky-btn rounded-md bg-primary px-4 py-2 text-label-lg font-semibold text-on-primary">
        Back to Explore
      </Link>
    </div>
  );
}
