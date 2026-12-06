import * as React from "react";
import { cn } from "@/lib/utils";
import { cva, type VariantProps } from "class-variance-authority";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-[var(--radius)] border font-mono text-[11px] font-semibold uppercase tracking-[0.12em] transition-all active:scale-[0.98] disabled:pointer-events-none disabled:opacity-40 [&_svg]:pointer-events-none [&_svg]:size-3.5 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        default:
          "border-signal bg-signal text-signal-ink hover:bg-signal-hot hover:shadow-[0_0_20px_-4px_rgba(255,212,0,0.65)]",
        destructive:
          "border-brick/60 bg-brick/10 text-brick hover:bg-brick hover:text-paper",
        outline:
          "border-rule-strong bg-surface/80 text-paper hover:border-signal hover:text-signal",
        secondary:
          "border-rule-strong bg-raised text-paper hover:border-signal/60 hover:text-signal",
        ghost:
          "border-transparent text-muted hover:bg-raised hover:text-paper",
        link:
          "border-transparent text-signal-text normal-case tracking-normal hover:underline",
      },
      size: {
        default: "h-9 px-3.5",
        sm: "h-7.5 px-2.5 text-[10.5px]",
        lg: "h-10 px-5 text-[11.5px]",
        icon: "h-8 w-8 px-0",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, ...props }, ref) => {
    return (
      <button
        className={cn(buttonVariants({ variant, size, className }))}
        ref={ref}
        {...props}
      />
    );
  }
);
Button.displayName = "Button";

export { Button, buttonVariants };
