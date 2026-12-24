import type { Metadata } from "next";
import localFont from "next/font/local";
import { LocaleProvider } from "@/components/i18n/LocaleProvider";
import "./globals.css";

const inter = localFont({
  src: "./fonts/inter-latin.woff2",
  weight: "100 900",
  variable: "--font-inter",
  display: "swap",
});

const jetbrainsMono = localFont({
  src: "./fonts/jetbrains-mono-latin.woff2",
  weight: "100 800",
  variable: "--font-jetbrains-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: "GitFolio AI — Turn Your GitHub Repos Into a Job-Ready CV, README & Portfolio",
  description:
    "Automated Technical CV, Developer Portfolio & README.md Generator grounded in your real GitHub repositories.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${inter.variable} ${jetbrainsMono.variable}`}>
      <body className="min-h-screen bg-light-background text-light-on-background font-body antialiased">
        <LocaleProvider>{children}</LocaleProvider>
      </body>
    </html>
  );
}

