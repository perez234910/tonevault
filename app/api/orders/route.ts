
import { NextResponse } from "next/server";

import { isCatalogPreview } from "@/src/lib/catalog/preview-mode";
import { createOrderAccess, GUEST_ORDER_ACCESS_SECONDS } from "@/src/lib/catalog/order-access";
import { placeCatalogOrder } from "@/src/lib/catalog/queries";
import { placeCheckoutOrder } from "@/src/lib/catalog/checkout-orders";
import { createAdminClient } from "@/src/lib/supabase/admin";
import { actionResultToResponse, buyerOrderResponse } from "@/src/lib/catalog/http";
import { revalidateTag } from "next/cache";

export async function GET(request: Request) {
  const { requireAdmin } = await import("@/src/lib/owner/auth");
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

  // Retrieve only the fields displayed in the owner orders table.
  // Buyer names, buyer IDs, and checkout details are not needed.
  const { data, error } = await access.client
    .from("orders")
    .select(
      "id, quantity, total_amount, escrow_status, product:products!orders_product_id_fkey(brand, model)",
    )
    .order("created_at", { ascending: false });

  if (error) {
    console.error("Owner orders query failed:", error);

    return Response.json(
      { ok: false, error: "Unable to retrieve orders." },
      {
        status: 500,
        headers: { "Cache-Control": "private, no-store" },
      },
    );
  }

  return Response.json(
    {
      ok: true,
      orders: (data ?? []).map((order) => ({
        ...order,
        quantity: Number(order.quantity),
        total_amount: Number(order.total_amount),
      })),
    },
    {
      headers: { "Cache-Control": "private, no-store" },
    },
  );
}

export async function POST(request: Request) {
  if (isCatalogPreview()) {
    return Response.json(
      { ok: false, code: "FORBIDDEN", error: "Sample preview is read-only. Orders are not saved and no payment is taken." },
      { status: 403 },
    );
  }

  let payload: unknown;

  try {
    payload = await request.json();
  } catch {
    return Response.json({ ok: false, code: "VALIDATION_ERROR", error: "Request body must be valid JSON." }, { status: 400 });
  }

  const token = request.headers.get("authorization")?.match(/^Bearer (\S+)$/i)?.[1];
  const checkout = typeof payload === "object" && payload !== null && "customer" in payload;

  if ((!token && !checkout) || (request.headers.has("authorization") && !token)) {
    return Response.json({ ok: false, error: "Use checkout with customer details or sign in." }, { status: 401 });
  }

  try {
    let buyerId: string | null = null;

    if (token) {
      const { data: { user }, error } = await createAdminClient().auth.getUser(token);

      if (error || !user) {
        return Response.json({ ok: false, error: "Invalid login. Please sign in again." }, { status: 401 });
      }

      buyerId = user.id;
    }

    const access = buyerId === null ? createOrderAccess() : null;

    // Account identity comes from Auth; guest identity never comes from browser buyer_id.
    const input = typeof payload === "object" && payload !== null && !Array.isArray(payload)
      ? { ...payload, buyer_id: buyerId } : payload;

    const result = checkout
      ? await placeCheckoutOrder(input, buyerId, access?.hash ?? null)
      : await placeCatalogOrder(input);

    if (result.ok) {
      revalidateTag("products", "max");
      revalidateTag(`product-${result.data.order.product_id}`, "max");
    }

    const buyerResult = result.ok ? {
      ...result,
      data: { ...result.data, order: buyerOrderResponse(result.data.order) },
    } : result;

    if (result.ok && access) {
      const response = NextResponse.json(buyerResult, { status: 201 });

      response.cookies.set(`order_access_${result.data.order.id}`, access.token, {
        httpOnly: true,
        sameSite: "strict",
        secure: new URL(request.url).protocol === "https:",
        path: `/api/orders/${result.data.order.id}`,
        maxAge: GUEST_ORDER_ACCESS_SECONDS,
      });

      response.headers.set("Cache-Control", "private, no-store");
      return response;
    }

    const response = actionResultToResponse(buyerResult, 201);
    response.headers.set("Cache-Control", "private, no-store");
    return response;
  } catch {
    return Response.json({ ok: false, error: "Unable to save your order." }, { status: 500 });
  }
}
