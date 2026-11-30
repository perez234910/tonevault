import { createAdminClient } from "@/src/lib/supabase/admin";
import { calculateOwnerMetrics } from "@/src/lib/owner/metrics";


export async function GET() {
  try {
    // The service-role client is used only on the server.
    // Select only the fields needed to calculate aggregate metrics.
    const client = createAdminClient();

    const [ordersResult, productsResult] = await Promise.all([
      client
        .from("orders")
        .select("product_id, quantity, total_amount, platform_revenue_amount"),
      client
        .from("products")
        .select("id, brand, model, stock, status"),
    ]);

    if (ordersResult.error || productsResult.error) {
      console.error(
        "Public owner metrics query failed:",
        ordersResult.error ?? productsResult.error,
      );

      return Response.json(
        { ok: false, error: "Unable to load business overview." },
        {
          status: 500,
          headers: { "Cache-Control": "no-store" },
        },
      );
    }

    const metrics = calculateOwnerMetrics(
      ordersResult.data ?? [],
      productsResult.data ?? [],
    );

    // Explicit allowlist: never return raw orders, buyer information,
    // product IDs, or individual low-stock product details.
    return Response.json(
      {
        ok: true,
        metrics: {
          totalOrders: metrics.totalOrders,
          totalOrderValue: metrics.totalOrderValue,
          platformRevenue: metrics.platformRevenue,
          averageOrderValue: metrics.averageOrderValue,
          topSellingItems: metrics.topSellingItems.map((item) => ({
            name: item.name,
            quantitySold: item.quantitySold,
          })),
          lowStockCount: metrics.lowStockItems.length,
          lowStockThreshold: metrics.lowStockThreshold,
        },
      },
      {
        headers: { "Cache-Control": "no-store" },
      },
    );
  } catch (error) {
    console.error("Public owner metrics unavailable:", error);

    return Response.json(
      { ok: false, error: "Business overview is temporarily unavailable." },
      {
        status: 500,
        headers: { "Cache-Control": "no-store" },
      },
    );
  }
}
