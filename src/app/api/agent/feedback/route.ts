import { desc, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db, ensureSchema } from "@/db";
import { agentFeedback } from "@/db/schema";

export async function GET() {
  try {
    await ensureSchema();
    const rows = await db
      .select()
      .from(agentFeedback)
      .orderBy(desc(agentFeedback.createdAt))
      .limit(100);

    const goodCount = rows.filter((r) => r.rating === "good").length;
    const badCount = rows.filter((r) => r.rating === "bad").length;

    return NextResponse.json({
      summary: { total: rows.length, goodCount, badCount },
      feedback: rows,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to load feedback";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      messageId?: string;
      userPrompt?: string;
      assistantReply?: string;
      toolsUsed?: string[];
      rating?: "good" | "bad";
    };

    if (!body.messageId || (body.rating !== "good" && body.rating !== "bad")) {
      return NextResponse.json(
        { error: "messageId and rating ('good' | 'bad') are required" },
        { status: 400 }
      );
    }

    await ensureSchema();
    const now = Math.floor(Date.now() / 1000);

    const existing = await db.query.agentFeedback.findFirst({
      where: eq(agentFeedback.messageId, body.messageId),
    });

    if (existing) {
      await db
        .update(agentFeedback)
        .set({
          rating: body.rating,
          createdAt: now,
        })
        .where(eq(agentFeedback.messageId, body.messageId));
      return NextResponse.json({ ok: true, id: existing.id, rating: body.rating });
    }

    const id = crypto.randomUUID();
    await db.insert(agentFeedback).values({
      id,
      messageId: body.messageId,
      userPrompt: (body.userPrompt || "").slice(0, 2000),
      assistantReply: (body.assistantReply || "").slice(0, 8000),
      toolsUsedJson: JSON.stringify(body.toolsUsed || []),
      rating: body.rating,
      createdAt: now,
    });

    return NextResponse.json({ ok: true, id, rating: body.rating });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to save feedback";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
