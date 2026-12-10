"use client";

import legal from "@/content/legal.json";
import { useLocale } from "@/components/shell/locale";

const entries = { terms: legal.terms, privacy: legal.privacy } as const;

export function LegalContent({ slug }: { slug: keyof typeof entries }) {
  const { t, td  } = useLocale();
  const doc = entries[slug];
  return (
    <main>
      <h1 className="page-title">{t(`legal.${slug}.title`)}</h1>
      <div className="mt-6 space-y-6">
        {doc.sections.map((section, index) => (
          <section key={section.heading}>
            <h2 className="text-lg font-semibold">{td(`legal.${slug}.section${index + 1}.heading`)}</h2>
            <p className="mt-2">{td(`legal.${slug}.section${index + 1}.text`)}</p>
          </section>
        ))}
      </div>
    </main>
  );
}
