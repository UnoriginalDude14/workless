import * as React from "react";
import { cn } from "@/lib/utils";
import { cva, type VariantProps } from "class-variance-authority";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-[var(--radius)] border font-sans text-[13px] font-medium transition-colors active:scale-[0.98] disabled:pointer-events-none disabled:opacity-40 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        default:
          "border-signal bg-signal text-signal-ink hover:bg-white/90",
        destructive:
          "border-brick-deep bg-brick-deep text-paper hover:bg-brick",
        outline:
          "border-rule-strong bg-transparent text-paper hover:bg-raised",
        secondary:
          "border-rule bg-surface text-paper hover:border-rule-strong hover:bg-raised",
        ghost:
          "border-transparent text-muted hover:bg-raised hover:text-paper",
        link:
          "border-transparent text-signal-text hover:underline",
      },
      size: {
        default: "h-9 px-3.5",
        sm: "h-7 px-2.5 text-[12px]",
        lg: "h-10 px-5 text-[14px]",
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
