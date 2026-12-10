import type { Metadata } from "next";
import { AppShell } from "@/components/shell/AppShell";
import { getMessage } from "@/lib/i18n";
import "./globals.css";

export function generateMetadata(): Metadata {
  const locale = "es";
  return {
    title: getMessage(locale, "site.title"),
    description: getMessage(locale, "site.description"),
  };
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  // Keep the server render deterministic so the shell can be statically exported
  // to the browser. LocaleProvider restores the visitor's saved locale on
  // the client and updates document metadata after hydration.
  const initialLocale = "es";
  return (
    <html lang={initialLocale} dir="ltr">
      <body>
        <AppShell initialLocale={initialLocale}>{children}</AppShell>
      </body>
    </html>
  );
}
