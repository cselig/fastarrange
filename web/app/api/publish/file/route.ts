import { NextRequest, NextResponse } from "next/server";
import { verifyPublishAuth } from "@/lib/auth";
import { saveArrangementFile } from "@/lib/storage";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const auth = verifyPublishAuth(req);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status || 401 });
  }

  try {
    const formData = await req.formData();
    const slug = String(formData.get("slug") || "").trim();
    const relPath = String(formData.get("relPath") || "").trim();
    const file = formData.get("file");

    if (!slug || !relPath || !(file instanceof File)) {
      return NextResponse.json(
        { error: "Fields 'slug', 'relPath', and 'file' are required." },
        { status: 400 }
      );
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const result = await saveArrangementFile(
      slug,
      relPath,
      buffer,
      file.type || undefined
    );

    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Upload failed";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
