import assert from "node:assert/strict";
import { test } from "node:test";
import {
  AUTHENTICITY_OPTIONS,
  CRITERION_FIELDS,
  INSPECTION_CRITERIA,
  INSPECTION_GROUPS,
  INSPECTION_RATINGS,
  RUBRIC_VERSION,
  type CriterionField,
  type InspectionRating,
} from "../src/lib/inspection/rubric";
import { assessedCount, emptyDraft, validateDraft } from "../src/lib/inspection/validation";
import { calculateFixtureInspection, fixtureConditionScore, SAMPLE_INSPECTIONS } from "../src/lib/inspection/dev-fixtures";
import { INSPECTION_ENDPOINT, InspectionSubmitError, resolveInspectionMode, submitInspection } from "../src/lib/inspection/service";
import { reportState, scoreSource } from "../src/lib/inspection/report";
import type { InspectionSubmission } from "../src/lib/inspection/types";
import { parseProductsEnvelope } from "../src/lib/catalog-client";
import { parseProductDetail, ProductLoadError } from "../src/lib/product-detail-client";
import { previewProducts, previewSeller } from "../src/lib/catalog/mock-data";

const AGREED_WEIGHTS: Record<CriterionField, number> = {
  originality: 20, structural_integrity: 15, neck_condition: 10, fret_condition: 10, playability: 10,
  electronics: 15, hardware: 5, finish_wear: 5, dents_and_chips: 5, cleanliness: 5,
};
const CASE_A: InspectionRating[] = [4, 4, 3, 3, 4, 4, 3, 3, 4, 4];
const CASE_B: InspectionRating[] = [2, 3, 2, 1, 2, 1, 2, 1, 1, 2];
const productId = "20000000-0000-4000-8000-000000000004";

function ratings(values: InspectionRating[]) {
  return Object.fromEntries(CRITERION_FIELDS.map((field, index) => [field, values[index]])) as Record<CriterionField, InspectionRating>;
}
function submission(values: InspectionRating[], authenticity: InspectionSubmission["authenticity"]): InspectionSubmission {
  return { rubric_version: RUBRIC_VERSION, ratings: ratings(values), authenticity, public_notes: null };
}

test("rubric V1.0 matches the agreed fields, weights, ratings and authenticity options", () => {
  assert.deepEqual(INSPECTION_CRITERIA.map((criterion) => criterion.field), [...CRITERION_FIELDS]);
  for (const criterion of INSPECTION_CRITERIA) {
    assert.equal(criterion.weight, AGREED_WEIGHTS[criterion.field], criterion.field);
    for (const rating of [0, 1, 2, 3, 4] as const) assert.ok(criterion.ratings[rating].length > 10, `${criterion.field} rating ${rating}`);
  }
  assert.equal(INSPECTION_CRITERIA.reduce((sum, criterion) => sum + criterion.weight, 0), 100);
  assert.deepEqual(INSPECTION_RATINGS.map((rating) => [rating.label, rating.value]), [["Excellent", 4], ["Good", 3], ["Fair", 2], ["Poor", 1], ["Unsatisfactory", 0]]);
  assert.deepEqual(AUTHENTICITY_OPTIONS.map((option) => option.label), ["Supported", "Inconclusive", "Contradicted"]);
  assert.deepEqual(INSPECTION_GROUPS.flatMap((group) => group.fields).sort(), [...CRITERION_FIELDS].sort());
  assert.equal(RUBRIC_VERSION, "1.0");
});

test("an empty draft has no preselected ratings and blocks review on every criterion and authenticity", () => {
  const draft = emptyDraft();
  assert.equal(assessedCount(draft), 0);
  const result = validateDraft(draft);
  assert.equal(result.ok, false);
  if (result.ok) return;
  assert.deepEqual(result.missing, [...CRITERION_FIELDS]);
  assert.deepEqual(result.issues.map((issue) => issue.path), [...CRITERION_FIELDS.map((field) => `ratings.${field}`), "authenticity"]);
});

test("draft validation rejects invalid ratings, missing authenticity and overlong notes", () => {
  const partial = { ...emptyDraft(), ratings: { ...ratings(CASE_A), electronics: 5 as unknown as InspectionRating, hardware: -1 as unknown as InspectionRating, finish_wear: "3" as unknown as InspectionRating } };
  const invalid = validateDraft(partial);
  assert.equal(invalid.ok, false);
  if (!invalid.ok) {
    assert.deepEqual(invalid.missing, ["electronics", "hardware", "finish_wear"]);
    assert.ok(invalid.issues.some((issue) => issue.path === "authenticity"));
  }
  const longNotes = validateDraft({ ratings: ratings(CASE_A), authenticity: "supported", public_notes: "x".repeat(601) });
  assert.equal(longNotes.ok, false);
  if (!longNotes.ok) assert.deepEqual(longNotes.issues.map((issue) => issue.path), ["public_notes"]);
});

