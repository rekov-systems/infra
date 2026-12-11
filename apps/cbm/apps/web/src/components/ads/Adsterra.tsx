"use client";

import { useEffect, useMemo, useState } from "react";
import { usePathname } from "next/navigation";

type Format = "leaderboard" | "rectangle" | "mobile" | "wide" | "rail" | "shortRail" | "native";
const ADS: Record<Format, { width: number; height: number; key?: string; src?: string }> = {
  leaderboard: { width: 728, height: 90, key: "8f46bb5ee90b027497c19ac29801c16b", src: "https://bauval.org/22/8f46bb5ee90b027497c19ac29801c16b" },
  rectangle: { width: 300, height: 250, key: "ba1986d4465a5b5124c55e5c7a08a2b6", src: "https://bauval.org/22/ba1986d4465a5b5124c55e5c7a08a2b6" },
  mobile: { width: 320, height: 50, key: "36a12d072a67d3555ba8ec2b309d8134", src: "https://bauval.org/22/36a12d072a67d3555ba8ec2b309d8134" },
  wide: { width: 468, height: 60, key: "318b7b769a93a7891c205c7f4da76fbf", src: "https://bauval.org/22/318b7b769a93a7891c205c7f4da76fbf" },
  rail: { width: 160, height: 600, key: "b7139d736f6bef493974d0951056f5b0", src: "https://bauval.org/22/b7139d736f6bef493974d0951056f5b0" },
  shortRail: { width: 160, height: 300, key: "606eb0d7e0f98ea29c83435d61cf0294", src: "https://bauval.org/22/606eb0d7e0f98ea29c83435d61cf0294" },
  native: { width: 728, height: 300, src: "https://bauval.org/21/2938d81e9c859ac0e72d4216ca18db9e" },
};

function AdFrame({ format }: { format: Format }) {
  const ad = ADS[format];
  const markup = useMemo(() => format === "native"
    ? `<!doctype html><html><body style="margin:0"><div id="container-2938d81e9c859ac0e72d4216ca18db9e"></div><script async fetchpriority="high" data-cfasync="false" src="${ad.src}"><\/script></body></html>`
    : `<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"></head><body style="margin:0"><script>var atOptions={key:'${ad.key}',format:'iframe',height:${ad.height},width:${ad.width},params:{}};<\/script><script data-cfasync="false" src="${ad.src}"><\/script></body></html>`, [format, ad]);
  // Adsterra checks the publisher referrer. Suppressing it makes valid tags
  // look like empty inventory even though the slot is mounted.
  return <iframe title="Publicidad" loading="lazy" referrerPolicy="strict-origin-when-cross-origin" sandbox="allow-scripts allow-forms allow-popups allow-popups-to-escape-sandbox" srcDoc={markup} width={ad.width} height={ad.height} className="block max-w-full border-0" />;
}

function SocialBar() {
  const markup = `<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"><style>html,body{margin:0;min-height:80px;background:transparent}</style></head><body><script async data-cfasync="false" src="https://bauval.org/14/5f4f20abeec9f9209c01e3337a7319f4"><\/script></body></html>`;
  return <iframe title="Publicidad" loading="lazy" referrerPolicy="strict-origin-when-cross-origin" sandbox="allow-scripts allow-forms allow-popups allow-popups-to-escape-sandbox" srcDoc={markup} className="fixed inset-x-0 bottom-0 z-40 h-20 w-full border-0" />;
}

export function FreeAdPlacements({ placement = "bottom" }: { placement?: "top" | "bottom" }) {
  const pathname = usePathname();
  const [enabled, setEnabled] = useState(false);
  useEffect(() => {
    let live = true;
    fetch("/api/billing/access", { cache: "no-store" }).then((response) => response.ok ? response.json() : null).then((access) => { if (live) setEnabled(access?.adsEnabled === true); }).catch(() => { if (live) setEnabled(false); });
    return () => { live = false; };
  }, [pathname]);
  if (!enabled) return null;
  const toolPage = ["/planner", "/cbm-calculator", "/co2", "/fba", "/freight-class", "/pallet", "/transport", "/tools"].some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
  if (placement === "top") {
    if (!toolPage) return null;
    return <aside aria-label="Publicidad" className="mx-auto flex min-h-[58px] max-w-6xl items-center justify-center overflow-hidden border-b border-slate-100 bg-white px-3 py-1 sm:min-h-[98px]"><div className="hidden sm:block"><AdFrame format="leaderboard" /></div><div className="sm:hidden"><AdFrame format="mobile" /></div></aside>;
  }
  if (pathname === "/") return <>
    <aside aria-label="Publicidad" className="mx-auto my-8 flex min-h-[90px] max-w-[728px] items-center justify-center overflow-hidden"><div className="hidden sm:block"><AdFrame format="leaderboard" /></div><div className="sm:hidden"><AdFrame format="mobile" /></div></aside>
    <SocialBar />
  </>;
  if (pathname === "/articles" || pathname === "/guides") return <aside aria-label="Publicidad" className="mx-auto my-8 flex min-h-[300px] max-w-6xl items-center justify-center overflow-hidden border-y border-slate-100 py-4"><div className="hidden xl:block"><AdFrame format="shortRail" /></div><div className="hidden md:block xl:hidden"><AdFrame format="native" /></div><div className="hidden sm:block md:hidden"><AdFrame format="wide" /></div><div className="sm:hidden"><AdFrame format="mobile" /></div></aside>;
  if (toolPage) return null;
  return null;
}
