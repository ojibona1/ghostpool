import { ingestSolanaPools } from "../lib/ingest";

async function main(): Promise<void> {
  const limitArg = process.argv.find((a) => a.startsWith("--limit="));
  const limit = limitArg ? parseInt(limitArg.split("=")[1], 10) : 30;

  console.log(`[ingest] Fetching new & megafilter Solana pools (limit=${limit})...`);
  const { processed } = await ingestSolanaPools(limit);
  console.log(`[ingest] Done! Upserted ${processed} Solana pools.`);
}

main().catch((err) => {
  console.error("[ingest] Failed:", err);
  process.exit(1);
});
