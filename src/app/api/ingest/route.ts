import { NextResponse } from "next/server";
import { ingestSolanaPools } from "@/lib/ingest";

export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => ({}));
    const limit = typeof body.limit === "number" ? Math.min(Math.max(body.limit, 1), 100) : 25;
    const result = await ingestSolanaPools(limit);
    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Ingestion failed";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
