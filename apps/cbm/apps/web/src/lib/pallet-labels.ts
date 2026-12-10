import type { MessageKey } from "./i18n";

const palletTypeKeys: Record<string, MessageKey> = {
  eur: "pallet.typeEur",
  us48: "pallet.typeUs48",
  asia: "pallet.typeAsia",
};

export function palletTypeLabel(id: string, translate: (key: MessageKey) => string): string {
  const key = palletTypeKeys[id];
  return key ? translate(key) : id;
}
