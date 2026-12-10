import { notFound } from "next/navigation";
import { ToolCalculator } from "@/components/tools/ToolCalculator";

type ToolSlug = "freight-density" | "chargeable-weight" | "freight-cost" | "stowage-factor" | "boxes-fit" | "container-count" | "cbm-converter" | "volume-converter" | "inches-decimal" | "warehouse-capacity" | "pallet-container" | "warehouse-storage-cost" | "pallet-storage-cost";
const tools: Record<ToolSlug, true> = {
  "freight-density": true,
  "chargeable-weight": true,
  "freight-cost": true,
  "stowage-factor": true,
  "boxes-fit": true,
  "container-count": true,
  "cbm-converter": true,
  "volume-converter": true,
  "inches-decimal": true,
  "warehouse-capacity": true,
  "pallet-container": true,
  "warehouse-storage-cost": true,
  "pallet-storage-cost": true,
};

export function generateStaticParams() {
  return Object.keys(tools).map((slug) => ({ slug }));
}

export default async function ToolPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (!Object.hasOwn(tools, slug)) notFound();
  const toolSlug = slug as ToolSlug;
  return <ToolCalculator kind={toolSlug} />;
}
