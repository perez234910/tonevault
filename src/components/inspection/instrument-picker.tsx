"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { fetchProducts, type CatalogProduct } from "@/src/lib/catalog-client";
import { scoreSource } from "@/src/lib/inspection/report";
import { instrumentTitle } from "@/src/lib/format";
import { ScoreBadge, VerificationBadge } from "../verification-badge";
import { Icon } from "../ui/icon";

type PickerState = { status: "loading" } | { status: "error" } | { status: "ready"; products: CatalogProduct[] };

/** Lists every listing, available and sold, from the public catalog API. */
export function InstrumentPicker() {
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<PickerState>({ status: "loading" });

  useEffect(() => {
    const controller = new AbortController();
    Promise.all(["available", "sold"].map((status) => fetchProducts(`/api/products?status=${status}&limit=100`, controller.signal)))
      .then(([available, sold]) => {
        if (!controller.signal.aborted) setState({ status: "ready", products: [...available.products, ...sold.products] });
      }, () => { if (!controller.signal.aborted) setState({ status: "error" }); });
    return () => controller.abort();
  }, [attempt]);

  if (state.status === "loading") return <p role="status" className="owner-access-note">Loading instruments…</p>;
  if (state.status === "error") return <div role="alert" className="empty-panel">
    <h2>Unable to load instruments</h2>
    <p>The catalog could not be reached. No instrument list can be shown.</p>
    <button type="button" className="ui-button mt-6" onClick={() => { setState({ status: "loading" }); setAttempt((value) => value + 1); }}>Retry instruments</button>
  </div>;
  if (!state.products.length) return <div className="empty-panel" role="status"><h2>No instruments listed</h2><p>Listings appear here once sellers add them.</p></div>;

  return <ul className="inspection-instruments" aria-label="Instruments">
    {state.products.map((product) => <li key={product.id}>
      <Link href={`/owner/inspections/${product.id}`} className="inspection-instrument">
        <span className="min-w-0">
          <span className="block text-[15px]">{instrumentTitle(product)}</span>
          <span className="mt-1 block text-xs text-muted">{product.finish ?? "Finish not recorded"} · {product.status === "sold" ? "Sold" : "Available"} · Vault ID {product.id.slice(0, 8)}</span>
        </span>
        <span className="inspection-instrument-status">
          <VerificationBadge status={product.verification_status} />
          <ScoreBadge score={product.tonevault_score} source={scoreSource(product)} />
        </span>
        <span className="inspection-instrument-action">Inspect <Icon name="arrow" size={13} /></span>
      </Link>
    </li>)}
  </ul>;
}
