import type { VerificationStatus } from "@/src/types";
import { calculateInspectionScore } from "./calculate";
import {
  INSPECTION_AUTHENTICITY,
  type InspectionAuthenticity,
  type InspectionRatings,
} from "./rules";

export function evaluateInspection(
  ratings: InspectionRatings,
  authenticity: InspectionAuthenticity,
) {
  if (!INSPECTION_AUTHENTICITY.includes(authenticity)) {
    throw new RangeError("authenticity must be supported, inconclusive, or contradicted.");
  }

  const { conditionScore, scoreIfPublished, criteria } =
    calculateInspectionScore(ratings);
  const verificationStatus: VerificationStatus =
    authenticity === "supported" ? "Fully Verified" : "Unverified";

  return {
    authenticity,
    conditionScore,
    publishedScore: authenticity === "contradicted" ? null : scoreIfPublished,
    verificationStatus,
    criteria,
  };
}