test("a complete draft becomes a submission with the rubric version and trimmed notes", () => {
  const complete = validateDraft({ ratings: ratings(CASE_B), authenticity: "supported", public_notes: "  Light fret wear.  " });
  assert.deepEqual(complete, { ok: true, submission: { ...submission(CASE_B, "supported"), public_notes: "Light fret wear." } });
  const noNotes = validateDraft({ ratings: ratings(CASE_B), authenticity: "inconclusive", public_notes: "   " });
  assert.ok(noNotes.ok && noNotes.submission.public_notes === null);
});

test("defense cases: A = 93 supported, B = 45 supported, C = refused with no published score", () => {
  const a = calculateFixtureInspection(productId, "Remote Verified", submission(CASE_A, "supported"));
  assert.equal(a.condition_score, 93); // 92.5 rounds up
  assert.equal(a.published_score, 93);
  assert.equal(a.verification_status, "Fully Verified");
  const b = calculateFixtureInspection(productId, "Unverified", submission(CASE_B, "supported"));
  assert.equal(b.condition_score, 45);
  assert.equal(b.published_score, 45);
  const c = calculateFixtureInspection(productId, "Fully Verified", submission(CASE_A, "contradicted"));
  assert.equal(c.condition_score, 93);
  assert.equal(c.published_score, null);
  assert.equal(c.verification_status, "Unverified");
  const inconclusive = calculateFixtureInspection(productId, "Fully Verified", submission(CASE_A, "inconclusive"));
  assert.equal(inconclusive.published_score, 93, "Inconclusive publishes the condition score");
  assert.equal(inconclusive.verification_status, "Unverified", "Inconclusive is never verified");
  assert.equal(reportState({ tonevault_score: 93, verification_status: "Unverified", latest_inspection: inconclusive }).kind, "inspected");
  for (const result of [a, b, c, inconclusive]) assert.equal(result.sample, true);
  assert.equal(SAMPLE_INSPECTIONS.refused.condition_score, null, "public refused samples hide the condition score");
  assert.deepEqual(SAMPLE_INSPECTIONS.refused.criteria, [], "public refused samples hide the breakdown");
  assert.deepEqual(a.criteria.find((criterion) => criterion.field === "neck_condition"), { field: "neck_condition", rating: 3, weight: 10, points: 7.5 });
});

test("rounding is to the nearest integer with .5 upward, and the minimum published score is 1", () => {
  assert.equal(fixtureConditionScore(ratings([4, 4, 3, 3, 4, 4, 3, 3, 4, 3])), 91); // 91.25
  assert.equal(fixtureConditionScore(ratings([4, 4, 3, 3, 4, 4, 3, 3, 4, 4])), 93); // 92.5
  assert.equal(fixtureConditionScore(ratings([0, 0, 0, 0, 0, 0, 0, 0, 1, 1])), 3); // 2.5
  const zero = calculateFixtureInspection(productId, "Unverified", submission([0, 0, 0, 0, 0, 0, 0, 0, 0, 0], "supported"));
  assert.equal(zero.condition_score, 0);
  assert.equal(zero.published_score, 1);
  assert.equal(fixtureConditionScore(ratings([4, 4, 4, 4, 4, 4, 4, 4, 4, 4])), 100);
});

test("mode selection never falls back to fixtures outside local sample mode", () => {
  assert.equal(resolveInspectionMode({ preview: true }), "fixture");
  assert.equal(resolveInspectionMode({ preview: false }), "unavailable");
  assert.equal(resolveInspectionMode({ preview: false, inspectionApi: "true" }), "unavailable");
  assert.equal(resolveInspectionMode({ preview: false, inspectionApi: "enabled" }), "live");
});

const liveResult = {
  id: "inspection-1", product_id: productId, rubric_version: "1.0", condition_score: 93, published_score: 93,
  authenticity: "supported", verification_status: "Fully Verified",
  criteria: CRITERION_FIELDS.map((field, index) => ({ field, rating: CASE_A[index], weight: AGREED_WEIGHTS[field], points: CASE_A[index] * AGREED_WEIGHTS[field] / 4 })),
  public_notes: null, inspected_at: "2026-11-30T03:00:00.000Z",
};
const respond = (status: number, body: unknown) => async () => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const live = (fetcher: typeof fetch, accessToken: string | null = "token") =>
  submitInspection({ mode: "live", productId, currentStatus: "Unverified", submission: submission(CASE_A, "supported"), accessToken, fetcher });

test("live submission posts the draft with the bearer token and returns the server result", async () => {
  const result = await live(async (url, options) => {
    assert.equal(url, INSPECTION_ENDPOINT(productId));
    assert.equal(options?.method, "POST");
    assert.equal((options?.headers as Record<string, string>).Authorization, "Bearer token");
    assert.deepEqual(JSON.parse(String(options?.body)), submission(CASE_A, "supported"));
    return new Response(JSON.stringify({ ok: true, data: { inspection: liveResult } }), { status: 201 });
  });
  assert.equal(result.published_score, 93);
  assert.equal(result.sample, undefined);
});

