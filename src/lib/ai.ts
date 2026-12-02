import type { BacktestResult } from "./backtester";
import {
  DiagnosisResultSchema,
  StrategyASTSchema,
  type DiagnosisResult,
  type StrategyAST,
} from "./strategy-schema";

const DEEPSEEK_API_URL = "https://api.deepseek.com/chat/completions";
const DEFAULT_DEEPSEEK_MODEL = process.env.DEEPSEEK_MODEL || "deepseek-v4-flash";

async function callDeepSeekJson<T>(
  systemPrompt: string,
  userPrompt: string,
  schema: { parse: (val: unknown) => T }
): Promise<T> {
  const apiKey = process.env.DEEPSEEK_API_KEY;
  if (!apiKey) {
    throw new Error("DEEPSEEK_API_KEY is not set in .env.local");
  }

  const res = await fetch(DEEPSEEK_API_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: DEFAULT_DEEPSEEK_MODEL,
      temperature: 0.2,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: userPrompt },
      ],
    }),
  });

  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`DeepSeek API ${res.status}: ${text.slice(0, 200)}`);
  }

  const json = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const content = json.choices?.[0]?.message?.content;
  if (!content) {
    throw new Error("DeepSeek returned an empty response");
  }

  return schema.parse(JSON.parse(content));
}

export async function parseStrategyPrompt(prompt: string): Promise<StrategyAST> {
  const system = `You are Ghost, a friendly Solana market assistant. The user may write in casual, everyday English with zero trading jargon (e.g. "do I make money buying brand new coins and selling at 2x?" or "find safe coins that dipped today").
Infer their intent and convert it into a valid JSON object matching this exact schema, filling in sensible defaults whenever they omit numbers:
{
  "name": string,
  "entry": {
    "minPoolAgeHours": number (>= 0, default 1; use 0-1 for "brand new", 12+ for "safe/established"),
    "maxPoolAgeHours": number (optional),
    "minReserveUsd": number (>= 0, default 50000; use 150000+ for "safe"),
    "minVolumeToReserveRatio": number (>= 0, default 0.2),
    "dipPercent24h": number (0-99, optional; e.g. 15 if they mention "dip" or "drop"),
    "requireNoMajorLpRemoval": boolean (default false; true if they mention "safe" or "avoid rugs")
  },
  "exit": {
    "takeProfitPct": number (> 0, default 50; e.g. 100 for "2x"),
    "stopLossPct": number (> 0 and <= 95, default 25),
    "maxHoldHours": number (> 0, default 72)
  },
  "positionSizeUsd": number (> 0, default 500),
  "slippageBps": number (0-2000, default 150)
}
Respond ONLY with valid JSON.`;

  return callDeepSeekJson(
    system,
    `Translate this casual user message into StrategyAST JSON:\n"${prompt}"`,
    StrategyASTSchema
  );
}

export async function diagnoseAndTuneStrategy(
  prompt: string,
  originalAst: StrategyAST,
  naive: BacktestResult,
  reality: BacktestResult
): Promise<DiagnosisResult> {
  const worstTrades = [...reality.trades]
    .sort((a, b) => a.pnlUsd - b.pnlUsd)
    .slice(0, 8)
    .map((t) => ({
      pool: t.poolName,
      status: t.poolStatus,
      exitReason: t.exitReason,
      returnPct: Math.round(t.returnPct * 10) / 10,
    }));

  const system = `You are Ghost, a concise, professional Solana market analyst. Explain clearly (avoiding internal field names like AST or minPoolAgeHours, and never using em dashes or emojis) why dead or rugged pools changed the user's results.
Return ONLY a valid JSON object matching:
{
  "summary": string (1-2 concise, professional sentences explaining what happened and how your safer adjustment helps),
  "failurePatterns": string[] (1 to 3 short, direct bullet points),
  "refinedAst": StrategyAST (same schema as originalAst, with safer filters like waiting longer after launch, higher liquidity floor, or requireNoMajorLpRemoval=true)
}`;

  const user = JSON.stringify({
    userPrompt: prompt,
    originalAst,
    naiveSummary: {
      totalReturnPct: naive.totalReturnPct,
      winRatePct: naive.winRatePct,
      tradeCount: naive.tradeCount,
    },
    realitySummary: {
      totalReturnPct: reality.totalReturnPct,
      winRatePct: reality.winRatePct,
      tradeCount: reality.tradeCount,
      rugsHitCount: reality.rugsHitCount,
      maxDrawdownPct: reality.maxDrawdownPct,
    },
    worstTrades,
  });

  return callDeepSeekJson(system, user, DiagnosisResultSchema);
}
