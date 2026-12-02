import { z } from "zod";

export const StrategyASTSchema = z.object({
  name: z.string().min(1).describe("Short human-readable strategy title"),
  entry: z.object({
    minPoolAgeHours: z.number().min(0).default(1),
    maxPoolAgeHours: z.number().positive().optional(),
    minReserveUsd: z.number().min(0).default(50_000),
    minVolumeToReserveRatio: z.number().min(0).default(0.2),
    dipPercent24h: z.number().min(0).max(99).optional(),
    requireNoMajorLpRemoval: z.boolean().default(false),
  }),
  exit: z.object({
    takeProfitPct: z.number().positive().default(50),
    stopLossPct: z.number().positive().max(95).default(25),
    maxHoldHours: z.number().positive().default(72),
  }),
  positionSizeUsd: z.number().positive().default(500),
  slippageBps: z.number().min(0).max(2000).default(150),
});

export type StrategyAST = z.infer<typeof StrategyASTSchema>;

export const DiagnosisResultSchema = z.object({
  summary: z.string().describe("2-3 sentence diagnosis of why dead/rugged pools impacted the strategy"),
  failurePatterns: z.array(z.string()).min(1).max(4),
  refinedAst: StrategyASTSchema,
});

export type DiagnosisResult = z.infer<typeof DiagnosisResultSchema>;
