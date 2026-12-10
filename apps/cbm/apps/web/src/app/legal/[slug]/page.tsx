import legal from "@/content/legal.json";
import { notFound } from "next/navigation";
import { LegalContent } from "./LegalContent";

const entries = {
  terms: legal.terms,
  privacy: legal.privacy,
} as const;

export function generateStaticParams() {
  return [{ slug: "terms" }, { slug: "privacy" }];
}

export default async function LegalPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const doc = entries[slug as keyof typeof entries];
  if (!doc) notFound();
  return <LegalContent slug={slug as keyof typeof entries} />;
}
