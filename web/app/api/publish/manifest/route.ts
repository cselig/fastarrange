import { NextRequest, NextResponse } from "next/server";
import { verifyPublishAuth } from "@/lib/auth";
import { getStorageMode, saveArrangementManifest } from "@/lib/storage";
import type { ArrangementManifest } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const auth = verifyPublishAuth(req);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status || 401 });
  }

  try {
    const body = (await req.json()) as ArrangementManifest;
    if (!body || !body.id || !body.title || !body.fullScore?.pdf) {
      return NextResponse.json(
        { error: "Manifest must include 'id', 'title', and 'fullScore.pdf'." },
        { status: 400 }
      );
    }

    const saved = await saveArrangementManifest(body);
    return NextResponse.json({
      ok: true,
      mode: getStorageMode(),
      id: saved.id,
      manifestUrl: saved.url,
      viewerPath: `/a/${saved.id}`,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to save manifest";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
