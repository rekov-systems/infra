import type { Metadata } from "next";
import { AccountClient } from "@/app/account/AccountClient";

export const metadata: Metadata = {
  title: "Iniciar sesión | CBM by Rekov",
  description: "Inicia sesión o continúa como invitado para usar CBM.",
  robots: { index: false, follow: false },
};

export default function LoginPage() {
  return <AccountClient view="access" />;
}
