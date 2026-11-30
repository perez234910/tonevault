import { z } from "zod";
import {
  AUTHENTICITY_OPTIONS,
  CRITERION_FIELDS,
  PUBLIC_NOTES_MAX_LENGTH,
  RUBRIC_VERSION,
  type CriterionField,
  type InspectionRating,
} from "./rubric";
import type { InspectionDraft, InspectionSubmission } from "./types";

const ratingSchema = z.union([z.literal(0), z.literal(1), z.literal(2), z.literal(3), z.literal(4)]);
const authenticitySchema = z.enum(AUTHENTICITY_OPTIONS.map((option) => option.value) as ["supported", "inconclusive", "contradicted"]);
const verificationSchema = z.enum(["Unverified", "Remote Verified", "Fully Verified"]);

const criterionResultSchema = z.object({
  field: z.enum(CRITERION_FIELDS),
  rating: ratingSchema,
  weight: z.number().positive(),
  points: z.number().min(0),
});

export const publicInspectionSchema = z.object({
  rubric_version: z.string().min(1),
  condition_score: z.number().int().min(0).max(100).nullable(),
  published_score: z.number().int().min(1).max(100).nullable(),
  authenticity: authenticitySchema,
  verification_status: verificationSchema,
  criteria: z.array(criterionResultSchema).max(CRITERION_FIELDS.length),
  public_notes: z.string().nullable(),
  inspected_at: z.string().min(1),
  sample: z.literal(true).optional(),
}).superRefine((inspection, context) => {
  const refused = inspection.authenticity === "contradicted" || inspection.published_score === null;
  const fields = new Set(inspection.criteria.map((criterion) => criterion.field));
  if (!refused && fields.size !== CRITERION_FIELDS.length) {
    context.addIssue({ code: "custom", message: "Each criterion must appear once." });
  }
  if (inspection.authenticity === "contradicted" && inspection.published_score !== null) {
    context.addIssue({ code: "custom", message: "A contradicted inspection cannot publish a score." });
  }
  if (inspection.authenticity === "contradicted" && inspection.verification_status === "Fully Verified") {
    context.addIssue({ code: "custom", message: "A contradicted inspection cannot be fully verified." });
  }
});

export const inspectionResultSchema = z.object({
  id: z.string().min(1),
  product_id: z.string().uuid(),
  rubric_version: z.string().min(1),
  condition_score: z.number().int().min(0).max(100),
  published_score: z.number().int().min(1).max(100).nullable(),
  authenticity: authenticitySchema,
  verification_status: verificationSchema,
  criteria: z.array(criterionResultSchema).length(CRITERION_FIELDS.length),
  public_notes: z.string().nullable(),
  inspected_at: z.string().min(1),
  sample: z.literal(true).optional(),
}).superRefine((inspection, context) => {
  const fields = new Set(inspection.criteria.map((criterion) => criterion.field));
  if (fields.size !== CRITERION_FIELDS.length) context.addIssue({ code: "custom", message: "Each criterion must appear once." });
  if (inspection.authenticity === "contradicted" && inspection.published_score !== null) {
    context.addIssue({ code: "custom", message: "A contradicted inspection cannot publish a score." });
  }
  if (inspection.authenticity === "contradicted" && inspection.verification_status === "Fully Verified") {
    context.addIssue({ code: "custom", message: "A contradicted inspection cannot be fully verified." });
  }
});

export const productInspectionFieldsSchema = {
  score_source: z.enum(["legacy", "inspection"]).nullable().optional(),
  latest_inspection: publicInspectionSchema.nullable().optional(),
};

export type DraftIssue = { path: string; message: string };

export type DraftValidation =
  | { ok: true; submission: InspectionSubmission }
  | { ok: false; issues: DraftIssue[]; missing: CriterionField[] };

export function emptyDraft(): InspectionDraft {
  return { ratings: {}, authenticity: null, public_notes: "" };
}

export function isRating(value: unknown): value is InspectionRating {
  return ratingSchema.safeParse(value).success;
}

export function assessedCount(draft: InspectionDraft): number {
  return CRITERION_FIELDS.filter((field) => isRating(draft.ratings[field])).length;
}

/** Validates a draft in rubric order. Nothing is defaulted: every criterion needs a deliberate rating. */
export function validateDraft(draft: InspectionDraft): DraftValidation {
  const issues: DraftIssue[] = [];
  const missing: CriterionField[] = [];
  for (const field of CRITERION_FIELDS) {
    const rating = draft.ratings[field];
    if (rating === undefined) {
      missing.push(field);
      issues.push({ path: `ratings.${field}`, message: "Choose a rating for this criterion." });
    } else if (!isRating(rating)) {
      missing.push(field);
      issues.push({ path: `ratings.${field}`, message: "Ratings must be Excellent, Good, Fair, Poor or Unsatisfactory." });
    }
  }
  if (!authenticitySchema.safeParse(draft.authenticity).success) {
    issues.push({ path: "authenticity", message: "Record the authenticity assessment." });
  }
  const notes = draft.public_notes.trim();
  if (notes.length > PUBLIC_NOTES_MAX_LENGTH) {
    issues.push({ path: "public_notes", message: `Keep public notes to ${PUBLIC_NOTES_MAX_LENGTH} characters or fewer.` });
  }
  if (issues.length) return { ok: false, issues, missing };
  return {
    ok: true,
    submission: {
      rubric_version: RUBRIC_VERSION,
      ratings: Object.fromEntries(CRITERION_FIELDS.map((field) => [field, draft.ratings[field]])) as Record<CriterionField, InspectionRating>,
      authenticity: draft.authenticity!,
      public_notes: notes || null,
    },
  };
}
