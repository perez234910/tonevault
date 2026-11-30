"use client";

import Link from "next/link";

export default function InspectionsError({ reset }: { reset: () => void }) {
  return <div className="page-container"><h1>Inspections unavailable</h1><section className="empty-panel"><p role="alert">This view could not be loaded. No inspection was submitted or changed.</p><div className="mt-6 flex flex-wrap justify-center gap-3"><button type="button" className="ui-button" onClick={reset}>Try again</button><Link href="/owner" className="ui-button ui-button--primary">Owner dashboard</Link></div></section></div>;
}
