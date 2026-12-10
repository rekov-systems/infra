import en from "@/messages/en.json";
import ar from "@/messages/ar.json";
import de from "@/messages/de.json";
import es from "@/messages/es.json";
import fr from "@/messages/fr.json";
import hi from "@/messages/hi.json";
import it from "@/messages/it.json";
import ja from "@/messages/ja.json";
import ko from "@/messages/ko.json";
import nl from "@/messages/nl.json";
import pl from "@/messages/pl.json";
import pt from "@/messages/pt.json";
import ru from "@/messages/ru.json";
import tr from "@/messages/tr.json";
import vi from "@/messages/vi.json";
import zh from "@/messages/zh.json";

type MessageKey = keyof typeof en;
type Locale = "en" | "ar" | "de" | "es" | "fr" | "hi" | "it" | "ja" | "ko" | "nl" | "pl" | "pt" | "ru" | "tr" | "vi" | "zh";

// Keep locale completeness in the type checker: removing a key from any
// translated catalog must fail the web build instead of silently falling back
// to English at runtime.
const catalogs = {
  en,
  ko,
  tr,
  zh,
  es,
  ar,
  de,
  fr,
  hi,
  ja,
  it,
  ru,
  pt,
  nl,
  pl,
  vi,
} satisfies Record<Locale, Record<MessageKey, string>>;

export function getMessage(locale: string, key: string): string {
  const dict = catalogs[locale as Locale] ?? en;
  return (dict as Record<string, string>)[key] ?? (en as Record<string, string>)[key] ?? key;
}

export function formatNumber(locale: string, value: number, fractionDigits?: number): string {
  const options: Intl.NumberFormatOptions = fractionDigits === undefined
    ? {}
    : { minimumFractionDigits: fractionDigits, maximumFractionDigits: fractionDigits };
  return new Intl.NumberFormat(locale, options).format(value);
}

export type { MessageKey };
