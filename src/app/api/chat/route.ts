import { NextResponse } from "next/server";
import { z } from "zod";
import { runGhostAgent, type AgentStreamEvent } from "@/lib/agent";

const ChatRequestSchema = z.object({
  walletAddress: z.string().optional(),
  messages: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string().min(1).max(4000),
      })
    )
    .min(1),
});

export async function POST(req: Request) {
  try {
    const url = new URL(req.url);
    const json = await req.json();
    const { messages, walletAddress } = ChatRequestSchema.parse(json);

    if (url.searchParams.get("stream") === "0") {
      const result = await runGhostAgent(messages, url.origin, walletAddress);
      return NextResponse.json(result);
    }

    const encoder = new TextEncoder();
    const stream = new ReadableStream({
      async start(controller) {
        const send = (ev: AgentStreamEvent) => {
          controller.enqueue(encoder.encode(JSON.stringify(ev) + "\n"));
        };
        try {
          const result = await runGhostAgent(
            messages,
            url.origin,
            walletAddress,
            send
          );
          send({ type: "final", ...result });
        } catch (err) {
          const message = err instanceof Error ? err.message : "Agent chat failed";
          send({ type: "error", error: message });
        } finally {
          controller.close();
        }
      },
    });

    return new Response(stream, {
      headers: {
        "Content-Type": "application/x-ndjson; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Agent chat failed";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
