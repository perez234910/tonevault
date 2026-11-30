
const demoMetrics = {
  totalOrders: 12,
  totalOrderValue: 450_000,
  platformRevenue: 36_000,
  averageOrderValue: 37_500,
  topSellingItems: [
    {
      name: "Demo Electric Guitar",
      quantitySold: 5,
    },
  ],
  lowStockCount: 2,
  lowStockThreshold: 2,
};

export async function GET() {
  return Response.json(
    {
      ok: true,
      dataMode: "demo",
      metrics: demoMetrics,
    },
    {
      headers: {
        "Cache-Control": "no-store",
      },
    },
  );
}
