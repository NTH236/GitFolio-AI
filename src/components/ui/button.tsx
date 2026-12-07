import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

export const buttonVariants = cva(
  "inline-flex items-center justify-center gap-sm rounded font-label text-label-lg transition-colors duration-state-change ease-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50",
  {
    variants: {
      variant: {
        primary: "bg-light-primary text-light-on-primary hover:bg-indigo-hover",
        github:
          "bg-light-secondary text-light-on-secondary hover:opacity-90 transition-opacity",
        secondary:
          "bg-light-surface text-light-on-surface border border-light-outline hover:bg-light-surface-subtle hover:border-light-outline-strong",
        ghost:
          "text-light-on-surface-muted hover:text-light-on-surface hover:bg-light-surface-subtle",
        icon: "bg-light-surface text-light-on-surface-muted border border-light-outline hover:text-light-on-surface hover:bg-light-surface-subtle rounded-sm",
      },
      size: {
        sm: "px-md py-xs text-label-sm",
        md: "px-lg py-sm",
        lg: "px-xl py-md",
        icon: "w-8 h-8 p-0",
      },
    },
    defaultVariants: {
      variant: "primary",
      size: "md",
    },
  }
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, type = "button", ...props }, ref) => {
    return (
      <button
        ref={ref}
        type={type}
        className={cn(buttonVariants({ variant, size }), className)}
        {...props}
      />
    );
  }
);

Button.displayName = "Button";

