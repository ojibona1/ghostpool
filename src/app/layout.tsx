import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: new URL(
    process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000"
  ),
  title: "GhostPool — Dead-Pool-Aware Solana Backtester & Blink Agent",
  description:
    "Survivorship-bias-free Solana DEX strategy backtester and autonomous Blink execution agent powered by CoinGecko Analyst API.",
  applicationName: "GhostPool",
  icons: {
    icon: [{ url: "/ghostpool-icon.svg", type: "image/svg+xml" }],
    shortcut: ["/ghostpool-icon.svg"],
    apple: [{ url: "/ghostpool-icon.svg", type: "image/svg+xml" }],
  },
  openGraph: {
    type: "website",
    locale: "en_US",
    siteName: "GhostPool",
    title: "GhostPool — Dead-Pool-Aware Solana Backtester & Blink Agent",
    description:
      "Survivorship-bias-free Solana DEX strategy backtester and autonomous Blink execution agent powered by CoinGecko Analyst API.",
  },
  twitter: {
    card: "summary_large_image",
    title: "GhostPool — Dead-Pool-Aware Solana Backtester & Blink Agent",
    description:
      "Survivorship-bias-free Solana DEX strategy backtester and autonomous Blink execution agent powered by CoinGecko Analyst API.",
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}
