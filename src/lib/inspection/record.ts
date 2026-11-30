import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/src/lib/supabase/admin";
import type { Database } from "@/src/types/database";
import type { ActionResult, VerificationStatus } from "@/src/types";
import {
  CRITERION_FIELDS,
  criterionFor,
  type Authenticity,
  type CriterionField,
} from "./rubric";
import type {
  InspectionCriterionResult,
  InspectionRecordRow,
  InspectionResult,
  PublicInspection,
} from "./types";

export type { InspectionRecordRow } from "./types";

export type RecordInspectionInput = {
  product_id: string;
  ratings: Record<CriterionField, number>;
  authenticity: Authenticity;
  public_notes: string | null;
  rubric_version: string;
};

export type RecordedInspection = InspectionResult & { inspector_id: string };

function rating(row: InspectionRecordRow, field: CriterionField): number {
  return Number(row[field]);
}

function verificationStatus(authenticity: Authenticity): VerificationStatus {
  return authenticity === "supported" ? "Fully Verified" : "Unverified";
}

export function criteriaFromRatings(
  ratings: Record<CriterionField, number>,
): InspectionCriterionResult[] {
  return CRITERION_FIELDS.map((field) => {
    const criterion = criterionFor(field);
    const value = ratings[field];
    return {
      field,
      rating: value as InspectionCriterionResult["rating"],
      weight: criterion.weight,
      points: (value / 4) * criterion.weight,
    };
  });
}

export function publicInspectionFromRow(
  row: InspectionRecordRow,
): PublicInspection {
  const refused =
    row.authenticity === "contradicted" || row.published_score == null;
  const ratings = Object.fromEntries(
    CRITERION_FIELDS.map((field) => [field, rating(row, field)]),
  ) as Record<CriterionField, number>;

  return {
    rubric_version: row.rubric_version,
    condition_score: refused ? null : Number(row.condition_score),
    published_score:
      row.published_score == null ? null : Number(row.published_score),
    authenticity: row.authenticity,
    verification_status: verificationStatus(row.authenticity),
    criteria: refused ? [] : criteriaFromRatings(ratings),
    public_notes: row.public_notes,
    inspected_at: row.inspected_at,
  };
}

export function inspectionResultFromRow(
  row: InspectionRecordRow,
): InspectionResult {
  return {
    ...publicInspectionFromRow(row),
    id: row.id,
    product_id: row.product_id,
  };
}

export function scoreSourceFor(
  hasInspection: boolean,
  tonevaultScore: number | null,
): "legacy" | "inspection" | null {
  if (hasInspection) return "inspection";
  if (tonevaultScore == null) return null;
  return "legacy";
}

export async function latestInspectionsByProductId(
  productIds: string[],
): Promise<Map<string, InspectionRecordRow>> {
  const latest = new Map<string, InspectionRecordRow>();
  if (productIds.length === 0) return latest;

  const supabase = createAdminClient();
  const { data, error } = await supabase
    .from("inspections")
    .select(
      "id, product_id, inspector_id, originality, structural_integrity, neck_condition, fret_condition, playability, electronics, hardware, finish_wear, dents_and_chips, cleanliness, authenticity, public_notes, condition_score, published_score, rubric_version, inspected_at",
    )
    .in("product_id", productIds)
    .order("inspected_at", { ascending: false });

  if (error) {
    throw new Error(error.message);
  }

  for (const row of data ?? []) {
    if (!latest.has(row.product_id)) {
      latest.set(row.product_id, row as InspectionRecordRow);
    }
  }

  return latest;
}

export async function recordInspection(
  client: SupabaseClient<Database>,
  input: RecordInspectionInput,
): Promise<ActionResult<RecordedInspection>> {
  const { data, error } = await client.rpc("record_inspection", {
    p_product_id: input.product_id,
    p_originality: input.ratings.originality,
    p_structural_integrity: input.ratings.structural_integrity,
    p_neck_condition: input.ratings.neck_condition,
    p_fret_condition: input.ratings.fret_condition,
    p_playability: input.ratings.playability,
    p_electronics: input.ratings.electronics,
    p_hardware: input.ratings.hardware,
    p_finish_wear: input.ratings.finish_wear,
    p_dents_and_chips: input.ratings.dents_and_chips,
    p_cleanliness: input.ratings.cleanliness,
    p_authenticity: input.authenticity,
    p_public_notes: input.public_notes,
    p_rubric_version: input.rubric_version,
  });

  if (error) {
    const message = error.message ?? "Unable to save inspection.";
    if (message.includes("UNAUTHENTICATED")) {
      return { ok: false, code: "FORBIDDEN", error: "Authentication required." };
    }
    if (message.includes("NOT_ADMIN")) {
      return {
        ok: false,
        code: "FORBIDDEN",
        error: "Administrator access is required to record inspections.",
      };
    }
    if (message.includes("LISTING_NOT_FOUND")) {
      return { ok: false, code: "NOT_FOUND", error: "Instrument not found." };
    }
    if (message.includes("INVALID_RUBRIC_VERSION")) {
      return {
        ok: false,
        code: "VALIDATION_ERROR",
        error: "This form is for Rubric V1.0 only.",
      };
    }
    if (message.includes("INVALID_NOTES")) {
      return {
        ok: false,
        code: "VALIDATION_ERROR",
        error: "Keep public notes to 600 characters or fewer.",
        issues: [{ path: "public_notes", message: "Keep public notes to 600 characters or fewer." }],
      };
    }
    return { ok: false, code: "INTERNAL_ERROR", error: message };
  }

  const payload = data as {
    id: string;
    product_id: string;
    inspector_id: string;
    rubric_version: string;
    condition_score: number;
    published_score: number | null;
    authenticity: Authenticity;
    verification_status: VerificationStatus;
    public_notes: string | null;
    inspected_at: string;
    ratings: Record<CriterionField, number>;
  } | null;

  if (!payload) {
    return { ok: false, code: "INTERNAL_ERROR", error: "Inspection was not saved." };
  }

  return {
    ok: true,
    data: {
      id: payload.id,
      product_id: payload.product_id,
      inspector_id: payload.inspector_id,
      rubric_version: payload.rubric_version,
      condition_score: payload.condition_score,
      published_score: payload.published_score,
      authenticity: payload.authenticity,
      verification_status: payload.verification_status,
      criteria: criteriaFromRatings(payload.ratings),
      public_notes: payload.public_notes,
      inspected_at: payload.inspected_at,
    },
  };
}
