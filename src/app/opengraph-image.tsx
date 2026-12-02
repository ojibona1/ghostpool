import { ImageResponse } from "next/og";

export const alt = "GhostPool — Dead-Pool-Aware Solana Backtester & Blink Agent";
export const size = {
  width: 1200,
  height: 630,
};
export const contentType = "image/png";

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "64px 72px",
          backgroundColor: "#0b0e11",
          backgroundImage:
            "radial-gradient(ellipse 80% 70% at 50% 105%, rgba(184, 86, 36, 0.45) 0%, rgba(99, 43, 16, 0.22) 45%, transparent 78%)",
          color: "#f9fafb",
          fontFamily: "system-ui, -apple-system, sans-serif",
        }}
      >
        {/* Top Row: Brand Mark + Pill */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "18px" }}>
            <div
              style={{
                width: "64px",
                height: "64px",
                borderRadius: "16px",
                backgroundColor: "#080808",
                border: "1px solid #232a35",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                backgroundImage:
                  "radial-gradient(circle at 50% 100%, #b85624 0%, #632b10 45%, #080808 85%)",
              }}
            >
              <svg width="38" height="38" viewBox="220 220 360 360" fill="none">
                <path
                  fillRule="evenodd"
                  clipRule="evenodd"
                  d="M400 220C300.589 220 220 300.589 220 400V580L292 524L346 580L400 524L454 580L508 524L580 580V400C580 300.589 499.411 220 400 220ZM336 392C353.673 392 368 377.673 368 360C368 342.327 353.673 328 336 328C318.327 328 304 342.327 304 360C304 377.673 318.327 392 336 392ZM464 392C481.673 392 496 377.673 496 360C496 342.327 481.673 328 464 328C446.327 328 432 342.327 432 360C432 377.673 446.327 392 464 392ZM324 446H476V476H324V446Z"
                  fill="white"
                />
              </svg>
            </div>
            <span
              style={{
                fontSize: "34px",
                fontWeight: 700,
                letterSpacing: "-0.02em",
                color: "#f9fafb",
              }}
            >
              GhostPool
            </span>
          </div>

          <div
            style={{
              display: "flex",
              alignItems: "center",
              padding: "10px 22px",
              borderRadius: "9999px",
              backgroundColor: "rgba(59, 130, 246, 0.16)",
              border: "1px solid rgba(96, 165, 250, 0.35)",
              color: "#60a5fa",
              fontSize: "20px",
              fontWeight: 600,
            }}
          >
            Solana DEX Intelligence
          </div>
        </div>

        {/* Main Headline */}
        <div style={{ display: "flex", flexDirection: "column", gap: "18px" }}>
          <div
            style={{
              fontSize: "58px",
              fontWeight: 700,
              lineHeight: 1.1,
              letterSpacing: "-0.03em",
              color: "#f9fafb",
              maxWidth: "960px",
            }}
          >
            Dead-Pool-Aware Solana Backtester &amp; Blink Agent
          </div>
          <div
            style={{
              fontSize: "26px",
              lineHeight: 1.4,
              color: "#9ca3af",
              maxWidth: "900px",
            }}
          >
            Survivorship-bias-free strategy simulation, rug risk forensics, and autonomous Jupiter swap execution.
          </div>
        </div>

        {/* Bottom Metadata Row */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: "24px",
            fontSize: "20px",
            color: "#8b94a3",
          }}
        >
          <span>CoinGecko Analyst Feed</span>
          <span>·</span>
          <span>Solana Actions / Blinks</span>
          <span>·</span>
          <span>Jupiter v1 Swaps</span>
        </div>
      </div>
    ),
    {
      ...size,
    }
  );
}
