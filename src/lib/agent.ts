import { executeAgentTool, getActivePluginContext } from "./plugins";

const DEEPSEEK_API_URL = "https://api.deepseek.com/chat/completions";
const DEFAULT_DEEPSEEK_MODEL = process.env.DEEPSEEK_MODEL || "deepseek-v4-flash";

export interface AgentMessage {
  role: "user" | "assistant";
  content: string;
}

interface DeepSeekToolCall {
  id: string;
  type: "function";
  function: {
    name: string;
    arguments: string;
  };
}

interface DeepSeekChoiceMessage {
  role: "assistant";
  content: string | null;
  tool_calls?: DeepSeekToolCall[];
}

export interface AgentRunResult {
  reply: string;
  toolsUsed: string[];
  backtestResult?: unknown;
  blinkAlerts: Array<{
    id: string;
    poolName: string;
    poolAddress: string;
    reserveUsd: number;
    blinkUrl: string;
  }>;
}

export type AgentStreamEvent =
  | { type: "thinking"; label: string }
  | { type: "tool_start"; id: string; name: string }
  | { type: "tool_done"; id: string; name: string }
  | ({ type: "final" } & AgentRunResult)
  | { type: "error"; error: string };

const SYSTEM_PROMPT =
  "You are Ghost. Be concise and professional. Do not use em dashes or emojis.";

export async function runGhostAgent(
  history: AgentMessage[],
  origin: string,
  walletAddress?: string,
  onEvent?: (ev: AgentStreamEvent) => void
): Promise<AgentRunResult> {
  const apiKey = process.env.DEEPSEEK_API_KEY;
  if (!apiKey) {
    throw new Error("DEEPSEEK_API_KEY is not set in .env.local");
  }

  const { tools: activeTools, skillsBlock } = await getActivePluginContext();
  const walletNote = walletAddress
    ? `\n\nUser Connected Wallet: ${walletAddress} (you can inspect it with get_wallet_portfolio).`
    : "\n\nUser has not connected a wallet yet.";
  const fullSystemPrompt = skillsBlock
    ? `${SYSTEM_PROMPT}${walletNote}\n\nActive Plugin Skills:\n${skillsBlock}`
    : `${SYSTEM_PROMPT}${walletNote}`;

  const messages: Array<Record<string, unknown>> = [
    { role: "system", content: fullSystemPrompt },
    ...history.map((m) => ({ role: m.role, content: m.content })),
  ];

  const toolsUsed: string[] = [];
  let backtestResult: unknown;
  const blinkAlerts: AgentRunResult["blinkAlerts"] = [];

  for (let step = 0; step < 5; step++) {
    onEvent?.({
      type: "thinking",
      label: step === 0 ? "Thinking..." : "Synthesizing findings...",
    });

    const res = await fetch(DEEPSEEK_API_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: DEFAULT_DEEPSEEK_MODEL,
        temperature: 0.2,
        messages,
        ...(activeTools.length > 0 ? { tools: activeTools, tool_choice: "auto" } : {}),
      }),
    });

    if (!res.ok) {
      const text = await res.text().catch(() => "");
      throw new Error(`DeepSeek API ${res.status}: ${text.slice(0, 200)}`);
    }

    const json = (await res.json()) as {
      choices?: Array<{ message?: DeepSeekChoiceMessage }>;
    };
    const msg = json.choices?.[0]?.message;
    if (!msg) {
      throw new Error("DeepSeek returned an empty response");
    }

    const toolCalls = msg.tool_calls || [];
    if (toolCalls.length === 0) {
      const cleanReply = (msg.content || "Done.")
        .replace(/\s*[—–]\s*/g, ", ")
        .replace(/[—–]/g, "-");
      return {
        reply: cleanReply,
        toolsUsed: Array.from(new Set(toolsUsed)),
        backtestResult,
        blinkAlerts,
      };
    }

    messages.push({
      role: "assistant",
      content: msg.content || "",
      tool_calls: toolCalls,
    });

    for (const tc of toolCalls) {
      const toolName = tc.function.name;
      toolsUsed.push(toolName);
      onEvent?.({ type: "tool_start", id: tc.id, name: toolName });
      const output = await executeAgentTool(toolName, tc.function.arguments, {
        origin,
        walletAddress,
      });
      onEvent?.({ type: "tool_done", id: tc.id, name: toolName });

      if (output && typeof output === "object") {
        const record = output as Record<string, unknown>;
        if (record._kind === "backtest_result") {
          backtestResult = output;
        } else if (record._kind === "blink_alert" && record.alert) {
          blinkAlerts.push(record.alert as AgentRunResult["blinkAlerts"][number]);
        }
      }

      // Summarize large backtest payload for the LLM context while keeping full data for the UI
      const llmPayload =
        output && typeof output === "object" && (output as Record<string, unknown>)._kind === "backtest_result"
          ? {
              datasetStats: (output as Record<string, unknown>).datasetStats,
              naive: {
                ...(output as { naive: Record<string, unknown> }).naive,
                equityCurve: undefined,
                trades: undefined,
              },
              reality: {
                ...(output as { reality: Record<string, unknown> }).reality,
                equityCurve: undefined,
                trades: undefined,
              },
              diagnosis: (output as Record<string, unknown>).diagnosis,
              tunedReality: {
                ...(output as { tunedReality: Record<string, unknown> }).tunedReality,
                equityCurve: undefined,
                trades: undefined,
              },
            }
          : output;

      messages.push({
        role: "tool",
        tool_call_id: tc.id,
        content: JSON.stringify(llmPayload),
      });
    }
  }

  return {
    reply: "I completed the tool lookups. Let me know if you want to dig deeper or run another test.",
    toolsUsed: Array.from(new Set(toolsUsed)),
    backtestResult,
    blinkAlerts,
  };
}
