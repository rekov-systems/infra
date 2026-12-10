import { notFound } from "next/navigation";
import articles from "@/content/articles.json";
import ArticlePage from "./ArticlePage";

export function generateStaticParams() {
  return articles.map(({ section, slug }) => ({ section, slug }));
}

export default async function LegacyArticlePage({ params }: { params: Promise<{ section: string; slug: string }> }) {
  const { section, slug } = await params;
  const slugCandidates = new Set([slug]);
  let candidate = slug;
  // Next can expose a percent-encoded segment for non-Latin legacy slugs.
  // Try decoded forms as well, while preserving literal percent characters.
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const decoded = decodeURIComponent(candidate);
      if (decoded === candidate) break;
      slugCandidates.add(decoded);
      candidate = decoded;
    } catch {
      break;
    }
  }
  const article = articles.find((item) => item.section === section && slugCandidates.has(item.slug));
  if (!article) notFound();
  return <ArticlePage article={article} />;
}
