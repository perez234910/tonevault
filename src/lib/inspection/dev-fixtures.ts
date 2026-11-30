/**
 * DEVELOPMENT FIXTURES — local sample mode only (TONEVAULT_MOCK_DATA=true in
 * development). Nothing here is saved, and nothing here is production data.
 *
 * `calculateFixtureInspection` mirrors the agreed rubric so the interface can
 * be exercised locally before Member 4's endpoint exists. The server remains
 * authoritative: production results come only from the inspection API. The
 * verification-outcome rule below is the proposal in issue #50 §5 and may change.
 */
import type { VerificationStatus } from "@/src/types";
import { CRITERION_FIELDS, criterionFor, RUBRIC_VERSION, type CriterionField, type InspectionRating } from "./rubric";
import type { InspectionResult, InspectionSubmission, PublicInspection } from "./types";

/** Rounds to the nearest integer with .5 upward, using quarter points to avoid floating-point error. */
export function fixtureConditionScore(ratings: Record<CriterionField, InspectionRating>): number {
  const quarterPoints = CRITERION_FIELDS.reduce((sum, field) => sum + ratings[field] * criterionFor(field).weight, 0);
  return Math.floor((quarterPoints + 2) / 4);
}

export function fixtureVerification(current: VerificationStatus, authenticity: InspectionSubmission["authenticity"]): VerificationStatus {
  if (authenticity === "supported") return "Fully Verified";
  if (authenticity === "contradicted") return "Unverified";
  return current === "Fully Verified" ? "Remote Verified" : current;
}

export function calculateFixtureInspection(
  productId: string,
  currentStatus: VerificationStatus,
  submission: InspectionSubmission,
  inspectedAt = new Date().toISOString(),
): InspectionResult {
  const conditionScore = fixtureConditionScore(submission.ratings);
  const refused = submission.authenticity === "contradicted";
  return {
    id: `fixture-${productId.slice(-4)}-${inspectedAt}`,
    product_id: productId,
    rubric_version: submission.rubric_version,
    condition_score: conditionScore,
    published_score: refused ? null : Math.max(1, conditionScore),
    authenticity: submission.authenticity,
    verification_status: fixtureVerification(currentStatus, submission.authenticity),
    criteria: CRITERION_FIELDS.map((field) => {
      const weight = criterionFor(field).weight;
      const rating = submission.ratings[field];
      return { field, rating, weight, points: (rating * weight) / 4 };
    }),
    public_notes: submission.public_notes,
    inspected_at: inspectedAt,
    sample: true,
  };
}

function sampleInspection(
  ratings: InspectionRating[],
  authenticity: InspectionSubmission["authenticity"],
  currentStatus: VerificationStatus,
  notes: string,
): PublicInspection {
  const submission: InspectionSubmission = {
    rubric_version: RUBRIC_VERSION,
    ratings: Object.fromEntries(CRITERION_FIELDS.map((field, index) => [field, ratings[index]])) as Record<CriterionField, InspectionRating>,
    authenticity,
    public_notes: notes,
  };
  const result = calculateFixtureInspection("sample", currentStatus, submission, "2026-11-28T06:00:00.000Z");
  return Object.fromEntries(Object.entries(result).filter(([key]) => key !== "id" && key !== "product_id")) as PublicInspection;
}

/** Fictional inspections attached to two sample-mode listings so every report state can be reviewed locally. */
export const SAMPLE_INSPECTIONS = {
  /** ES-335 sample: 91.25 → 91, Supported. Matches its fictional listing score. */
  inspected: sampleInspection([4, 4, 3, 3, 4, 4, 3, 3, 4, 3], "supported", "Fully Verified",
    "Fictional sample note: original electronics, a professionally set neck and light binding checking."),
  /** PRS sample: high condition score but Contradicted, so verification is refused and no score is published. */
  refused: sampleInspection([4, 4, 3, 3, 4, 4, 3, 3, 4, 4], "contradicted", "Unverified",
    "Fictional sample note: the serial format does not match the stated year."),
} as const;
