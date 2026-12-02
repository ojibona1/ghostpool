"use client";

import { ExternalLink } from "lucide-react";

/**
 * CoinGecko API data attribution link displayed wherever CoinGecko market
 * or onchain pool data is rendered, following CoinGecko's attribution guide.
 */
export function CoinGeckoAttribution({ className = "" }: { className?: string }) {
  return (
    <a
      href="https://www.coingecko.com?utm_source=ghostpool&utm_medium=referral"
      target="_blank"
      rel="noreferrer"
      className={`inline-flex items-center gap-1 text-[11px] font-medium text-slate-400 transition hover:text-slate-700 ${className}`}
    >
      <span>Data provided by CoinGecko</span>
      <ExternalLink className="h-2.5 w-2.5" />
    </a>
  );
}
