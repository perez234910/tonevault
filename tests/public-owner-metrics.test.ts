import assert from "node:assert/strict";
import test from "node:test";

import { GET as getPublicOwnerMetrics } from "../app/api/public/metrics/route";

test("public owner metrics require no login and expose aggregates only", async () => {
  const originalFetch = globalThis.fetch;
  const originalUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const originalServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  const requestedUrls: string[] = [];

  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "test-service-role-key";

  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = String(input);
    requestedUrls.push(url);

    if (url.includes("/rest/v1/orders")) {
      return Response.json([
        {
          product_id: "guitar-1",
          quantity: 2,
          total_amount: 100000,
          platform_revenue_amount: 8000,
          // These extra fields simulate sensitive database fields.
          buyer_id: "private-buyer-id",
          buyer_email: "private@example.com",
        },
      ]);
    }

    if (url.includes("/rest/v1/products")) {
      return Response.json([
        {
          id: "guitar-1",
          brand: "Fender",
          model: "Stratocaster",
          stock: 2,
          status: "available",
          seller_id: "private-seller-id",
        },
      ]);
    }

    throw new Error(`Unexpected Supabase request: ${url}`);
  }) as typeof fetch;

  try {
    // No Authorization header is supplied.
    const response = await getPublicOwnerMetrics();

    assert.equal(response.status, 200);
    assert.equal(response.headers.get("Cache-Control"), "no-store");

    const body = await response.json();

    assert.equal(body.ok, true);
    assert.equal(body.metrics.totalOrders, 1);
    assert.equal(body.metrics.totalOrderValue, 100000);
    assert.equal(body.metrics.platformRevenue, 8000);
    assert.equal(body.metrics.averageOrderValue, 100000);
    assert.deepEqual(body.metrics.topSellingItems, [
      {
        name: "Fender Stratocaster",
        quantitySold: 2,
      },
    ]);
    assert.equal(body.metrics.lowStockCount, 1);
    assert.equal(body.metrics.lowStockThreshold, 2);

    // The public response must not include private records or identifiers.
    const responseText = JSON.stringify(body);

    assert.doesNotMatch(responseText, /private-buyer-id/);
    assert.doesNotMatch(responseText, /private@example\.com/);
    assert.doesNotMatch(responseText, /private-seller-id/);
    assert.doesNotMatch(responseText, /guitar-1/);
    assert.doesNotMatch(responseText, /lowStockItems/);
    assert.doesNotMatch(responseText, /buyer_id/);
    assert.doesNotMatch(responseText, /orders/);

    const ordersQuery = requestedUrls.find((url) =>
      url.includes("/rest/v1/orders"),
    );
    const productsQuery = requestedUrls.find((url) =>
      url.includes("/rest/v1/products"),
    );

    assert.ok(ordersQuery, "Expected an orders query");
    assert.ok(productsQuery, "Expected a products query");

    const orderFields = new URL(ordersQuery).searchParams.get("select") ?? "";
    const productFields = new URL(productsQuery).searchParams.get("select") ?? "";

    assert.equal(
      orderFields,
      "product_id,quantity,total_amount,platform_revenue_amount",
    );
    assert.equal(
      productFields,
      "id,brand,model,stock,status",
    );

    assert.doesNotMatch(orderFields, /buyer|email|phone|address|checkout/);
    assert.doesNotMatch(productFields, /seller_id|email|phone|address/);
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
