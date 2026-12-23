import { clsx, type ClassValue } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

/**
 * Custom tailwind-merge instance aware of the Stitch design-system fontSize tokens
 * defined in tailwind.config.ts so utilities like `text-label-sm` never collide with
 * and strip text-color classes like `text-light-on-primary`.
 */
const customTwMerge = extendTailwindMerge({
  extend: {
    classGroups: {
      "font-size": [
        "text-display-lg",
        "text-display-lg-mobile",
        "text-display-md",
        "text-display-md-mobile",
        "text-headline-lg",
        "text-headline-md",
        "text-title-md",
        "text-body-lg",
        "text-body-md",
        "text-label-lg",
        "text-label-sm",
        "text-code-md",
        "text-code-sm",
      ],
    },
  },
});

export function cn(...inputs: ClassValue[]): string {
  return customTwMerge(clsx(inputs));
}
