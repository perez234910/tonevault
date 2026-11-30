
import assert from "node:assert/strict";
import test from "node:test";

import { GET as getPublicOwnerMetrics } from "../app/api/public/metrics/route";

test("public owner metrics use demo data without querying private records", async () => {
  const originalFetch = globalThis.fetch;
  let fetchCalled = false;

  globalThis.fetch = (async () => {
    fetchCalled = true;
    throw new Error("Public metrics must not query Supabase.");
  }) as typeof fetch;

  try {
    // No Authorization header is supplied.
    const response = await getPublicOwnerMetrics();

    assert.equal(response.status, 200);
    assert.equal(response.headers.get("Cache-Control"), "no-store");

    const body = await response.json();

    assert.equal(body.ok, true);
    assert.equal(body.dataMode, "demo");
    assert.equal(body.metrics.totalOrders, 12);
    assert.equal(body.metrics.totalOrderValue, 450_000);
    assert.equal(body.metrics.platformRevenue, 36_000);
    assert.equal(body.metrics.averageOrderValue, 37_500);

    assert.deepEqual(body.metrics.topSellingItems, [
      {
        name: "Demo Electric Guitar",
        quantitySold: 5,
      },
    ]);

    assert.equal(body.metrics.lowStockCount, 2);
    assert.equal(body.metrics.lowStockThreshold, 2);
    assert.equal("lowStockItems" in body.metrics, false);
    assert.equal(fetchCalled, false);

    const responseText = JSON.stringify(body);
    assert.doesNotMatch(responseText, /buyer_id|seller_id|private-buyer-id/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
