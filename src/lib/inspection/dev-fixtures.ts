/**
 * DEVELOPMENT FIXTURES — local sample mode only (TONEVAULT_MOCK_DATA=true in
 * development). Nothing here is saved, and nothing here is production data.
 *
 * Fixture results reuse the server's own scoring and publication rules
 * (`evaluateInspection`, Member 4), so local sample mode cannot drift from the
 * saved behaviour. Production results come only from the inspection API.
 */
import type { VerificationStatus } from "@/src/types";
import { evaluateInspection } from "./outcome";
import { calculateInspectionScore } from "./calculate";
import { CRITERION_FIELDS, RUBRIC_VERSION, type CriterionField, type InspectionRating } from "./rubric";
import type { InspectionResult, InspectionSubmission, PublicInspection } from "./types";

/** Server rounding: nearest integer with .5 upward. */
export function fixtureConditionScore(ratings: Record<CriterionField, InspectionRating>): number {
  return calculateInspectionScore(ratings).conditionScore;
}

export function calculateFixtureInspection(
  productId: string,
  // Kept for the adapter's signature; the agreed rule does not depend on the previous status.
  _currentStatus: VerificationStatus,
  submission: InspectionSubmission,
  inspectedAt = new Date().toISOString(),
): InspectionResult {
  const outcome = evaluateInspection(submission.ratings, submission.authenticity);
  return {
    id: `fixture-${productId.slice(-4)}-${inspectedAt}`,
    product_id: productId,
    rubric_version: submission.rubric_version,
    condition_score: outcome.conditionScore,
    published_score: outcome.publishedScore,
    authenticity: submission.authenticity,
    verification_status: outcome.verificationStatus,
    criteria: outcome.criteria.map(({ field, rating, weight, points }) => ({ field, rating: rating as InspectionRating, weight, points })),
    public_notes: submission.public_notes,
    inspected_at: inspectedAt,
    sample: true,
  };
}

/** Mirrors the public catalog: a refused inspection exposes no score or breakdown. */
function publicSample(result: InspectionResult): PublicInspection {
  const refused = result.published_score === null;
  return {
    rubric_version: result.rubric_version,
    condition_score: refused ? null : result.condition_score,
    published_score: result.published_score,
    authenticity: result.authenticity,
    verification_status: result.verification_status,
    criteria: refused ? [] : result.criteria,
    public_notes: result.public_notes,
    inspected_at: result.inspected_at,
    sample: true,
  };
}

function sampleInspection(ratings: InspectionRating[], authenticity: InspectionSubmission["authenticity"], notes: string): PublicInspection {
  const submission: InspectionSubmission = {
    rubric_version: RUBRIC_VERSION,
    ratings: Object.fromEntries(CRITERION_FIELDS.map((field, index) => [field, ratings[index]])) as Record<CriterionField, InspectionRating>,
    authenticity,
    public_notes: notes,
  };
  return publicSample(calculateFixtureInspection("sample", "Unverified", submission, "2026-11-28T06:00:00.000Z"));
}

/** Fictional inspections attached to two sample-mode listings so every report state can be reviewed locally. */
export const SAMPLE_INSPECTIONS = {
  /** ES-335 sample: 91.25 → 91, Supported. Matches its fictional listing score. */
  inspected: sampleInspection([4, 4, 3, 3, 4, 4, 3, 3, 4, 3], "supported",
    "Fictional sample note: original electronics, a professionally set neck and light binding checking."),
  /** PRS sample: high condition score but Contradicted, so verification is refused and no score is published. */
  refused: sampleInspection([4, 4, 3, 3, 4, 4, 3, 3, 4, 4], "contradicted",
    "Fictional sample note: the serial format does not match the stated year."),
} as const;
