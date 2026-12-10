"use client";

import Link from "next/link";
import { useLocale } from "@/components/shell/locale";
import { localizedArticleTitle } from "@/lib/article-title";
import type articles from "@/content/articles.json";

type Article = (typeof articles)[number];
const destinations: Record<Article["topic"], { href: string; label: string }[]> = {
  volume: [
    { href: "/cbm-calculator", label: "nav.calculator" },
    { href: "/tools/volume-converter", label: "tool.volume-converter.title" },
  ],
  equipment: [
    { href: "/planner", label: "nav.planner" },
    { href: "/guides", label: "nav.guides" },
  ],
  pallet: [
    { href: "/pallet", label: "nav.pallet" },
    { href: "/planner", label: "nav.planner" },
  ],
  freight: [
    { href: "/transport", label: "nav.quotes" },
    { href: "/tools/chargeable-weight", label: "tool.chargeable" },
  ],
  loading: [
    { href: "/planner", label: "nav.planner" },
    { href: "/guides", label: "nav.guides" },
  ],
};

export default function ArticlePage({ article }: { article: Article }) {
  const { t, td, locale  } = useLocale();
  const links = destinations[article.topic];
  const title = localizedArticleTitle(article.path, locale, article.title);
  return <main className="mx-auto max-w-4xl">
    <p className="eyebrow">REKOV · {td(`article.topic.${article.topic}`)}</p>
    <h1 className="page-title">{title}</h1>
    <p className="lead">{td(`article.summary.${article.topic}`)}</p>
    <section className="card mt-6 p-5 sm:p-7">
      <p className="leading-7">{td(`article.checks.${article.topic}`)}</p>
      <div className="mt-6 border-t border-slate-200 pt-5">
        <h2 className="text-lg font-bold">{t("article.relatedTools")}</h2>
        <div className="mt-3 flex flex-wrap gap-3">
          {links.map(({ href, label }) => <Link className="button-secondary" href={href} key={href}>{td(label)} →</Link>)}
        </div>
      </div>
      <p className="mt-6 rounded-lg bg-amber-50 p-4 text-sm leading-6 text-amber-950">{t("article.operationalNote")}</p>
    </section>
    <Link href="/articles" className="mt-6 inline-block text-sm font-semibold text-cyan-800">← {t("article.backToArchive")}</Link>
  </main>;
}
