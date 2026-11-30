import assert from "node:assert/strict";
import test from "node:test";

import { GET as getOwnerOrders } from "../app/api/orders/route";
import { GET as getOwnerMetrics } from "../app/api/metrics/route";

test("owner orders API rejects requests without authentication", async () => {
  const response = await getOwnerOrders(
    new Request("http://localhost/api/orders"),
  );

  assert.equal(response.status, 401);

  const body = await response.json();

  assert.equal(body.ok, false);
  assert.equal(body.error, "Authentication required.");
});

test("owner metrics API rejects requests without authentication", async () => {
  const response = await getOwnerMetrics(
    new Request("http://localhost/api/metrics"),
  );

  assert.equal(response.status, 401);

  const body = await response.json();

  assert.equal(body.ok, false);
  assert.equal(body.error, "Authentication required.");
});

test("both owner APIs reject authenticated non-admin users", async () => {
  const originalFetch = globalThis.fetch;
  const originalUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const originalKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "test-anon-key";

  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = String(input);

    if (url.includes("/auth/v1/user")) {
      return Response.json({
        id: "customer-1",
        aud: "authenticated",
        role: "authenticated",
        email: "customer@example.com",
      });
    }

    if (url.includes("/rest/v1/rpc/is_admin")) {
      return Response.json(false);
    }

    throw new Error(`Unexpected Supabase request: ${url}`);
  }) as typeof fetch;

  try {
    const request = () =>
      new Request("http://localhost", {
        headers: { authorization: "Bearer valid-customer-token" },
      });

    const ordersResponse = await getOwnerOrders(request());
    const metricsResponse = await getOwnerMetrics(request());

    assert.equal(ordersResponse.status, 403);
    assert.equal(metricsResponse.status, 403);

    const ordersBody = await ordersResponse.json();
    const metricsBody = await metricsResponse.json();

    assert.equal(ordersBody.ok, false);
    assert.equal(metricsBody.ok, false);

    assert.equal(ordersBody.error, "Administrator access required.");
    assert.equal(metricsBody.error, "Administrator access required.");
  } finally {
    globalThis.fetch = originalFetch;

    if (originalUrl === undefined) {
      delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    } else {
      process.env.NEXT_PUBLIC_SUPABASE_URL = originalUrl;
    }

    if (originalKey === undefined) {
      delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    } else {
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = originalKey;
    }
  }
});

test("verified administrators receive owner data without buyer information", async () => {
  const originalFetch = globalThis.fetch;
  const originalUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const originalKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  const requestedUrls: string[] = [];

  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "test-anon-key";

  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = String(input);
    requestedUrls.push(url);

    if (url.includes("/auth/v1/user")) {
      return Response.json({
        id: "admin-1",
        aud: "authenticated",
        role: "authenticated",
        email: "admin@example.com",
      });
    }

    if (url.includes("/rest/v1/rpc/is_admin")) {
      return Response.json(true);
    }

    if (url.includes("/rest/v1/orders")) {
      return Response.json([
        {
          id: "order-1",
          quantity: 2,
          total_amount: 100000,
          platform_revenue_amount: 8000,
          escrow_status: "pending",
          product: {
            brand: "Fender",
            model: "Stratocaster",
          },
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
        },
      ]);
    }

    throw new Error(`Unexpected Supabase request: ${url}`);
  }) as typeof fetch;

  try {
    const request = (path: string) =>
      new Request(`http://localhost${path}`, {
        headers: { authorization: "Bearer valid-admin-token" },
      });

    const ordersResponse = await getOwnerOrders(request("/api/orders"));
    const metricsResponse = await getOwnerMetrics(request("/api/metrics"));

    assert.equal(ordersResponse.status, 200);
    assert.equal(metricsResponse.status, 200);

    const ordersBody = await ordersResponse.json();
    const metricsBody = await metricsResponse.json();

    assert.equal(ordersBody.ok, true);
    assert.equal(ordersBody.orders.length, 1);
    assert.equal(ordersBody.orders[0].id, "order-1");
    assert.equal(ordersBody.orders[0].quantity, 2);
    assert.equal(ordersBody.orders[0].total_amount, 100000);
    assert.equal(ordersBody.orders[0].product.brand, "Fender");

    assert.equal("buyer_id" in ordersBody.orders[0], false);
    assert.equal("buyer" in ordersBody.orders[0], false);
    assert.equal("checkout_details" in ordersBody.orders[0], false);

    assert.equal(metricsBody.ok, true);
    assert.equal(metricsBody.metrics.totalOrders, 1);
    assert.equal(metricsBody.metrics.totalOrderValue, 100000);
    assert.equal(metricsBody.metrics.averageOrderValue, 100000);
    assert.equal(metricsBody.metrics.platformRevenue, 8000);

    const ordersQuery = requestedUrls.find((url) =>
      url.includes("/rest/v1/orders"),
    );

    assert.ok(ordersQuery, "Expected an orders database query");

    const selectedFields = new URL(ordersQuery!).searchParams.get("select") ?? "";

    assert.match(selectedFields, /id/);
    assert.match(selectedFields, /quantity/);
    assert.match(selectedFields, /total_amount/);
    assert.match(selectedFields, /escrow_status/);
    assert.doesNotMatch(selectedFields, /buyer_id|buyer:|full_name|email|phone|address/);
  } finally {
    globalThis.fetch = originalFetch;

    if (originalUrl === undefined) {
      delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    } else {
      process.env.NEXT_PUBLIC_SUPABASE_URL = originalUrl;
    }

    if (originalKey === undefined) {
      delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    } else {
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = originalKey;
    }
  }
});
