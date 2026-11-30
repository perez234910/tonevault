import assert from "node:assert/strict";
import test from "node:test";
import {
  CRITERION_FIELDS,
  type CriterionField,
  type InspectionRating,
} from "../src/lib/inspection/rubric";
import {
  criteriaFromRatings,
  publicInspectionFromRow,
  scoreSourceFor,
} from "../src/lib/inspection/record";
import type { InspectionRecordRow } from "../src/lib/inspection/types";

const CASE_A: InspectionRating[] = [4, 4, 3, 3, 4, 4, 3, 3, 4, 4];
const CASE_B: InspectionRating[] = [2, 3, 2, 1, 2, 1, 2, 1, 1, 2];

function ratings(values: InspectionRating[]) {
  return Object.fromEntries(
    CRITERION_FIELDS.map((field, index) => [field, values[index]]),
  ) as Record<CriterionField, number>;
}

function row(
  values: InspectionRating[],
  authenticity: InspectionRecordRow["authenticity"],
  published: number | null,
  condition: number,
): InspectionRecordRow {
  const rated = ratings(values);
  return {
    id: "11111111-1111-4111-8111-111111111111",
    product_id: "22222222-2222-4222-8222-222222222222",
    inspector_id: "33333333-3333-4333-8333-333333333333",
    ...rated,
    authenticity,
    public_notes: null,
    condition_score: condition,
    published_score: published,
    rubric_version: "1.0",
    inspected_at: "2026-11-30T00:00:00.000Z",
  };
}

test("case A maps to a published 93 with full verification", () => {
  const inspection = publicInspectionFromRow(row(CASE_A, "supported", 93, 93));
  assert.equal(inspection.condition_score, 93);
  assert.equal(inspection.published_score, 93);
  assert.equal(inspection.verification_status, "Fully Verified");
  assert.equal(inspection.criteria.length, 10);
  assert.equal(
    inspection.criteria.find((item) => item.field === "originality")?.points,
    20,
  );
});

test("case B maps to a published 45", () => {
  const inspection = publicInspectionFromRow(row(CASE_B, "supported", 45, 45));
  assert.equal(inspection.published_score, 45);
  assert.equal(inspection.verification_status, "Fully Verified");
});

test("case C contradicted inspection is refused with no published score", () => {
  const inspection = publicInspectionFromRow(row(CASE_A, "contradicted", null, 93));
  assert.equal(inspection.condition_score, null);
  assert.deepEqual(inspection.criteria, []);
  assert.equal(inspection.published_score, null);
  assert.equal(inspection.authenticity, "contradicted");
  assert.equal(inspection.verification_status, "Unverified");
});

test("score_source is inspection once a record exists, otherwise legacy or null", () => {
  assert.equal(scoreSourceFor(true, 93), "inspection");
  assert.equal(scoreSourceFor(true, null), "inspection");
  assert.equal(scoreSourceFor(false, 94), "legacy");
  assert.equal(scoreSourceFor(false, null), null);
});

test("criterion points are rating divided by 4 times weight", () => {
  const points = criteriaFromRatings(ratings(CASE_A));
  const total = points.reduce((sum, item) => sum + item.points, 0);
  assert.equal(Math.round(total), 93);
});
