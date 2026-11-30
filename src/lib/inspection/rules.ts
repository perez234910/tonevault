export const RUBRIC_VERSION = "1.0";
export const MAX_INSPECTION_RATING = 4;
export const INSPECTION_AUTHENTICITY = ["supported", "inconclusive", "contradicted"] as const;

export const INSPECTION_CRITERIA_RULES = [
  { field: "originality", weight: 20 },
  { field: "structural_integrity", weight: 15 },
  { field: "neck_condition", weight: 10 },
  { field: "fret_condition", weight: 10 },
  { field: "playability", weight: 10 },
  { field: "electronics", weight: 15 },
  { field: "hardware", weight: 5 },
  { field: "finish_wear", weight: 5 },
  { field: "dents_and_chips", weight: 5 },
  { field: "cleanliness", weight: 5 },
] as const;

export type CriterionField = (typeof INSPECTION_CRITERIA_RULES)[number]["field"];
export const CRITERION_FIELDS: readonly CriterionField[] =
  INSPECTION_CRITERIA_RULES.map(({ field }) => field);

export type InspectionAuthenticity = (typeof INSPECTION_AUTHENTICITY)[number];
export type InspectionRatings = Readonly<Record<CriterionField, number>>;
