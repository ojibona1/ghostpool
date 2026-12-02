import { NextResponse } from "next/server";
import { z } from "zod";
import { addCustomPlugin, deletePlugin, listPlugins, togglePlugin } from "@/lib/plugins";

const CreateSchema = z
  .object({
    name: z.string().min(2).max(50),
    description: z.string().min(4).max(300),
    pluginType: z.enum(["connector", "skill", "connector+skill"]),
    endpointUrl: z.string().optional(),
    skillPrompt: z.string().optional(),
  })
  .superRefine((val, ctx) => {
    if (val.pluginType !== "skill" && (!val.endpointUrl || !/^https?:\/\//.test(val.endpointUrl))) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Connector plugins require a valid http(s) endpointUrl",
      });
    }
    if (val.pluginType !== "connector" && !val.skillPrompt?.trim()) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Skill plugins require skillPrompt instructions",
      });
    }
  });

const ToggleSchema = z.object({
  id: z.string().min(1),
  enabled: z.boolean(),
});

export async function GET() {
  try {
    const rows = await listPlugins();
    return NextResponse.json({
      plugins: rows.map((r) => ({
        ...r,
        toolNames: JSON.parse(r.toolNamesJson) as string[],
      })),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to load plugins";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const json = await req.json();
    const parsed = CreateSchema.parse(json);
    const created = await addCustomPlugin(parsed);
    return NextResponse.json({
      plugin: { ...created, toolNames: JSON.parse(created.toolNamesJson) as string[] },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Invalid plugin payload";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

export async function PATCH(req: Request) {
  try {
    const json = await req.json();
    const { id, enabled } = ToggleSchema.parse(json);
    await togglePlugin(id, enabled);
    return NextResponse.json({ ok: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to update plugin";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

export async function DELETE(req: Request) {
  try {
    const url = new URL(req.url);
    const id = url.searchParams.get("id");
    if (!id) return NextResponse.json({ error: "Missing id" }, { status: 400 });
    await deletePlugin(id);
    return NextResponse.json({ ok: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to delete plugin";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
