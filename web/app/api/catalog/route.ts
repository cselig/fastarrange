import { NextResponse } from "next/server";
import { getStorageMode, listArrangements } from "@/lib/storage";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const arrangements = await listArrangements();
    return NextResponse.json(
      { mode: getStorageMode(), arrangements },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to load catalog";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
