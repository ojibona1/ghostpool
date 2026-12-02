<p align="center">
  <img src="public/ghostpool-banner.svg" alt="GhostPool Banner" width="1500" height="500" />
</p>

<h1><img src="public/ghostpool-icon.svg" alt="GhostPool" width="32" height="32" align="absmiddle" /> GhostPool</h1>

**Know if a Solana trading idea actually works — before you risk real money.**

Most crypto backtesting tools have a hidden flaw: they quietly delete tokens that failed or got rug-pulled. Because only the survivors remain in the data, almost any strategy looks profitable on paper. When you trade it live, reality hits hard.

**GhostPool** brings dead and rugged Solana pools back into the picture. Powered by live and historical **CoinGecko** onchain data, GhostPool lets you explore the real Solana market, test plain-English trading ideas against actual rug-pull risk, set alerts for safer opportunities, and trade directly from your own wallet.

![GhostPool Market Overview](docs/screenshots/overview.png)

---

## The Problem vs. GhostPool

| What Usually Happens | What GhostPool Does |
| --- | --- |
| **Fake Backtest Wins:** Dead tokens are erased from history, making risky strategies look 10x better than they are. | **Honest Reality Checks:** Compares *Ignoring Rugs* vs. *Real World (With Rugs)* side by side, then suggests safer filters. |
| **Guesswork on New Pools:** Traders jump into pools without noticing sudden liquidity drains. | **Early Warning Signals:** Tracks pool survival rates, reserve depth, and liquidity removals in one clear view. |
| **Too Many Tabs:** Switching between charts, scanners, AI chats, and swap sites slows you down. | **All-in-One Workspace:** Research with **Ghost**, inspect live charts, review alerts, and swap without leaving the app. |

---

## How It Works

### 1. See the Full Market (Not Just the Survivors)
Open **Overview** to see how Solana's long-tail market is behaving over the last **24H**, **7D**, **30D**, or **ALL** time — including how many pools survived, how many died or rugged, and whether liquidity is flowing in or getting pulled out.

### 2. Ask Ghost in Plain English
You don't need to know how to code or read complex trading formulas. Ask **Ghost** a normal question — like *"Do I make money buying brand new coins?"* or *"Help me build a safer strategy"* — and Ghost checks real pool history, shows you where rugs hurt performance, and helps you save and watch a safer version.

![Ghost AI Agent Workspace](docs/screenshots/ghost-agent.png)

### 3. Inspect Charts, Liquidity Safety & Swap
Click any pool to open its live chart, recent trades, and **LP Safety Summary** (showing whether liquidity has been pulled). Connect your Solana wallet (such as SafePal, Phantom, Solflare, Jupiter, or Trust) to swap directly via Jupiter — with an extra safety confirmation prompt if a pool is flagged as dead or rugged.

### 4. Stay Updated with Strategy Alerts
Turn any saved strategy into a watcher. Whenever matching pools appear, they show up under **Alerts** alongside your connected wallet drawer so you can review and act on your own terms.

| Connected Wallet + Pool Terminal | Active Strategy Alerts |
| --- | --- |
| ![Pool Terminal with SafePal Wallet](docs/screenshots/pool-wallet.png) | ![Active Strategy Alerts](docs/screenshots/alerts.png) |

---

## How CoinGecko API is Used

GhostPool relies on the **CoinGecko Analyst API** (`pro-api.coingecko.com`) as its core market and onchain data backbone:
- **Solana Pool Discovery (`onchain/networks/solana/...`)**: Ingests both thriving and dead/low-liquidity pools across Raydium, Orca, Pump.fun, and other Solana DEXs so backtests avoid survivorship bias.
- **Historical OHLCV Candles**: Fetches hourly price and volume history for every tracked pool to power both the TradingView terminal and realistic strategy simulations.
- **Liquidity Add/Remove Forensics**: Tracks onchain pool trades and liquidity events to detect sudden LP drains that bypass normal stop-losses.
- **Live SOL Pricing**: Powers real-time USD portfolio valuation in the connected wallet drawer.
- **Attribution**: All CoinGecko-powered views include a visible **"Data provided by CoinGecko"** link to `https://www.coingecko.com`.

## How Solana is Used

