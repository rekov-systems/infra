import guides from "@/content/guides.json";
import { notFound } from "next/navigation";
import { GuideContent } from "./GuideContent";

export function generateStaticParams() {
  return guides.map((g) => ({ slug: g.slug }));
}

export default async function GuidePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const guide = guides.find((g) => g.slug === slug);
  if (!guide) notFound();

  return <GuideContent slug={guide.slug} />;
}
