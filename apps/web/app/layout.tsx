import type { Metadata, Viewport } from "next";
import { Geist, JetBrains_Mono } from "next/font/google";
import "./globals.css";
import { DotField } from "@/components/DotField";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const jetbrainsMono = JetBrains_Mono({ variable: "--font-jetbrains-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "RogueLens: find out why your AI agent went wrong",
  description:
    "RogueLens investigates AI agents that make bad decisions, finds the change behind them, and freezes the risky tool until a person approves a fix.",
};

export const viewport: Viewport = {
  themeColor: "#050506",
  colorScheme: "dark",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    
    <html
      lang="en"
      className={`${geistSans.variable} ${jetbrainsMono.variable} bg-background`}
      suppressHydrationWarning
    >
      <body className="text-foreground antialiased" suppressHydrationWarning>
        {/* One global particle background, fixed behind every section and the footer. */}
        <DotField />
        {children}
      </body>
    </html>
  );
}