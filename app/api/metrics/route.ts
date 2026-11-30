
import { requireAdmin } from "@/src/lib/owner/auth";
import { calculateOwnerMetrics } from "@/src/lib/owner/metrics";

export async function GET(request: Request) {
  const access = await requireAdmin(request);

  if (!access.ok) {
    return Response.json(
      { ok: false, error: access.error },
      {
        status: access.status,
        headers: { "Cache-Control": "private, no-store" },
      },
    );
  }

  // Only retrieve fields required for the five owner metrics.
  const [ordersResult, productsResult] = await Promise.all([
    access.client
      .from("orders")
      .select("product_id, quantity, total_amount, platform_revenue_amount"),
    access.client
      .from("products")
      .select("id, brand, model, stock, status"),
  ]);

  if (ordersResult.error || productsResult.error) {
    console.error(
      "Owner metrics query failed:",
      ordersResult.error ?? productsResult.error,
    );

    return Response.json(
      {
        ok: false,
        error: "Unable to calculate owner metrics.",
      },
      {
        status: 500,
        headers: { "Cache-Control": "private, no-store" },
      },
    );
  }

  const metrics = calculateOwnerMetrics(
    ordersResult.data ?? [],
    productsResult.data ?? [],
  );

  return Response.json(
    {
      ok: true,
      metrics,
    },
    {
      headers: { "Cache-Control": "private, no-store" },
    },
  );
}
