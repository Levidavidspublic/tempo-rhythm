import type * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";
import { Slot } from "radix-ui";

const buttonVariants = cva(
  "inline-flex shrink-0 cursor-pointer items-center justify-center gap-2 rounded-md border border-transparent text-sm font-semibold whitespace-nowrap transition-shadow disabled:cursor-not-allowed disabled:border-border disabled:bg-muted disabled:text-muted-foreground disabled:shadow-none aria-invalid:border-destructive [&_svg]:pointer-events-none [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        default:
          "bg-primary text-primary-foreground shadow-raise hover:bg-primary/90 hover:shadow-float",
        destructive:
          "bg-destructive text-destructive-foreground shadow-raise hover:bg-destructive/90",
        outline:
          "border-input bg-card text-foreground shadow-raise hover:bg-accent hover:text-accent-foreground aria-pressed:border-primary aria-pressed:bg-accent-wash aria-pressed:text-primary aria-[current=page]:border-primary aria-[current=page]:bg-accent-wash aria-[current=page]:text-primary",
        secondary: "bg-secondary text-secondary-foreground hover:bg-accent",
        ghost:
          "text-foreground hover:bg-accent hover:text-accent-foreground aria-pressed:bg-accent-wash aria-pressed:text-primary aria-[current=page]:bg-accent-wash aria-[current=page]:text-primary",
        link: "text-primary underline decoration-1 underline-offset-4 hover:decoration-2",
      },
      size: {
        default: "h-10 px-4 py-2 has-[>svg]:px-3 [&_svg:not([class*='size-'])]:size-4",
        xs: "h-6 gap-1 px-2 text-xs has-[>svg]:px-1.5 [&_svg:not([class*='size-'])]:size-3",
        sm: "h-9 gap-1.5 px-3 has-[>svg]:px-2.5 [&_svg:not([class*='size-'])]:size-4",
        lg: "h-11 px-8 has-[>svg]:px-6 [&_svg:not([class*='size-'])]:size-4",
        // A thumb-sized control whose words may wrap on a phone. The Workspace uses this one. Its icons keep the size they are given.
        touch: "min-h-11 min-w-11 px-4 py-2 text-base/snug whitespace-normal",
        icon: "size-10 [&_svg:not([class*='size-'])]:size-4",
        "icon-xs": "size-6 [&_svg:not([class*='size-'])]:size-3",
        "icon-sm": "size-8 [&_svg:not([class*='size-'])]:size-4",
        "icon-lg": "size-11 [&_svg:not([class*='size-'])]:size-4",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
);

export type ButtonProps = React.ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean;
  };

function Button({
  className,
  variant = "default",
  size = "default",
  asChild = false,
  ...props
}: ButtonProps) {
  const Comp = asChild ? Slot.Root : "button";

  return (
    <Comp
      data-slot="button"
      data-variant={variant}
      data-size={size}
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  );
}

export { Button, buttonVariants };
