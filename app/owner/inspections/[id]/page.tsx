import Link from "next/link";
import { Suspense } from "react";
import { Icon } from "@/src/components/ui/icon";
import { InspectionWorkspaceClient } from "@/src/components/inspection/inspection-pages";
import { inspectionMode } from "@/src/lib/inspection/mode";

export const metadata = { title: "Inspect instrument", robots: { index: false, follow: false } };

async function Workspace({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <InspectionWorkspaceClient key={id} mode={inspectionMode()} productId={id} />;
}

export default function InspectInstrumentPage({ params }: PageProps<"/owner/inspections/[id]">) {
  return <div className="page-container">
    <Link href="/owner/inspections" className="ui-link mb-7 text-muted"><Icon name="arrow" size={14} style={{ transform: "rotate(180deg)" }} />All instruments</Link>
    <Suspense fallback={<p role="status" className="owner-access-note">Loading inspection…</p>}>
      <Workspace params={params} />
    </Suspense>
  </div>;
}
