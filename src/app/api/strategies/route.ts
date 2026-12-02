import { desc, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db, ensureSchema } from "@/db";
import { strategies, watcherAlerts } from "@/db/schema";

export async function GET() {
  try {
    await ensureSchema();
    const rows = await db
      .select()
      .from(strategies)
      .orderBy(desc(strategies.createdAt))
      .limit(30);

    const parsed = rows.map((r) => ({
      id: r.id,
      strategyId: r.id,
      prompt: r.prompt,
      watcherActive: r.watcherActive,
      createdAt: r.createdAt,
      ast: JSON.parse(r.astJson),
      naive: JSON.parse(r.naiveResultJson),
      reality: JSON.parse(r.realityResultJson),
      diagnosis: JSON.parse(r.diagnosis),
      refinedAst: JSON.parse(r.refinedAstJson),
      tunedReality: JSON.parse(r.refinedResultJson),
    }));

    return NextResponse.json({ strategies: parsed });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to load strategies";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function PATCH(req: Request) {
  try {
    const body = (await req.json()) as { id?: string; watcherActive?: boolean };
    if (!body.id || typeof body.watcherActive !== "boolean") {
      return NextResponse.json(
        { error: "id and boolean watcherActive are required" },
        { status: 400 }
      );
    }

    await ensureSchema();
    await db
      .update(strategies)
      .set({ watcherActive: body.watcherActive })
      .where(eq(strategies.id, body.id));

    return NextResponse.json({ ok: true, id: body.id, watcherActive: body.watcherActive });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to update strategy";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  try {
    const url = new URL(req.url);
    const queryId = url.searchParams.get("id");
    const body = await req.json().catch(() => ({} as { id?: string }));
    const id = queryId || body.id;

    if (!id) {
      return NextResponse.json({ error: "Strategy id is required" }, { status: 400 });
    }

    await ensureSchema();
    await db.delete(watcherAlerts).where(eq(watcherAlerts.strategyId, id));
    await db.delete(strategies).where(eq(strategies.id, id));

    return NextResponse.json({ ok: true, id });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to delete strategy";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