- **Solana Long-Tail DEX Coverage**: Analyzes 1,300+ Solana DEX pools across Raydium, Orca, Pump.fun, and more.
- **Non-Custodial Wallet Signing**: Connects directly to Solana wallets via **Wallet Standard** and legacy providers (`SafePal`, `Phantom`, `Solflare`, `Jupiter`, `Trust`) to read SOL/SPL balances and sign `VersionedTransaction` swaps.
- **Jupiter Swap v1 Integration**: Fetches live bidirectional swap quotes and builds serialized Solana swap transactions routed through **Jupiter** (`lite-api.jup.ag/swap/v1`), broadcast over Solana Mainnet-Beta RPC.
- **Solana Actions Compatibility**: Exposes `/api/actions/trade` and `/api/actions/quote` endpoints with `actions.json` support.

## Built During Hackathon (Dec 1 – Dec 2)

GhostPool was built from scratch during **Long Tail: A CoinGecko API Hackathon on Solana** (December 1–2):
- **Dec 1**: Core LibSQL/Drizzle schema, CoinGecko Analyst ingestion pipeline, and survivorship-bias-free backtest engine.
- **Dec 2**: Streaming Ghost AI agent + Skills (`Strategy Builder`, `Dead-Pool Backtester`), multi-session chat, TradingView + bidirectional Jupiter swap terminal, Wallet Standard signing, responsive dark/light UI, and Strategy management.

---

## Under the Hood

For judges and developers inspecting the stack:

```mermaid
flowchart LR
  UI["Next.js 15 App Router UI\n(Tailwind v4 · Recharts · lightweight-charts)"]
  API["API Routes\n(/api/chat · /api/pools · /api/strategies · /api/actions/*)"]
  Agent["Ghost Agent & Backtester\n(DeepSeek · Strategy Rules · Plugins)"]
  DB["Local SQLite / LibSQL\n(data/ghostpool.db)"]
  Ext["External Data & Swaps\n(CoinGecko Analyst API · Jupiter v1 · Solana RPC)"]

  UI --> API
  API --> Agent
  API --> DB
  Agent --> DB
  Agent --> Ext
  API --> Ext
```

---

## Project Structure

```text
ghostpool/
├── data/                         # Local SQLite database (gitignored)
├── docs/screenshots/             # Product screenshots
├── public/                       # Brand icon, wallet logos, Solana Actions manifest
├── src/
│   ├── app/
│   │   ├── api/                  # Backend endpoints (chat, pools, strategies, wallet, watcher, actions)
│   │   ├── globals.css           # Light & dark theme styling
│   │   ├── layout.tsx            # Metadata, favicon, OpenGraph config
│   │   ├── opengraph-image.tsx   # Social preview card
│   │   └── page.tsx              # Main application shell
│   ├── components/               # Modular UI views (charts, wallet drawer, sidebar, strategies)
│   ├── db/                       # Database schema & connection setup
│   ├── lib/                      # CoinGecko feed, backtest engine, Ghost agent, wallet signing
│   ├── scripts/                  # Data ingestion CLI script
│   └── types/                    # Shared TypeScript types
├── drizzle.config.ts
├── next.config.ts
├── package.json
└── tsconfig.json
```

---

## Run Locally

### 1. Install dependencies

```bash
npm install
```

### 2. Add your API keys

```bash
cp .env.example .env.local
```

Fill in `.env.local`:

```env
COINGECKO_API_KEY=your_coingecko_analyst_api_key
DEEPSEEK_API_KEY=your_deepseek_api_key
SOLANA_CLUSTER=mainnet-beta
SOLANA_RPC_URL=https://api.mainnet-beta.solana.com
DATABASE_URL=file:./data/ghostpool.db
# For Vercel / Turso hosted LibSQL:
# DATABASE_URL=libsql://your-db-name.turso.io
# DATABASE_AUTH_TOKEN=your_turso_auth_token
```

### 3. Load initial Solana pools & start the app

```bash
npm run ingest
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

---

## Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start the local app |
| `npm run build` | Build for production |
| `npm test` | Run unit tests |
| `npm run ingest` | Fetch Solana pool & price history from CoinGecko |
| `npm run db:push` | Sync database schema |
