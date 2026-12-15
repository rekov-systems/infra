"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { hasActiveAdPermission } from "./ad-permission";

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
type AdBreakpoint = { minWidth: number; format: Format };
const HOME_FORMATS: AdBreakpoint[] = [{ minWidth: 970, format: "leaderboard" }, { minWidth: 468, format: "wide" }, { minWidth: 0, format: "mobile" }];
const TOOL_FOOTER_FORMATS: AdBreakpoint[] = [{ minWidth: 768, format: "rectangle" }, { minWidth: 0, format: "mobile" }];
const GUIDE_FORMATS: AdBreakpoint[] = [{ minWidth: 768, format: "native" }, { minWidth: 468, format: "wide" }, { minWidth: 0, format: "mobile" }];
const EDITORIAL_PREFIXES = ["/guides", "/articles", "/ar-blog", "/ja-blog", "/nl-blog", "/pt-blog", "/it-blog", "/es-blog", "/ru-blog", "/kr-blog", "/vi-blog", "/chinese-article", "/de-blog", "/tr-blog", "/fr-blog", "/english-articles", "/hi-blog"];

export function isEditorialRoute(pathname: string) {
  return EDITORIAL_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
}

function ResponsiveAd({ formats, onFill }: { formats: AdBreakpoint[]; onFill: (filled: boolean) => void }) {
  const [format, setFormat] = useState<Format | null>(null);
  const formatRef = useRef<Format | null>(null);
  useEffect(() => {
    const update = () => {
      const nextFormat = formats.find((item) => window.innerWidth >= item.minWidth)?.format ?? formats[formats.length - 1].format;
      if (formatRef.current !== nextFormat) onFill(false);
      formatRef.current = nextFormat;
      setFormat(nextFormat);
    };
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, [formats, onFill]);
  return format ? <AdFrame key={format} format={format} onFill={onFill} /> : null;
}

function AdFrame({ format, onFill }: { format: Format; onFill: (filled: boolean) => void }) {
  const ad = ADS[format];
  const frameRef = useRef<HTMLIFrameElement>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const frame = frameRef.current;
    const onMessage = (event: MessageEvent) => {
      if (event.source !== frame?.contentWindow || event.data?.type !== "cbm-ad-state") return;
      setReady(event.data.filled === true);
      onFill(event.data.filled === true);
    };
    // The isolated provider document reports its result after up to 20 s.
    const timeout = window.setTimeout(() => { setReady(false); onFill(false); }, 22_000);
    window.addEventListener("message", onMessage);
    return () => { window.clearTimeout(timeout); window.removeEventListener("message", onMessage); };
  }, [format, onFill]);
  // Serve the tag from a real same-origin document. Adsterra reads the page
  // hostname while initializing, which an about:srcdoc document does not have.
  return <iframe ref={frameRef} title="Publicidad" loading="eager" referrerPolicy="strict-origin-when-cross-origin" src={`/ad-frame/${format}.html`} width={ad.width} height={ad.height} className={ready ? "block max-w-full border-0" : "hidden"} />;
}

export function FreeAdPlacements({ placement = "bottom" }: { placement?: "top" | "bottom" }) {
  const pathname = usePathname();
  const [adPermission, setAdPermission] = useState<{ pathname: string; enabled: boolean } | null>(null);
  const [filled, setFilled] = useState(false);
  const reportFill = useCallback((next: boolean) => setFilled(next), []);
  useEffect(() => {
    setFilled(false);
    setAdPermission(null);
    let live = true;
    fetch("/api/billing/access", { cache: "no-store" }).then((response) => response.ok ? response.json() : null).then((access) => { if (live) setAdPermission({ pathname, enabled: access?.adsEnabled === true }); }).catch(() => { if (live) setAdPermission({ pathname, enabled: false }); });
    return () => { live = false; };
  }, [pathname]);
  // Access can change after checkout. Never reuse a previous route's Free
  // entitlement while the new route's server status is still being checked.
  if (!hasActiveAdPermission(adPermission, pathname)) return null;
  const ad = (formats: AdBreakpoint[], className: string) => <aside aria-label="Publicidad" className={`${className}${filled ? "" : " hidden"}`}><ResponsiveAd key={pathname} formats={formats} onFill={reportFill} /></aside>;
  const toolPage = ["/planner", "/cbm-calculator", "/co2", "/fba", "/freight-class", "/pallet", "/dashboard", "/transport", "/tools"].some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
  if (placement === "top") {
    if (!toolPage) return null;
    return ad(HOME_FORMATS, "mx-auto flex max-w-6xl items-center justify-center overflow-hidden bg-white px-3");
  }
  if (toolPage) return ad(TOOL_FOOTER_FORMATS, "mx-auto my-7 flex max-w-6xl items-center justify-center overflow-hidden px-3");
  if (pathname === "/") return null;
  if (isEditorialRoute(pathname)) return ad(GUIDE_FORMATS, "mx-auto my-8 flex max-w-6xl items-center justify-center overflow-hidden py-2");
  return null;
}
