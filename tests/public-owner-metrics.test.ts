import assert from "node:assert/strict";
import test from "node:test";

import { GET as getPublicOwnerMetrics } from "../app/api/public/metrics/route";

test("public owner metrics return live aggregates without exposing private records", async () => {
  const originalFetch = globalThis.fetch;
  const originalUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const originalServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "test-service-role-key";

  let shouldFail = false;
  const requestedTables: string[] = [];
  const requestedSelects: string[] = [];

  globalThis.fetch = (async (input) => {
    const requestUrl = new URL(
      input instanceof Request ? input.url : input.toString(),
    );

    const table = requestUrl.pathname.split("/").pop() ?? "";
    requestedTables.push(table);
    requestedSelects.push(requestUrl.searchParams.get("select") ?? "");

    if (shouldFail) {
      return new Response(
        JSON.stringify({
          code: "TEST_DATABASE_ERROR",
          message: "Private database error detail",
        }),
        {
          status: 500,
          headers: { "Content-Type": "application/json" },
        },
      );
    }

    if (table === "orders") {
      return new Response(
        JSON.stringify([
          {
            id: "private-order-id",
            product_id: "private-product-id",
            quantity: 2,
            total_amount: 100_000,
            platform_revenue_amount: 8_000,
          },
        ]),
        {
          status: 200,
          headers: {
            "Content-Type": "application/json",
            "Content-Range": "0-0/1",
          },
        },
      );
    }

    if (table === "products") {
      return new Response(
        JSON.stringify([
          {
            id: "private-product-id",
            brand: "Fender",
            model: "Stratocaster",
            stock: 2,
            status: "available",
          },
        ]),
        {
          status: 200,
          headers: {
            "Content-Type": "application/json",
            "Content-Range": "0-0/1",
          },
        },
      );
    }

    throw new Error(`Unexpected Supabase table: ${table}`);
  }) as typeof fetch;

  try {
    // No user Authorization header is supplied to this public endpoint.
    const response = await getPublicOwnerMetrics();

    assert.equal(response.status, 200);
    assert.equal(response.headers.get("Cache-Control"), "no-store");

    const body = await response.json();

    assert.equal(body.ok, true);
    assert.equal(body.dataMode, "live");
    assert.equal(body.metrics.totalOrders, 1);
    assert.equal(body.metrics.totalOrderValue, 100_000);
    assert.equal(body.metrics.platformRevenue, 8_000);
    assert.equal(body.metrics.averageOrderValue, 100_000);

    assert.deepEqual(body.metrics.topSellingItems, [
      {
        name: "Fender Stratocaster",
        quantitySold: 2,
      },
    ]);

    assert.equal(body.metrics.lowStockCount, 1);
    assert.equal(body.metrics.lowStockThreshold, 2);

    assert.deepEqual(body.metrics.lowStockItems, [
      {
        name: "Fender Stratocaster",
        stock: 2,
      },
    ]);

    assert.deepEqual(requestedTables, ["orders", "products"]);
    assert.equal(
      requestedSelects[0],
      "id,product_id,quantity,total_amount,platform_revenue_amount",
    );
    assert.equal(
      requestedSelects[1],
      "id,brand,model,stock,status",
    );

    const responseText = JSON.stringify(body);

    assert.doesNotMatch(
      responseText,
      /buyer_id|seller_id|checkout_details|private-order-id|private-product-id|Private database error detail/,
    );

    // A database failure must not expose its internal error details.
    shouldFail = true;

    const failedResponse = await getPublicOwnerMetrics();
    assert.equal(failedResponse.status, 500);
    assert.equal(failedResponse.headers.get("Cache-Control"), "no-store");

    const failedBody = await failedResponse.json();

    assert.equal(failedBody.ok, false);
    assert.equal(
      failedBody.error,
      "Unable to load live owner metrics.",
    );
    assert.doesNotMatch(
      JSON.stringify(failedBody),
      /TEST_DATABASE_ERROR|Private database error detail/,
    );
  } finally {
    globalThis.fetch = originalFetch;

    if (originalUrl === undefined) {
      delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    } else {
      process.env.NEXT_PUBLIC_SUPABASE_URL = originalUrl;
    }

    if (originalServiceKey === undefined) {
      delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    } else {
      process.env.SUPABASE_SERVICE_ROLE_KEY = originalServiceKey;
    }
  }
});
