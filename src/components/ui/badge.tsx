import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

export const badgeVariants = cva(
  "inline-flex items-center gap-xs rounded-full font-label text-label-sm shrink-0",
  {
    variants: {
      variant: {
        primary:
          "px-md py-xs bg-light-primary-container text-light-on-primary-container border border-primary-90",
        success: "px-sm py-xs bg-success-container text-on-success-container",
        warning: "px-sm py-xs bg-warning-container text-on-warning-container",
        error: "px-sm py-xs bg-error-container text-on-error-container",
        neutral:
          "px-sm py-xs bg-light-surface-subtle text-light-on-surface-muted border border-light-outline",
        codePrimary: "px-sm py-xs rounded-xs font-code text-code-sm bg-light-primary text-light-on-primary",
        codeSecondary:
          "px-sm py-xs rounded-xs font-code text-code-sm bg-light-secondary text-light-on-secondary",
        codeSuccess:
          "px-sm py-xs rounded-xs font-code text-code-sm bg-success-container text-on-success-container",
      },
    },
    defaultVariants: {
      variant: "neutral",
    },
  }
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />;
}

