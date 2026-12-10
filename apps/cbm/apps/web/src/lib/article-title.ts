import titlesByLocale from "@/content/article-titles.i18n.json";
import polishFallbackTitles from "@/content/article-titles.pl.json";

export function localizedArticleTitle(path: string, locale: string, defaultTitle: string): string {
  const localized = (titlesByLocale as Record<string, Record<string, string>>)[path]?.[locale];
  if (localized) return localized;
  if (locale === "pl") return (polishFallbackTitles as Record<string, string>)[path] ?? defaultTitle;
  return defaultTitle;
}
