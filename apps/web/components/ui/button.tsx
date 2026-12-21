import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

export const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-[8px] font-semibold disabled:cursor-not-allowed disabled:opacity-50 [&_svg]:size-4 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        // Sticker buttons: dark outline + hard shadow.
        primary: "funky-btn bg-primary text-on-primary hover:bg-primary-container",
        secondary: "funky-btn bg-surface-container-lowest text-on-surface hover:bg-surface-container-low",
        mint: "funky-btn bg-secondary-container text-on-secondary-container",
        // Flat buttons for dense rows and forms.
        solid: "bg-primary text-on-primary hover:bg-primary-container transition-colors",
        outline:
          "border border-outline-variant bg-surface-container-lowest text-on-surface hover:border-primary hover:text-primary transition-colors",
        ghost: "text-on-surface hover:bg-surface-container-low transition-colors",
        danger: "funky-btn bg-error text-white",
      },
      size: {
        sm: "h-8 px-3 text-label-md",
        md: "h-10 px-4 text-label-lg",
        lg: "h-12 px-5 text-body-lg",
      },
    },
    defaultVariants: { variant: "primary", size: "md" },
  },
);

type ButtonProps = ComponentProps<"button"> & VariantProps<typeof buttonVariants> & { asChild?: boolean };

export function Button({ className, variant, size, asChild, ...props }: ButtonProps) {
  const Comp = asChild ? Slot : "button";
  return <Comp className={cn(buttonVariants({ variant, size }), className)} {...props} />;
}
