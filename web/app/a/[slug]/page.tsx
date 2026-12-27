import type { Metadata } from "next";
import { notFound } from "next/navigation";
import PdfStandViewer from "@/components/PdfStandViewer";
import { getArrangement } from "@/lib/storage";

export const dynamic = "force-dynamic";

interface PageProps {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ part?: string }>;
}

export async function generateMetadata({
  params,
}: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const arrangement = await getArrangement(slug);
  if (!arrangement) {
    return { title: "Arrangement Not Found — FastArrange" };
  }
  return {
    title: `${arrangement.title} — FastArrange Stand`,
    description:
      arrangement.subtitle ||
      `Sheet music parts for ${arrangement.title} on FastArrange.`,
  };
}

export default async function ArrangementPage({
  params,
  searchParams,
}: PageProps) {
  const { slug } = await params;
  const { part } = await searchParams;
  const arrangement = await getArrangement(slug);

  if (!arrangement) {
    notFound();
  }

  return <PdfStandViewer arrangement={arrangement} initialPartId={part} />;
}
