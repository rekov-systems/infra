export const MAX_PROJECT_TAGS = 20;
export const MAX_PROJECT_TAG_LENGTH = 40;

export function normalizeProjectTags(values: readonly string[]): string[] {
  const seen = new Set<string>();
  const tags: string[] = [];
  for (const value of values) {
    const tag = value.trim().replace(/\s+/g, " ").slice(0, MAX_PROJECT_TAG_LENGTH);
    const key = tag.toLocaleLowerCase("und");
    if (!tag || seen.has(key)) continue;
    seen.add(key);
    tags.push(tag);
    if (tags.length === MAX_PROJECT_TAGS) break;
  }
  return tags;
}

export function projectMatchesSearch(
  project: { name: string; customer?: string; tags: readonly string[] },
  query: string,
  locale: string,
): boolean {
  const normalizedQuery = query.trim().toLocaleLowerCase(locale);
  return !normalizedQuery || [project.name, project.customer ?? "", ...project.tags]
    .some((value) => value.toLocaleLowerCase(locale).includes(normalizedQuery));
}
