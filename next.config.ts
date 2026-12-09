import type { NextConfig } from "next";

const PDFKIT_STANDARD_FONT_GLOBS = [
  "./node_modules/.pnpm/pdfkit*/node_modules/pdfkit/js/standard-fonts/**/*",
  "./node_modules/pdfkit/js/standard-fonts/**/*",
];

const nextConfig: NextConfig = {
  output: "standalone",
  serverExternalPackages: ["@react-pdf/renderer", "pdfkit"],
  outputFileTracingIncludes: {
    "/api/portfolio/cv-pdf": PDFKIT_STANDARD_FONT_GLOBS,
    "/u/[username]/cv.pdf": PDFKIT_STANDARD_FONT_GLOBS,
  },
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "avatars.githubusercontent.com",
      },
    ],
  },
};

export default nextConfig;
