"use client";

import Link from "next/link";
import articles from "@/content/articles.json";
import { useLocale } from "@/components/shell/locale";
import { localizedArticleTitle } from "@/lib/article-title";

export default function ArticleArchive() {
  const { t, td, locale  } = useLocale();
  const localizedArticles = articles.filter((article) => article.locale === locale);
  const showingEnglishFallback = locale !== "en" && localizedArticles.length === 0;
  const visibleArticles = showingEnglishFallback
    ? articles.filter((article) => article.locale === "en")
    : localizedArticles;
  return <main>
    <p className="eyebrow">REKOV · {t("article.archiveEyebrow")}</p>
    <h1 className="page-title">{t("article.archiveTitle")}</h1>
    <p className="lead">{t("article.archiveIntro")}</p>
    {showingEnglishFallback ? <p className="mt-4 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950" role="status">{t("article.archiveFallback")}</p> : null}
    <div className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
      {visibleArticles.map((article) => <Link key={article.path} href={article.path} className="card group p-5 transition hover:-translate-y-0.5 hover:shadow-lg">
        <span className="text-xs font-semibold uppercase tracking-wide text-cyan-800">{td(`article.topic.${article.topic}`)}</span>
        <h2 className="mt-2 text-lg font-semibold group-hover:text-cyan-800">{localizedArticleTitle(article.path, locale, article.title)}</h2>
        <span className="mt-4 inline-block text-sm text-cyan-800">{t("article.open") } →</span>
      </Link>)}
    </div>
  </main>;
}
