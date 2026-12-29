import type { LatestExamDetailDto, LatestExamListItemDto } from "@repo/shared";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { LatestExamDetailClient } from "@/components/latest-exam-detail-client";
import { apiHttp } from "@/lib/http";

export const dynamic = "force-dynamic";

async function fetchLatestExamDetail(slug: string): Promise<{
  item: LatestExamDetailDto;
  related: LatestExamListItemDto[];
} | null> {
  try {
    const res = await apiHttp<{
      item: LatestExamDetailDto;
      related?: LatestExamListItemDto[];
    }>(`/api/public/latest-exams/${encodeURIComponent(slug)}`, {
      next: { revalidate: 60 },
      timeout: 12_000,
      credentials: undefined,
    });
    if (!res.item) return null;
    return { item: res.item, related: res.related ?? [] };
  } catch {
    return null;
  }
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const data = await fetchLatestExamDetail(slug);
  if (!data) return { title: "Exam Not Found" };
  return {
    title: data.item.title,
    description:
      data.item.shortSummary ??
      `Important dates, fee, age limit, vacancies, and official links for ${data.item.title}.`,
  };
}

export default async function LatestExamDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const data = await fetchLatestExamDetail(slug);
  if (!data) notFound();

  return (
    <LatestExamDetailClient
      slug={slug}
      initialItem={data.item}
      initialRelated={data.related}
    />
  );
}
