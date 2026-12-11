import type { Metadata } from "next";
import { DesktopEntry } from "./DesktopEntry";

export const metadata: Metadata = {
  title: "CBM Desktop | Rekov",
  robots: { index: false, follow: false },
};

export default function DesktopPage() {
  return <DesktopEntry />;
}
