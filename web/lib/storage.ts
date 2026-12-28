import fs from "node:fs/promises";
import path from "node:path";
import { del, list, put } from "@vercel/blob";
import type { ArrangementManifest } from "./types";

const BLOB_PREFIX = "arrangements/";
const LOCAL_LIBRARY_DIR = path.join(process.cwd(), "public", "library");

export function getStorageMode(): "blob" | "local" {
  return process.env.BLOB_READ_WRITE_TOKEN ? "blob" : "local";
}

export function sanitizeSlug(raw: string): string {
  const clean = raw
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
  if (!clean) {
    throw new Error("Invalid arrangement slug.");
  }
  return clean;
}

export function sanitizeRelPath(raw: string): string {
  const normalized = raw.replace(/\\/g, "/").replace(/^\/+/, "");
  const segments = normalized.split("/").filter(Boolean);
  if (
    segments.length === 0 ||
    segments.some((s) => s === "." || s === ".." || !/^[a-zA-Z0-9._-]+$/.test(s))
  ) {
    throw new Error(`Invalid relative file path: ${raw}`);
  }
  return segments.join("/");
}

export function guessContentType(relPath: string): string {
  const lower = relPath.toLowerCase();
  if (lower.endsWith(".pdf")) return "application/pdf";
  if (lower.endsWith(".mp3")) return "audio/mpeg";
  if (lower.endsWith(".mid") || lower.endsWith(".midi")) return "audio/midi";
  if (lower.endsWith(".musicxml") || lower.endsWith(".xml")) return "application/xml";
  if (lower.endsWith(".mxl")) return "application/vnd.recordare.musicxml";
  if (lower.endsWith(".json")) return "application/json";
  return "application/octet-stream";
}

async function listBlobArrangements(): Promise<ArrangementManifest[]> {
  const manifests: ArrangementManifest[] = [];
  let cursor: string | undefined;

  do {
    const page = await list({ prefix: BLOB_PREFIX, cursor, limit: 1000 });
    const manifestBlobs = page.blobs.filter((b) =>
      b.pathname.endsWith("/manifest.json")
    );
    const fetched = await Promise.all(
      manifestBlobs.map(async (blob) => {
        try {
          const bust = new Date(blob.uploadedAt).getTime();
          const res = await fetch(`${blob.url}?t=${bust}`, { cache: "no-store" });
          if (!res.ok) return null;
          return (await res.json()) as ArrangementManifest;
        } catch {
          return null;
        }
      })
    );
    for (const item of fetched) {
      if (item && item.id && item.title) {
        manifests.push(item);
      }
    }
    cursor = page.hasMore ? page.cursor : undefined;
  } while (cursor);

  return manifests.sort((a, b) =>
    (b.publishedAt || "").localeCompare(a.publishedAt || "")
  );
}

async function listLocalArrangements(): Promise<ArrangementManifest[]> {
  let entries: string[] = [];
  try {
    entries = await fs.readdir(LOCAL_LIBRARY_DIR);
  } catch {
    return [];
  }

  const manifests: ArrangementManifest[] = [];
  for (const entry of entries) {
    const manifestPath = path.join(LOCAL_LIBRARY_DIR, entry, "manifest.json");
    try {
      const raw = await fs.readFile(manifestPath, "utf8");
      const parsed = JSON.parse(raw) as ArrangementManifest;
      if (parsed && parsed.id && parsed.title) {
        manifests.push(parsed);
      }
    } catch {
      // Ignore non-arrangement folders
    }
  }

  return manifests.sort((a, b) =>
    (b.publishedAt || "").localeCompare(a.publishedAt || "")
  );
}

export async function listArrangements(): Promise<ArrangementManifest[]> {
  return getStorageMode() === "blob"
    ? listBlobArrangements()
    : listLocalArrangements();
}

export async function getArrangement(
  rawSlug: string
): Promise<ArrangementManifest | null> {
  let slug: string;
  try {
    slug = sanitizeSlug(rawSlug);
  } catch {
    return null;
  }

  if (getStorageMode() === "blob") {
    const targetPath = `${BLOB_PREFIX}${slug}/manifest.json`;
    const page = await list({ prefix: targetPath, limit: 10 });
    const exact = page.blobs.find((b) => b.pathname === targetPath);
    if (!exact) return null;
    const bust = new Date(exact.uploadedAt).getTime();
    const res = await fetch(`${exact.url}?t=${bust}`, { cache: "no-store" });
    if (!res.ok) return null;
    return (await res.json()) as ArrangementManifest;
  }

  try {
    const manifestPath = path.join(LOCAL_LIBRARY_DIR, slug, "manifest.json");
    const raw = await fs.readFile(manifestPath, "utf8");
    return JSON.parse(raw) as ArrangementManifest;
  } catch {
    return null;
  }
}

export async function saveArrangementFile(
  rawSlug: string,
  rawRelPath: string,
  data: Buffer,
  contentType?: string
): Promise<{ relPath: string; url: string }> {
  const slug = sanitizeSlug(rawSlug);
  const relPath = sanitizeRelPath(rawRelPath);
  const resolvedType = contentType || guessContentType(relPath);

  if (getStorageMode() === "blob") {
    const pathname = `${BLOB_PREFIX}${slug}/${relPath}`;
    const blob = await put(pathname, data, {
      access: "public",
      addRandomSuffix: false,
      allowOverwrite: true,
      cacheControlMaxAge: 60,
      contentType: resolvedType,
    });
    return { relPath, url: blob.url };
  }

  const target = path.join(LOCAL_LIBRARY_DIR, slug, relPath);
  await fs.mkdir(path.dirname(target), { recursive: true });
  await fs.writeFile(target, data);
  return { relPath, url: `/library/${slug}/${relPath}` };
}

export async function saveArrangementManifest(
  manifest: ArrangementManifest
): Promise<{ id: string; url: string }> {
  const slug = sanitizeSlug(manifest.id);
  const normalized: ArrangementManifest = {
    ...manifest,
    id: slug,
    publishedAt: manifest.publishedAt || new Date().toISOString(),
  };
  const payload = Buffer.from(JSON.stringify(normalized, null, 2), "utf8");

  if (getStorageMode() === "blob") {
    const pathname = `${BLOB_PREFIX}${slug}/manifest.json`;
    const blob = await put(pathname, payload, {
      access: "public",
      addRandomSuffix: false,
      allowOverwrite: true,
      cacheControlMaxAge: 60,
      contentType: "application/json",
    });
    return { id: slug, url: blob.url };
  }

  const target = path.join(LOCAL_LIBRARY_DIR, slug, "manifest.json");
  await fs.mkdir(path.dirname(target), { recursive: true });
  await fs.writeFile(target, payload);
  return { id: slug, url: `/library/${slug}/manifest.json` };
}

export async function deleteArrangement(rawSlug: string): Promise<boolean> {
  const slug = sanitizeSlug(rawSlug);

  if (getStorageMode() === "blob") {
    const prefix = `${BLOB_PREFIX}${slug}/`;
    const urls: string[] = [];
    let cursor: string | undefined;
    do {
      const page = await list({ prefix, cursor, limit: 1000 });
      for (const blob of page.blobs) {
        urls.push(blob.url);
      }
      cursor = page.hasMore ? page.cursor : undefined;
    } while (cursor);

    if (urls.length === 0) return false;
    await del(urls);
    return true;
  }

  const dir = path.join(LOCAL_LIBRARY_DIR, slug);
  try {
    await fs.rm(dir, { recursive: true, force: true });
    return true;
  } catch {
    return false;
  }
}
