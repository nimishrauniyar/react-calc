import type { Metadata } from "next";
import localFont from "next/font/local";
import { GeistMono } from "geist/font/mono";
import { Sidebar } from "@/components/Sidebar";
import "./globals.css";

const matter = localFont({ src: "./fonts/matter.woff2", weight: "100 1000", variable: "--font-matter", display: "swap" });
const season = localFont({ src: "./fonts/season-vf.woff2", weight: "300 900", variable: "--font-season", display: "swap" });

export const metadata: Metadata = {
  title: "Integration Builder",
  description: "Point it at API docs, get a validated, tested, read-only integration client.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${matter.variable} ${season.variable} ${GeistMono.variable}`}>
      <body className="flex min-h-screen flex-col font-sans text-sm md:flex-row">
        <Sidebar />
        <main className="min-w-0 flex-1">{children}</main>
      </body>
    </html>
  );
}
