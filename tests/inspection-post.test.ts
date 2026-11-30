import assert from "node:assert/strict";
import test from "node:test";
import { handleInspectionPost } from "../src/lib/inspection/post";
import { criteriaFromRatings, type RecordedInspection } from "../src/lib/inspection/record";

const productId = "20000000-0000-4000-8000-000000000004";
const inspectorId = "10000000-0000-4000-8000-000000000001";
const inspectionId = "30000000-0000-4000-8000-000000000001";
const inspectedAt = "2026-11-30T12:00:00.000Z";
const authorize = async () => ({ ok: true, userId: inspectorId } as const);
const submission = {
  rubric_version: "1.0",
  ratings: {
    originality: 4, structural_integrity: 4, neck_condition: 3,
    fret_condition: 3, playability: 4, electronics: 4,
    hardware: 3, finish_wear: 3, dents_and_chips: 4, cleanliness: 4,
  },
  authenticity: "supported",
  public_notes: "  Original electronics.  ",
};

function savedInspection(overrides: Partial<RecordedInspection> = {}) {
  const data: RecordedInspection = {
    id: inspectionId,
    product_id: productId,
    inspector_id: inspectorId,
    rubric_version: "1.0",
    condition_score: 93,
    published_score: 93,
    authenticity: "supported",
    verification_status: "Fully Verified",
    criteria: criteriaFromRatings(submission.ratings),
    public_notes: "Original electronics.",
    inspected_at: inspectedAt,
    ...overrides,
  };
  return { ok: true as const, data };
}

function request(body: unknown) {
  return new Request(`http://localhost/api/products/${productId}/inspections`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

test("inspection POST refuses unauthenticated and non-admin callers before saving", async () => {
  for (const status of [401, 403] as const) {
    const response = await handleInspectionPost(request(submission), productId, {
      authorize: async () => ({ ok: false, status, error: "Access denied." }),
      save: async () => assert.fail("Unauthorized requests must not save"),
    });

    assert.equal(response.status, status);
    assert.equal((await response.json()).code, status === 401 ? "UNAUTHORIZED" : "FORBIDDEN");
  }
});

test("inspection POST returns a JSON 400 for an invalid request body", async () => {
  const invalid = new Request("http://localhost", { method: "POST", body: "{" });
  const response = await handleInspectionPost(invalid, productId, { authorize });

  assert.equal(response.status, 400);
  assert.equal((await response.json()).code, "VALIDATION_ERROR");
});

test("inspection POST reports the exact paths of invalid or missing fields", async () => {
  const ratings: Partial<typeof submission.ratings> = { ...submission.ratings };
  delete ratings.cleanliness;
  const response = await handleInspectionPost(request({
    rubric_version: "2.0",
    ratings: { ...ratings, neck_condition: "3", electronics: 4.5 },
    authenticity: "unknown",
    public_notes: "x".repeat(601),
  }), productId, {
    authorize,
    save: async () => assert.fail("Invalid requests must not save"),
  });

  assert.equal(response.status, 400);
  const body = await response.json();
  assert.equal(body.code, "VALIDATION_ERROR");
  assert.deepEqual(body.issues.map((issue: { path: string }) => issue.path).sort(), [
    "authenticity", "public_notes", "ratings.cleanliness", "ratings.electronics",
    "ratings.neck_condition", "rubric_version",
  ]);
});

test("inspection POST refuses an invalid product ID", async () => {
  const response = await handleInspectionPost(request(submission), "not-a-uuid", {
    authorize,
    save: async () => assert.fail("An invalid product ID must not save"),
  });

  assert.equal(response.status, 400);
  assert.equal((await response.json()).issues[0].path, "product_id");
});

test("inspection POST passes the authenticated inspector and server score to the save", async () => {
  const response = await handleInspectionPost(request({
    ...submission,
    product_id: "browser-product",
    inspector_id: "browser-inspector",
    condition_score: 1,
    published_score: 1,
    verification_status: "Unverified",
  }), productId, {
    authorize,
    save: async (admin, inspection) => {
      assert.equal(admin.userId, inspectorId);
      assert.equal(inspection.productId, productId);
      assert.equal(inspection.outcome.conditionScore, 93);
      assert.equal(inspection.outcome.publishedScore, 93);
      assert.equal(inspection.outcome.verificationStatus, "Fully Verified");
      assert.equal(inspection.submission.public_notes, "Original electronics.");
      assert.equal("published_score" in inspection.submission, false);
      return savedInspection({ public_notes: "Saved by the database." });
    },
  });

  assert.equal(response.status, 201);
  assert.equal(response.headers.get("Cache-Control"), "private, no-store");
  const { data: { inspection } } = await response.json();
  assert.equal(inspection.id, inspectionId);
  assert.equal(inspection.product_id, productId);
  assert.equal(inspection.inspected_at, inspectedAt);
  assert.equal(inspection.published_score, 93);
  assert.equal(inspection.public_notes, "Saved by the database.");
  assert.equal(inspection.criteria.length, 10);
  assert.equal("inspector_id" in inspection, false);
});

test("inspection POST returns unavailable until a real save is configured", async () => {
  const response = await handleInspectionPost(request(submission), productId, { authorize });

  assert.equal(response.status, 503);
  assert.equal((await response.json()).ok, false);
});

test("inspection POST refreshes catalog and product data only after the save", async () => {
  const events: string[] = [];
  const response = await handleInspectionPost(request(submission), productId, {
    authorize,
    save: async () => {
      events.push("saved");
      return savedInspection();
    },
    revalidateTag: (tag, profile) => { events.push(`${tag}:${profile}`); },
  });

  assert.equal(response.status, 201);
  assert.deepEqual(events, ["saved", "products:max", `product-${productId}:max`]);
});

test("inspection POST maps a missing product or concurrent change without claiming a save", async () => {
  const refreshed: string[] = [];
  for (const [status, code] of [[404, "NOT_FOUND"], [409, "CONFLICT"]] as const) {
    const response = await handleInspectionPost(request(submission), productId, {
      authorize,
      save: async () => ({ ok: false, code, error: "Could not save this listing." }),
      revalidateTag: (tag) => { refreshed.push(tag); },
    });

    assert.equal(response.status, status);
    assert.equal((await response.json()).code, code);
  }
  assert.deepEqual(refreshed, []);
});

test("inspection POST refuses to show an inconsistent saved score", async () => {
  const response = await handleInspectionPost(request(submission), productId, {
    authorize,
    save: async () => savedInspection({ published_score: 1 }),
  });

  assert.equal(response.status, 500);
  assert.match((await response.json()).error, /saved.*could not be confirmed/);
});

test("inspection POST still reports the confirmed save if a cache refresh fails", async (t) => {
  t.mock.method(console, "error", () => {});
  const attempted: string[] = [];
  const response = await handleInspectionPost(request(submission), productId, {
    authorize,
    save: async () => savedInspection(),
    revalidateTag: (tag) => {
      attempted.push(tag);
      if (tag === "products") throw new Error("Cache temporarily unavailable");
    },
  });

  assert.equal(response.status, 201);
  assert.deepEqual(attempted, ["products", `product-${productId}`]);
});

test("inspection POST responds safely if the save throws", async () => {
  const response = await handleInspectionPost(request(submission), productId, {
    authorize,
    save: async () => { throw new Error("Internal database details"); },
  });

  assert.equal(response.status, 500);
  assert.deepEqual(await response.json(), {
    ok: false, code: "INTERNAL_ERROR", error: "Unable to save the inspection.",
  });
});
