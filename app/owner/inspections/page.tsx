import Link from "next/link";
import { Icon } from "@/src/components/ui/icon";
import { InspectionListClient } from "@/src/components/inspection/inspection-pages";
import { inspectionMode } from "@/src/lib/inspection/mode";

export const metadata = { title: "Inspections", robots: { index: false, follow: false } };

export default function InspectionsPage() {
  return <div className="page-container owner-layout">
    <aside className="owner-sidebar">
      <h2 className="text-base">Seller studio</h2>
      <nav aria-label="Owner navigation" className="mt-5">
        <Link href="/owner">Overview <Icon name="arrow" size={13} /></Link>
        <Link href="/owner/inspections" aria-current="page">Inspections <Icon name="arrow" size={13} /></Link>
        <Link href="/browse">Storefront <Icon name="arrow" size={13} /></Link>
      </nav>
    </aside>
    <div className="min-w-0">
      <header>
        <h1 className="text-3xl">Inspections</h1>
        <p className="mt-3 max-w-2xl text-sm leading-6 text-muted">Choose an instrument to assess against the ToneVault Inspection Rubric. Scores are calculated and saved by the server; legacy listing scores are replaced only by a completed inspection.</p>
      </header>
      <div className="mt-8"><InspectionListClient mode={inspectionMode()} /></div>
    </div>
  </div>;
}
