import type { VerificationStatus } from "@/src/types";
import type { ProductInspectionFields, PublicInspection, ScoreSource } from "./types";

type ScoredProduct = { tonevault_score: number | null; verification_status: VerificationStatus } & ProductInspectionFields;

export type InspectionReportState =
  | { kind: "inspected"; inspection: PublicInspection }
  | { kind: "refused"; inspection: PublicInspection }
  | { kind: "legacy"; score: number }
  | { kind: "pending" };

/**
 * Scores are treated as legacy unless the API says they came from an inspection.
 * Until the inspection backend exists, every stored score was seeded, so this
 * default is accurate; once `score_source` is sent, the API decides.
 */
export function scoreSource(product: ScoredProduct): ScoreSource | null {
  if (product.score_source !== undefined) return product.score_source;
  if (product.latest_inspection) return "inspection";
  return product.tonevault_score == null ? null : "legacy";
}

export function reportState(product: ScoredProduct): InspectionReportState {
  const inspection = product.latest_inspection ?? null;
  if (inspection) {
    return inspection.published_score === null || inspection.authenticity === "contradicted"
      ? { kind: "refused", inspection }
      : { kind: "inspected", inspection };
  }
  if (product.tonevault_score != null && scoreSource(product) !== "inspection") return { kind: "legacy", score: product.tonevault_score };
  return { kind: "pending" };
}

export function formatInspectionDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Date not recorded";
  return new Intl.DateTimeFormat("en-PH", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Manila" }).format(date);
}
