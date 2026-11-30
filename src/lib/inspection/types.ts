/**
 * PROVISIONAL inspection contract types (issue #50). Members 1 and 4 own the
 * final schema and API. Only `service.ts` and `validation.ts` should need to
 * change when the contract is agreed.
 */
import type { VerificationStatus } from "@/src/types";
import type { Authenticity, CriterionField, InspectionRating } from "./rubric";

export type ScoreSource = "legacy" | "inspection";

export type InspectionCriterionResult = {
  field: CriterionField;
  rating: InspectionRating;
  weight: number;
  /** Server-calculated points for this criterion (rating ÷ 4 × weight). */
  points: number;
};

/** Public-safe inspection fields shown to customers. */
export type PublicInspection = {
  rubric_version: string;
  /** Calculated condition score, 0–100. Null on the public catalog when verification is refused. */
  condition_score: number | null;
  /** Score published on the listing, or null when verification is refused. */
  published_score: number | null;
  authenticity: Authenticity;
  verification_status: VerificationStatus;
  criteria: InspectionCriterionResult[];
  public_notes: string | null;
  inspected_at: string;
  /** Present only on fictional local-preview fixtures, never on saved records. */
  sample?: true;
};

export type InspectionResult = PublicInspection & { id: string; product_id: string };

export type InspectionDraft = {
  ratings: Partial<Record<CriterionField, InspectionRating>>;
  authenticity: Authenticity | null;
  public_notes: string;
};

export type InspectionSubmission = {
  rubric_version: string;
  ratings: Record<CriterionField, InspectionRating>;
  authenticity: Authenticity;
  public_notes: string | null;
};

/** Database row for public.inspections (Member 1). */
export type InspectionRecordRow = {
  id: string;
  product_id: string;
  inspector_id: string;
  originality: number;
  structural_integrity: number;
  neck_condition: number;
  fret_condition: number;
  playability: number;
  electronics: number;
  hardware: number;
  finish_wear: number;
  dents_and_chips: number;
  cleanliness: number;
  authenticity: Authenticity;
  public_notes: string | null;
  condition_score: number;
  published_score: number | null;
  rubric_version: string;
  inspected_at: string;
};

/** Inspection fields the catalog API may add to products (issue #50 §4). */
export type ProductInspectionFields = {
  score_source?: ScoreSource | null;
  latest_inspection?: PublicInspection | null;
};
