import type { Metadata } from "next";
import { Geist, JetBrains_Mono } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const jetbrainsMono = JetBrains_Mono({
  variable: "--font-jetbrains-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "RogueLens: incident response for rogue AI agents",
  description:
    "RogueLens reads a misbehaving agent's decision history, matches bad calls to recent prompt and tool changes, names the likely cause, and freezes the agent until a person approves a fix.",
  openGraph: {
    title: "RogueLens",
    description: "Incident response for AI agents that start making wrong decisions.",
    type: "website",
  },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${geistSans.variable} ${jetbrainsMono.variable} antialiased`}>
      <body className="min-h-dvh">{children}</body>
    </html>
  );
}
