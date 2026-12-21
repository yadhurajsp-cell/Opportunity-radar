import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/utils";

/** Sticker card (dark outline + hard shadow), the main container of the Signal Grid look. */
export function Card({ className, interactive, ...props }: ComponentProps<"div"> & { interactive?: boolean }) {
  return (
    <div
      className={cn("funky-card rounded-md bg-surface-container-lowest", interactive && "funky-card-hover", className)}
      {...props}
    />
  );
}

/** Quiet card: thin warm outline, for panels inside busier pages. */
export function Panel({ className, ...props }: ComponentProps<"div">) {
  return <div className={cn("rounded-md border border-outline-variant bg-surface-container-lowest", className)} {...props} />;
}

export function CardHeader({ title, description, action }: { title: string; description?: string; action?: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 border-b border-outline-variant px-gutter-lg pb-gutter-md pt-gutter-lg">
      <div>
        <h2 className="text-headline-sm font-semibold">{title}</h2>
        {description ? <p className="mt-1 text-body-md text-on-surface-variant">{description}</p> : null}
      </div>
      {action}
    </div>
  );
}

export function CardBody({ className, ...props }: ComponentProps<"div">) {
  return <div className={cn("px-gutter-lg py-gutter-lg", className)} {...props} />;
}

export function EmptyState({ title, body }: { title: string; body: string }) {
  return (
    <div className="flex flex-col items-center justify-center gap-1 rounded-[8px] border-2 border-dashed border-outline-variant bg-surface-container-low/60 px-6 py-8 text-center">
      <p className="text-title-sm font-semibold">{title}</p>
      <p className="max-w-sm text-body-md text-on-surface-variant">{body}</p>
    </div>
  );
}
