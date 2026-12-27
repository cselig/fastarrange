import crypto from "node:crypto";
import type { NextRequest } from "next/server";

export interface AuthResult {
  ok: boolean;
  status?: number;
  error?: string;
}

export function verifyPublishAuth(req: NextRequest): AuthResult {
  const expected = process.env.FASTARRANGE_PUBLISH_TOKEN?.trim();

  if (!expected) {
    if (process.env.NODE_ENV === "production") {
      return {
        ok: false,
        status: 500,
        error: "Server is missing FASTARRANGE_PUBLISH_TOKEN configuration.",
      };
    }
    // Allow unauthenticated publish in local development when no token is configured.
    return { ok: true };
  }

  const header = req.headers.get("authorization") || "";
  const match = header.match(/^Bearer\s+(.+)$/i);
  const provided = match ? match[1].trim() : "";

  if (!provided) {
    return { ok: false, status: 401, error: "Missing Bearer authorization token." };
  }

  const expectedBuf = Buffer.from(expected, "utf8");
  const providedBuf = Buffer.from(provided, "utf8");
  if (
    expectedBuf.length !== providedBuf.length ||
    !crypto.timingSafeEqual(expectedBuf, providedBuf)
  ) {
    return { ok: false, status: 403, error: "Invalid publish token." };
  }

  return { ok: true };
}
