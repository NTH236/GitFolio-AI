import type { SVGProps } from "react";

export interface BrandLogoProps extends Omit<SVGProps<SVGSVGElement>, "width" | "height"> {
  size?: number;
}

/**
 * Canonical GitFolio AI brand mark: a clean Folio document with folded corner
 * fused with a Git branch topology inside the #4F46E5 Indigo rounded badge.
 * Geometry and colors mirror src/app/icon.svg 1:1.
 */
export function BrandLogo({ size = 32, className, ...props }: BrandLogoProps) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
      className={className}
      {...props}
    >
      <rect width="32" height="32" rx="8" fill="#4F46E5" />
      <path
        d="M8.5 6.5H18.5L23.5 11.5V24C23.5 24.8284 22.8284 25.5 22 25.5H8.5C7.67157 25.5 7 24.8284 7 24V8C7 7.17157 7.67157 6.5 8.5 6.5Z"
        stroke="#FFFFFF"
        strokeWidth="1.75"
        strokeLinejoin="round"
      />
      <path
        d="M18.5 6.5V11.5H23.5"
        stroke="#C7D2FE"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="12" cy="12" r="1.75" fill="#FFFFFF" />
      <circle cx="12" cy="21" r="1.75" fill="#FFFFFF" />
      <circle cx="18.5" cy="16" r="1.75" fill="#C7D2FE" />
      <path d="M12 13.75V19.25" stroke="#FFFFFF" strokeWidth="1.75" strokeLinecap="round" />
      <path
        d="M18.5 17.75C18.5 19.6 16.5 20.5 13.75 20.5"
        stroke="#C7D2FE"
        strokeWidth="1.75"
        strokeLinecap="round"
      />
    </svg>
  );
}

