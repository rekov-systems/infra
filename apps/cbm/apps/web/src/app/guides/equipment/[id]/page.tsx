import { EQUIPMENT_PROFILES } from "@cbm/catalog";
import { notFound } from "next/navigation";
import { EquipmentGuideContent } from "./EquipmentGuideContent";

export function generateStaticParams() {
  return EQUIPMENT_PROFILES.map((profile) => ({ id: profile.id }));
}

export default async function EquipmentGuidePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const profile = EQUIPMENT_PROFILES.find((item) => item.id === id);
  if (!profile) notFound();
  return <EquipmentGuideContent profile={profile} />;
}
