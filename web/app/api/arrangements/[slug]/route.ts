import { NextRequest, NextResponse } from "next/server";
import { verifyPublishAuth } from "@/lib/auth";
import { deleteArrangement, getArrangement } from "@/lib/storage";

export const dynamic = "force-dynamic";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params;
  const arrangement = await getArrangement(slug);
  if (!arrangement) {
    return NextResponse.json({ error: "Arrangement not found" }, { status: 404 });
  }
  return NextResponse.json(arrangement, {
    headers: { "Cache-Control": "no-store" },
  });
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  const auth = verifyPublishAuth(req);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status || 401 });
  }

  const { slug } = await context.params;
  const deleted = await deleteArrangement(slug);
  if (!deleted) {
    return NextResponse.json({ error: "Arrangement not found" }, { status: 404 });
  }
  return NextResponse.json({ ok: true, id: slug });
}
