import assert from "node:assert/strict";
import test from "node:test";
import { calculateInspectionScore } from "../src/lib/inspection/calculate";
import { evaluateInspection } from "../src/lib/inspection/outcome";
import { CRITERION_FIELDS, INSPECTION_CRITERIA, RUBRIC_VERSION } from "../src/lib/inspection/rubric";
import {
  CRITERION_FIELDS as sharedCriterionFields,
  INSPECTION_CRITERIA_RULES,
  RUBRIC_VERSION as sharedRubricVersion,
  type InspectionAuthenticity,
  type InspectionRatings,
} from "../src/lib/inspection/rules";

const caseA = {
  originality: 4,
  structural_integrity: 4,
  neck_condition: 3,
  fret_condition: 3,
  playability: 4,
  electronics: 4,
  hardware: 3,
  finish_wear: 3,
  dents_and_chips: 4,
  cleanliness: 4,
} satisfies InspectionRatings;

const caseB = {
  originality: 2,
  structural_integrity: 3,
  neck_condition: 2,
  fret_condition: 1,
  playability: 2,
  electronics: 1,
  hardware: 2,
  finish_wear: 1,
  dents_and_chips: 1,
  cleanliness: 2,
} satisfies InspectionRatings;

function uniformRatings(rating: number): InspectionRatings {
  return Object.fromEntries(
    Object.keys(caseA).map((field) => [field, rating]),
  ) as InspectionRatings;
}

test("the form reads the shared rubric version, ordered fields, and weights", () => {
  assert.equal(CRITERION_FIELDS, sharedCriterionFields);
  assert.equal(RUBRIC_VERSION, sharedRubricVersion);
  assert.deepEqual(
    INSPECTION_CRITERIA.map(({ field, weight }) => ({ field, weight })),
    INSPECTION_CRITERIA_RULES,
  );
});

test("rounds defense case A from 92.5 to 93", () => {
  const result = calculateInspectionScore(caseA);

  assert.equal(result.conditionScore, 93);
});

test("scores defense case B at 45", () => {
  assert.equal(calculateInspectionScore(caseB).conditionScore, 45);
});

test("returns each criterion's awarded points in rubric order", () => {
  const { criteria } = calculateInspectionScore(caseA);

  assert.deepEqual(criteria, [
    { field: "originality", rating: 4, weight: 20, points: 20 },
    { field: "structural_integrity", rating: 4, weight: 15, points: 15 },
    { field: "neck_condition", rating: 3, weight: 10, points: 7.5 },
    { field: "fret_condition", rating: 3, weight: 10, points: 7.5 },
    { field: "playability", rating: 4, weight: 10, points: 10 },
    { field: "electronics", rating: 4, weight: 15, points: 15 },
    { field: "hardware", rating: 3, weight: 5, points: 3.75 },
    { field: "finish_wear", rating: 3, weight: 5, points: 3.75 },
    { field: "dents_and_chips", rating: 4, weight: 5, points: 5 },
    { field: "cleanliness", rating: 4, weight: 5, points: 5 },
  ]);
});

test("keeps a zero condition score and supplies 1 if it can be published", () => {
  const result = calculateInspectionScore(uniformRatings(0));

  assert.equal(result.conditionScore, 0);
  assert.equal(result.scoreIfPublished, 1);
});

test("scores perfect ratings at 100", () => {
  const result = calculateInspectionScore(uniformRatings(4));

  assert.equal(result.conditionScore, 100);
  assert.equal(result.scoreIfPublished, 100);
});

test("requires every criterion rating to be an integer from 0 to 4", () => {
  for (const invalid of [-1, 1.5, 5, NaN, "4", undefined]) {
    assert.throws(
      () => calculateInspectionScore({ ...caseA, electronics: invalid } as InspectionRatings),
      /electronics must be an integer from 0 to 4/,
    );
  }
});

test("publishes both supported defense cases as Fully Verified", () => {
  for (const [ratings, expectedScore] of [[caseA, 93], [caseB, 45]] as const) {
    const result = evaluateInspection(ratings, "supported");

    assert.equal(result.publishedScore, expectedScore);
    assert.equal(result.verificationStatus, "Fully Verified");
  }
});

test("keeps a condition score available when authenticity is inconclusive", () => {
  const result = evaluateInspection(caseA, "inconclusive");

  assert.equal(result.authenticity, "inconclusive");
  assert.equal(result.publishedScore, 93);
  assert.equal(result.verificationStatus, "Unverified");
});

test("refuses defense case C even when the condition score is high", () => {
  const result = evaluateInspection(caseA, "contradicted");

  assert.equal(result.authenticity, "contradicted");
  assert.equal(result.conditionScore, 93);
  assert.equal(result.publishedScore, null);
  assert.equal(result.verificationStatus, "Unverified");
});

test("uses the publication minimum only when the score is eligible", () => {
  const zeroRatings = uniformRatings(0);

  assert.equal(evaluateInspection(zeroRatings, "supported").publishedScore, 1);
  assert.equal(evaluateInspection(zeroRatings, "contradicted").publishedScore, null);
});

test("rejects unknown authenticity values before deciding publication", () => {
  assert.throws(
    () => evaluateInspection(caseA, "guessed" as InspectionAuthenticity),
    /authenticity must be supported, inconclusive, or contradicted/,
  );
});
