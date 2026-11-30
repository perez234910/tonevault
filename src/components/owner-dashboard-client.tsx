"use client";

import { useCallback, useEffect, useState } from "react";
import type { FormEvent } from "react";
import type { Session } from "@supabase/supabase-js";

import { OwnerOrders, type OwnerOrderRow, type OwnerOrdersState } from "@/src/components/owner-orders";
import { formatPrice } from "@/src/lib/format";
import { getBrowserSupabase } from "@/src/lib/supabase-browser";
import type { EscrowStatus } from "@/src/types";

type ApiOrder = {
  id: string;
  quantity: number;
  total_amount: number;
  escrow_status: EscrowStatus;
  product: {
    brand: string;
    model: string;
  } | null;
};

type OrdersResponse = {
  ok: boolean;
  error?: string;
  orders?: ApiOrder[];
};

type PublicOwnerMetrics = {
  totalOrders: number;
  totalOrderValue: number;
  platformRevenue: number;
  averageOrderValue: number;
  topSellingItems: {
    name: string;
    quantitySold: number;
  }[];
  lowStockCount: number;
  lowStockThreshold: number;
};

type MetricsResponse = {
  ok: boolean;
  error?: string;
  metrics?: PublicOwnerMetrics;
};

export function OwnerDashboardClient() {
  const [session, setSession] = useState<Session | null>(null);
  const [initializing, setInitializing] = useState(true);
  const [metricsLoading, setMetricsLoading] = useState(true);
  const [ordersLoading, setOrdersLoading] = useState(false);
  const [signingIn, setSigningIn] = useState(false);

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  const [metrics, setMetrics] = useState<PublicOwnerMetrics | null>(null);
  const [orders, setOrders] = useState<OwnerOrderRow[]>([]);

  const [metricsError, setMetricsError] = useState("");
  const [ordersError, setOrdersError] = useState("");
  const [loginError, setLoginError] = useState("");

  const browserClient = getBrowserSupabase();

  const loadPublicMetrics = useCallback(async () => {
    setMetricsLoading(true);
    setMetricsError("");

    try {
      const response = await fetch("/api/public/metrics", {
        cache: "no-store",
      });

      const data = (await response.json()) as MetricsResponse;

      if (!response.ok || !data.ok || !data.metrics) {
        throw new Error(data.error ?? "Unable to load business overview.");
      }

      setMetrics(data.metrics);
    } catch (error) {
      setMetrics(null);
      setMetricsError(
        error instanceof Error
          ? error.message
          : "Unable to load business overview.",
      );
    } finally {
      setMetricsLoading(false);
    }
  }, []);

  const loadOrders = useCallback(async (token: string) => {
    setOrdersLoading(true);
    setOrdersError("");

    try {
      const response = await fetch("/api/orders", {
        headers: {
          Authorization: `Bearer ${token}`,
        },
        cache: "no-store",
      });

      const data = (await response.json()) as OrdersResponse;

      if (!response.ok || !data.ok) {
        throw new Error(data.error ?? "Unable to retrieve recent orders.");
      }

      const mappedOrders: OwnerOrderRow[] = (data.orders ?? []).map(
        (order) => ({
          id: order.id,
          quantity: order.quantity,
          total_amount: order.total_amount,
          escrow_status: order.escrow_status,
          instrument: order.product
            ? `${order.product.brand} ${order.product.model}`
            : "Unavailable",
        }),
      );

      setOrders(mappedOrders);
    } catch (error) {
      setOrders([]);
      setOrdersError(
        error instanceof Error
          ? error.message
          : "Unable to retrieve recent orders.",
      );
    } finally {
      setOrdersLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;

    // Public aggregate metrics load whether or not an administrator is signed in.
    void Promise.resolve().then(() => loadPublicMetrics());

    if (!browserClient) {
      void Promise.resolve().then(() => {
        if (active) setInitializing(false);
      });
      return () => {
        active = false;
      };
    }

    const authenticatedClient = browserClient;

    const {
      data: { subscription },
    } = authenticatedClient.auth.onAuthStateChange((event, nextSession) => {
      if (!active) return;

      setSession(nextSession);

      if (
        nextSession &&
        (event === "SIGNED_IN" || event === "TOKEN_REFRESHED")
      ) {
        void loadOrders(nextSession.access_token);
      }

      if (event === "SIGNED_OUT") {
        setOrders([]);
        setOrdersError("");
      }
    });

    async function initializeSession() {
      try {
        const { data, error } = await authenticatedClient.auth.getSession();

        if (!active) return;

        if (error) {
          setLoginError(error.message);
        }

        if (data.session) {
          setSession(data.session);
          void loadOrders(data.session.access_token);
        }
      } catch (error) {
        if (active) {
          setLoginError(
            error instanceof Error
              ? error.message
              : "Unable to check administrator session.",
          );
        }
      } finally {
        if (active) {
          setInitializing(false);
        }
      }
    }

    void initializeSession();

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [browserClient, loadOrders, loadPublicMetrics]);

  async function handleLogin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSigningIn(true);
    setLoginError("");

    try {
      const client = getBrowserSupabase();

      if (!client) {
        throw new Error("Administrator login is not configured.");
      }

      const { error } = await client.auth.signInWithPassword({
        email,
        password,
      });

      if (error) {
        throw error;
      }

      setPassword("");
    } catch (error) {
      setLoginError(
        error instanceof Error ? error.message : "Unable to sign in.",
      );
    } finally {
      setSigningIn(false);
    }
  }

  async function handleLogout() {
    const client = getBrowserSupabase();

    if (!client) {
      setLoginError("Administrator login is not configured.");
      return;
    }

    const { error } = await client.auth.signOut();

    if (error) {
      setLoginError(error.message);
    }
  }

  async function handleRefresh() {
    await loadPublicMetrics();

    if (session) {
      await loadOrders(session.access_token);
    }
  }

  const topSellingItems = metrics?.topSellingItems ?? [];

  const cards = [
    {
      label: "Total orders",
      value: metrics ? String(metrics.totalOrders) : "—",
      description: "Saved marketplace transactions",
    },
    {
      label: "Total order value",
      value: metrics ? formatPrice(metrics.totalOrderValue) : "—",
      description: "Gross value of saved buyer orders",
    },
    {
      label: "Platform revenue",
      value: metrics ? formatPrice(metrics.platformRevenue) : "—",
      description: "Platform revenue recorded with saved orders",
    },
    {
      label: "Average order value",
      value: metrics ? formatPrice(metrics.averageOrderValue) : "—",
      description: "Average saved buyer order total",
    },
    {
      label: "Top-selling guitars",
      value: topSellingItems.length
        ? topSellingItems.map((item) => item.name).join(", ")
        : "No sales yet",
      description: topSellingItems.length
        ? `${topSellingItems[0].quantitySold} units sold each`
        : "No recorded product sales",
    },
    {
      label: "Low-stock listings",
      value: metrics ? String(metrics.lowStockCount) : "—",
      description: `Stock threshold: ${metrics?.lowStockThreshold ?? "—"}`,
    },
  ];

  const orderState: OwnerOrdersState = ordersError
    ? { status: "error" }
    : ordersLoading && orders.length === 0
      ? { status: "loading" }
      : { status: "ready", orders };

  return (
    <div className="min-w-0">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <p className="text-sm text-muted">
          {session ? "Administrator dashboard" : "Public business overview"}
        </p>

        <div className="flex gap-3">
          <button
            type="button"
            onClick={() => void handleRefresh()}
            disabled={metricsLoading || ordersLoading}
            className="ui-link disabled:opacity-50"
          >
            {metricsLoading || ordersLoading ? "Refreshing..." : "Refresh"}
          </button>

          {session && (
            <button
              type="button"
              onClick={() => void handleLogout()}
              className="ui-link"
            >
              Sign out
            </button>
          )}
        </div>
      </div>

      <section className="mt-8" aria-labelledby="owner-metrics-heading">
        <h2 id="owner-metrics-heading" className="mb-6 text-xl">
          Business overview
        </h2>

        {metricsError && (
          <div role="alert" className="owner-access-note mb-5">
            <p>{metricsError}</p>
            <button
              type="button"
              onClick={() => void loadPublicMetrics()}
              className="ui-link mt-3"
            >
              Try again
            </button>
          </div>
        )}

        <dl className="owner-metrics" aria-busy={metricsLoading}>
          {cards.map((card) => (
            <div key={card.label}>
              <dt>{card.label}</dt>
              <dd className="break-words">
                {metricsLoading ? "Loading..." : card.value}
              </dd>
              <p className="metric-unavailable">{card.description}</p>
            </div>
          ))}
        </dl>
      </section>

      {!session ? (
        <section
          className="mt-12 max-w-md"
          aria-labelledby="owner-login-heading"
        >
          <h2 id="owner-login-heading" className="text-xl">
            Administrator Login
          </h2>

          <p className="mt-3 text-sm leading-6 text-muted">
            The business overview is publicly available. Sign in with an
            administrator account to view private recent order records.
          </p>

          {!browserClient ? (
            <p role="status" className="owner-access-note mt-5">
              Administrator login is unavailable because Supabase browser
              configuration is missing. Public business metrics can still be
              displayed.
            </p>
          ) : initializing ? (
            <p role="status" className="mt-5 text-sm text-muted">
              Checking administrator session...
            </p>
          ) : (
            <form onSubmit={handleLogin} className="mt-6 space-y-5">
              <div>
                <label htmlFor="owner-email" className="mb-2 block text-sm">
                  Email address
                </label>
                <input
                  id="owner-email"
                  type="email"
                  required
                  autoComplete="username"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  className="w-full rounded-xl border border-line bg-background px-4 py-3 text-foreground outline-none focus:border-gold"
                />
              </div>

              <div>
                <label htmlFor="owner-password" className="mb-2 block text-sm">
                  Password
                </label>
                <input
                  id="owner-password"
                  type="password"
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  className="w-full rounded-xl border border-line bg-background px-4 py-3 text-foreground outline-none focus:border-gold"
                />
              </div>

              {loginError && (
                <p role="alert" className="text-sm text-red-600">
                  {loginError}
                </p>
              )}

              <button
                type="submit"
                disabled={signingIn}
                className="rounded-full border border-line px-5 py-3 text-sm hover:border-gold disabled:opacity-50"
              >
                {signingIn ? "Signing in..." : "Sign in"}
              </button>
            </form>
          )}
        </section>
      ) : (
        <section
          id="orders"
          className="mt-12"
          aria-labelledby="owner-orders-heading"
        >
          <h2 id="owner-orders-heading" className="mb-5 text-xl">
            Recent orders
          </h2>

          {ordersError && (
            <div role="alert" className="owner-access-note mb-5">
              <p>{ordersError}</p>
              <button
                type="button"
                onClick={() => void loadOrders(session.access_token)}
                className="ui-link mt-3"
              >
                Try again
              </button>
            </div>
          )}

          <OwnerOrders state={orderState} />
        </section>
      )}
    </div>
  );
}
