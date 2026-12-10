"use client";

import Link from "next/link";
import { useState } from "react";
import { LOCALES, useLocale } from "@/components/shell/locale";

const pageKeys = {
  "about-us": "about",
  logistics: "logistics",
  ai: "product",
  sales: "pricing",
  contact: "contact",
  disclaimer: "disclaimer",
  languages: "languages",
} as const;

export function InfoPage({ slug }: { slug: keyof typeof pageKeys }) {
  const { t, td, locale, setLocale  } = useLocale();
  const [copied, setCopied] = useState(false);
  const k = pageKeys[slug];
  const links = [
    ["/cbm-calculator", "info.openCalculator"],
    ["/planner", "info.openPlanner"],
    ["/tools", "info.openTools"],
    ["/guides", "info.openGuides"],
  ] as const;
  const copyDraft = async (form: FormData) => {
    const text = `${t("info.subject")}: ${String(form.get("subject") ?? "")}\n\n${String(form.get("message") ?? "")}`;
    await navigator.clipboard.writeText(text);
    setCopied(true);
  };

  return <main>
    <h1 className="page-title">{t(`info.${k}`)}</h1>
    <p className="mt-3 max-w-3xl text-slate-600">{t("info.tagline")}</p>
    {slug === "about-us" || slug === "logistics" || slug === "ai" ? <section className="card mt-6 max-w-4xl p-5">
      <h2 className="text-xl font-semibold">{t("info.logistics")}</h2>
      <p className="mt-3">{t("info.aboutText")}</p>
      <ol className="mt-5 list-decimal space-y-2 pl-6">{[1,2,3,4].map(n=><li key={n}>{td(`info.step${n}`)}</li>)}</ol>
      <div className="mt-6 flex flex-wrap gap-3">{links.map(([href,key])=><Link className="btn" href={href} key={href}>{t(key)}</Link>)}</div>
    </section> : null}
    {slug === "sales" ? <section className="card mt-6 max-w-3xl p-5"><p className="text-lg font-semibold">{t("info.free")}</p><p className="mt-2">{t("info.pricingText")}</p><div className="mt-5 flex flex-wrap gap-3">{links.slice(0,3).map(([href,key])=><Link className="btn" href={href} key={href}>{t(key)}</Link>)}</div></section> : null}
    {slug === "contact" ? <section className="card mt-6 max-w-2xl p-5"><h2 className="text-xl font-semibold">{t("info.contactOptions")}</h2><p className="mt-2">{t("info.contactUnavailable")}</p><form action={copyDraft} className="mt-5 space-y-4"><label className="info-field">{t("info.subject")}<input name="subject" required maxLength={120}/></label><label className="info-field">{t("info.message")}<textarea name="message" required maxLength={3000} rows={5} placeholder={t("info.messagePlaceholder")}/></label><button className="btn btn-primary" type="submit">{t("info.copyDraft")}</button>{copied?<p role="status">{t("info.draftReady")}</p>:null}</form></section> : null}
    {slug === "disclaimer" ? <section className="card mt-6 max-w-4xl space-y-4 p-5"><p>{t("info.disclaimerText")}</p><p>{t("info.verifyText")}</p><Link className="btn inline-flex" href="/guides">{t("info.openGuides")}</Link></section> : null}
    {slug === "languages" ? <section className="card mt-6 max-w-xl p-5"><p>{t("info.languageText")}</p><label className="info-field mt-4">{t("nav.language")}<select value={locale} onChange={e=>setLocale(e.target.value)}>{LOCALES.map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label><p className="mt-3 text-sm text-slate-600">{t("info.chooseLanguage")}</p></section> : null}
  </main>;
}
