import { createAdminClient } from "@/src/lib/supabase/admin";
import { calculateOwnerMetrics } from "@/src/lib/owner/metrics";

const PAGE_SIZE = 1000;

export async function GET() {
  try {
    const client = createAdminClient();

    const orders: {
      id: string;
      product_id: string;
      quantity: number;
      total_amount: number;
      platform_revenue_amount: number;
    }[] = [];

    const products: {
      id: string;
      brand: string;
      model: string;
      stock: number;
      status: "available" | "sold";
    }[] = [];

    for (let offset = 0; ; offset += PAGE_SIZE) {
      const { data, error } = await client
        .from("orders")
        .select("id, product_id, quantity, total_amount, platform_revenue_amount")
        .order("id", { ascending: true })
        .range(offset, offset + PAGE_SIZE - 1);

      if (error) throw error;
      orders.push(...(data ?? []));
      if (!data || data.length < PAGE_SIZE) break;
    }

    for (let offset = 0; ; offset += PAGE_SIZE) {
      const { data, error } = await client
        .from("products")
        .select("id, brand, model, stock, status")
        .order("id", { ascending: true })
        .range(offset, offset + PAGE_SIZE - 1);

      if (error) throw error;
      products.push(...(data ?? []));
      if (!data || data.length < PAGE_SIZE) break;
    }

    const calculated = calculateOwnerMetrics(orders, products);

    const metrics = {
      totalOrders: calculated.totalOrders,
      totalOrderValue: calculated.totalOrderValue,
      platformRevenue: calculated.platformRevenue,
      averageOrderValue: calculated.averageOrderValue,
      topSellingItems: calculated.topSellingItems.map(
        ({ name, quantitySold }) => ({ name, quantitySold }),
      ),
      lowStockCount: calculated.lowStockItems.length,
      lowStockThreshold: calculated.lowStockThreshold,
      lowStockItems: calculated.lowStockItems.map(
        ({ name, stock }) => ({ name, stock }),
      ),
    };

    return Response.json(
      { ok: true, dataMode: "live", metrics },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    console.error("Public owner metrics query failed:", error);
    return Response.json(
      { ok: false, error: "Unable to load live owner metrics." },
      { status: 500, headers: { "Cache-Control": "no-store" } },
    );
  }
}
