"use client";

import { useRouter } from "next/navigation";
import { ScaleCatalogView, type ScaleId } from "@/components/personal/ScaleCatalogView";

export default function PersonalCatalogPage() {
  const router = useRouter();

  return (
    <ScaleCatalogView
      onStartAction={(id: ScaleId) => {
        router.push(`/assess/${encodeURIComponent(id)}`);
      }}
    />
  );
}