test("live submission maps every failure without inventing a result", async () => {
  const cases: [typeof fetch, string, number][] = [
    [respond(400, { ok: false, code: "VALIDATION_ERROR", error: "Invalid input.", issues: [{ path: "ratings.electronics", message: "Required" }] }), "validation", 1],
    [respond(401, { ok: false, error: "Authentication required." }), "unauthenticated", 0],
    [respond(403, { ok: false, error: "Administrator access required." }), "forbidden", 0],
    [respond(404, { ok: false, error: "Instrument not found." }), "not_found", 0],
    [respond(409, { ok: false, error: "Changed." }), "conflict", 0],
    [respond(500, { ok: false, error: "relation inspections does not exist" }), "server", 0],
    [async () => { throw new TypeError("offline"); }, "network", 0],
    [async () => new Response("<html>", { status: 502 }), "server", 0],
    [respond(201, { ok: true, data: { inspection: { ...liveResult, criteria: [] } } }), "malformed", 0],
    [respond(201, { ok: true, data: { inspection: { ...liveResult, product_id: "20000000-0000-4000-8000-000000000001" } } }), "malformed", 0],
    [respond(201, { ok: true, data: { inspection: { ...liveResult, sample: true } } }), "malformed", 0],
    [respond(201, { ok: true, data: { inspection: { ...liveResult, authenticity: "contradicted" } } }), "malformed", 0],
  ];
  for (const [fetcher, kind, issueCount] of cases) {
    await assert.rejects(live(fetcher), (error) => error instanceof InspectionSubmitError && error.kind === kind && error.issues.length === issueCount, kind);
  }
  await assert.rejects(live(respond(500, {})), (error) => error instanceof InspectionSubmitError && !error.message.includes("relation"));
  await assert.rejects(live(respond(201, {}), null), (error) => error instanceof InspectionSubmitError && error.kind === "unauthenticated");
  await assert.rejects(submitInspection({ mode: "unavailable", productId, currentStatus: "Unverified", submission: submission(CASE_A, "supported") }), (error) => error instanceof InspectionSubmitError && error.kind === "unavailable");
});

test("scores are legacy unless an inspection produced them, and refused inspections publish nothing", () => {
  assert.equal(scoreSource({ tonevault_score: 94, verification_status: "Fully Verified" }), "legacy");
  assert.equal(scoreSource({ tonevault_score: null, verification_status: "Unverified" }), null);
  assert.equal(scoreSource({ tonevault_score: 93, verification_status: "Fully Verified", score_source: "inspection" }), "inspection");
  assert.deepEqual(reportState({ tonevault_score: 94, verification_status: "Fully Verified" }), { kind: "legacy", score: 94 });
  assert.deepEqual(reportState({ tonevault_score: null, verification_status: "Remote Verified" }), { kind: "pending" });
  assert.equal(reportState({ tonevault_score: 91, verification_status: "Fully Verified", latest_inspection: SAMPLE_INSPECTIONS.inspected }).kind, "inspected");
  assert.equal(reportState({ tonevault_score: null, verification_status: "Unverified", latest_inspection: SAMPLE_INSPECTIONS.refused }).kind, "refused");
  assert.equal(reportState({ tonevault_score: 93, verification_status: "Fully Verified", score_source: "inspection" }).kind, "pending");
});

test("catalog and detail clients accept the optional inspection fields and reject unsafe ones", () => {
  const list = parseProductsEnvelope({ ok: true, data: previewProducts.slice(0, 5), count: 5 });
  assert.deepEqual(list.products.map((product) => product.score_source), ["legacy", "legacy", null, "inspection", "inspection"]);
  assert.throws(() => parseProductsEnvelope({ ok: true, data: [{ ...previewProducts[0], score_source: "seeded" }], count: 1 }));
  const inspection = { verification_status: "Fully Verified", tonevault_score: 91, score_scale: 100, condition_notes: null, is_verified: true, inspection_level: "in_person" };
  const detail = parseProductDetail({ ok: true, data: { ...previewProducts[3], seller: previewSeller, inspection } });
  assert.equal(detail.latest_inspection?.published_score, 91);
  const forged = { ...SAMPLE_INSPECTIONS.refused, published_score: 93 };
  assert.throws(() => parseProductDetail({ ok: true, data: { ...previewProducts[4], seller: previewSeller, inspection, latest_inspection: forged } }), ProductLoadError);
});

test("sample-mode inspections are flagged as fictional and match their listings", () => {
  const es335 = previewProducts[3];
  const prs = previewProducts[4];
  assert.equal(es335.latest_inspection?.sample, true);
  assert.equal(es335.latest_inspection?.published_score, es335.tonevault_score);
  assert.equal(prs.latest_inspection?.published_score, null);
  assert.equal(prs.tonevault_score, null);
  assert.equal(prs.verification_status, "Unverified");
  assert.ok(previewProducts.filter((product) => product.latest_inspection).every((product) => product.latest_inspection?.sample === true));
});
