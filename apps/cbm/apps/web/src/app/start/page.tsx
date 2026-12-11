"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useLocale } from "@/components/shell/locale";

export default function StartPage() {
  const { locale } = useLocale();
  const es = locale.startsWith("es");
  const [signedIn, setSignedIn] = useState(false);
  useEffect(() => {
    let live = true;
    fetch("/api/auth", { cache: "no-store" }).then((response) => response.json()).then((data: { user?: unknown }) => {
      if (live) setSignedIn(Boolean(data.user));
    }).catch(() => undefined);
    return () => { live = false; };
  }, []);

  return <main className="mx-auto grid min-h-[75vh] max-w-5xl content-center gap-10 px-5 py-14 sm:px-8 md:grid-cols-[1fr_1fr] md:gap-16">
    <div>
      <p className="text-xs font-semibold uppercase tracking-[.2em] text-emerald-800">CBM by Rekov <span className="mx-2 text-slate-300">/</span>{es ? "Comenzar" : "Get started"}</p>
      <h1 className="mt-5 max-w-lg text-4xl font-semibold leading-tight tracking-tight text-slate-950 sm:text-5xl">{es ? "¿Cómo quieres usar CBM?" : "How would you like to use CBM?"}</h1>
      <p className="mt-5 max-w-lg text-base leading-7 text-slate-600">{es ? "Puedes empezar ahora mismo sin crear una cuenta, o entrar para acceder a tus proyectos y compras." : "Start right away without creating an account, or sign in to access your projects and purchases."}</p>
    </div>
    <div className="grid gap-4 self-center">
      <Link href={signedIn ? "/dashboard" : "/planner"} className="group border border-slate-200 bg-white p-6 transition hover:border-slate-900 hover:shadow-lg">
        <span className="text-xs font-semibold uppercase tracking-[.16em] text-emerald-800">{es ? "Gratis · sin registro" : "Free · no account"}</span>
        <span className="mt-3 block text-2xl font-semibold text-slate-950">{signedIn ? (es ? "Abrir CBM" : "Open CBM") : (es ? "Continuar como invitado" : "Continue as a guest")}</span>
        <span className="mt-2 block text-base leading-6 text-slate-600">{es ? "Usa las herramientas y guarda tus planes en este navegador." : "Use the tools and save plans in this browser."}</span>
      </Link>
      <Link href="/account" className="border border-slate-200 bg-slate-950 p-6 text-white transition hover:bg-slate-800">
        <span className="text-xs font-semibold uppercase tracking-[.16em] text-lime-300">{es ? "Cuenta CBM" : "CBM account"}</span>
        <span className="mt-3 block text-2xl font-semibold">{signedIn ? (es ? "Ver mi cuenta" : "View my account") : (es ? "Iniciar sesión o crear cuenta" : "Sign in or create an account")}</span>
        <span className="mt-2 block text-base leading-6 text-slate-300">{es ? "Sincroniza proyectos y consulta tus compras." : "Sync projects and view your purchases."}</span>
      </Link>
      <Link href="/pricing" className="w-fit text-sm font-semibold text-slate-700 underline underline-offset-4">{es ? "Comparar opciones" : "Compare plans"}</Link>
    </div>
  </main>;
}
