import type { VerificationStatus } from "@/src/types";
import { authenticityLabel, criterionFor, formatPoints, ratingLabel, type InspectionRating } from "@/src/lib/inspection/rubric";
import { formatInspectionDate, reportState } from "@/src/lib/inspection/report";
import type { InspectionCriterionResult, ProductInspectionFields, PublicInspection } from "@/src/lib/inspection/types";
import { VerificationBadge } from "./verification-badge";

type ReportProduct = { tonevault_score: number | null; verification_status: VerificationStatus } & ProductInspectionFields;

/** Customer-facing verification section on Product Detail. */
export function InspectionReport({ product }: { product: ReportProduct }) {
  const state = reportState(product);
  return <section className="detail-section" aria-labelledby="inspection-heading">
    <h2 id="inspection-heading" className="text-base">ToneVault inspection</h2>
    {state.kind === "inspected" ? <InspectionOutcome inspection={state.inspection} /> : null}
    {state.kind === "refused" ? <InspectionOutcome inspection={state.inspection} /> : null}
    {state.kind === "legacy" ? <>
      <p className="inspection-score mt-5" aria-label={`Legacy listing score ${state.score} out of 100`}>{state.score}<small>/ 100</small></p>
      <p className="inspection-notice">
        <strong>Legacy listing score.</strong> Recorded with the listing before ToneVault&apos;s standardized inspection. It has no criterion breakdown or inspection date and is not the result of a ToneVault inspection. A completed inspection will replace it.
      </p>
    </> : null}
    {state.kind === "pending" ? <p className="inspection-notice">
      <strong>No ToneVault inspection on file.</strong> {product.verification_status === "Unverified"
        ? "This is a seller-submitted listing that ToneVault has not inspected."
        : "The verification status was recorded with the listing. No standardized inspection or ToneVault Score is on file yet."}
    </p> : null}
  </section>;
}

/** Shared by Product Detail and the inspector result screen; renders only server- or fixture-provided values. */
export function InspectionOutcome({ inspection }: { inspection: PublicInspection }) {
  const refused = inspection.published_score === null || inspection.authenticity === "contradicted";
  return <div>
    {inspection.sample ? <p className="inspection-notice" data-tone="sample">Fictional sample inspection for local preview. It is not a ToneVault record or inspection evidence.</p> : null}
    {refused ? <p className="inspection-notice" data-tone="refused">
      <strong>Verification refused.</strong> {inspection.authenticity === "contradicted"
        ? "The inspection found evidence that contradicts the stated make, model or year. No ToneVault Score is published for this instrument."
        : "No ToneVault Score is published for this instrument."}
    </p> : <div className="inspection-summary">
      <p className="inspection-score" aria-label={`ToneVault Score ${inspection.published_score} out of 100`}>{inspection.published_score}<small>/ 100</small></p>
      <div className="inspection-facts">
        <VerificationBadge status={inspection.verification_status} />
        <span>Authenticity: {inspection.authenticity === "inconclusive" ? "Pending" : authenticityLabel(inspection.authenticity)}</span>
      </div>
    </div>}
    {!refused && inspection.authenticity === "inconclusive" ? <p className="inspection-notice">
      <strong>Authenticity pending.</strong> The condition score is published, but the evidence could not confirm the stated make, model or year, so ToneVault has not verified this instrument.
    </p> : null}
    <p className="mt-4 text-xs text-muted">Inspected {formatInspectionDate(inspection.inspected_at)} · Rubric {inspection.rubric_version}</p>
    {!refused ? <CriterionBreakdown criteria={inspection.criteria} /> : null}
    {inspection.public_notes ? <div className="mt-5">
      <h3 className="text-[13px] font-medium">Inspector&apos;s notes</h3>
      <p className="mt-2 text-sm leading-6 text-muted">{inspection.public_notes}</p>
    </div> : null}
  </div>;
}

export function CriterionBreakdown({ criteria }: { criteria: InspectionCriterionResult[] }) {
  return <dl className="inspection-breakdown" aria-label="Inspection criteria">
    {criteria.map((result) => {
      const criterion = criterionFor(result.field);
      return <div key={result.field}>
        <dt>{criterion.label}</dt>
        <dd>
          <span>{ratingLabel(result.rating)}</span>
          <RatingMeter rating={result.rating} />
          <span className="inspection-points">{formatPoints(result.points)} of {result.weight}</span>
        </dd>
      </div>;
    })}
  </dl>;
}

function RatingMeter({ rating }: { rating: InspectionRating }) {
  return <span className="rating-meter" aria-hidden="true">
    {[1, 2, 3, 4].map((step) => <span key={step} data-on={step <= rating ? "" : undefined} />)}
  </span>;
}
