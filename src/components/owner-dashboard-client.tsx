
"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import type { Session } from "@supabase/supabase-js";

import {
  OwnerOrders,
  type OwnerOrderRow,
  type OwnerOrdersState,
} from "@/src/components/owner-orders";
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

type OwnerMetrics = {
  totalOrders: number;
  totalOrderValue: number;
  platformRevenue: number;
  averageOrderValue: number;
  topSellingItems: {
    name: string;
    quantitySold: number;
  }[];
  lowStockCount?: number;
  lowStockThreshold: number;
  lowStockItems?: {
    id?: string;
    name: string;
    stock: number;
  }[];
};

type MetricsResponse = {
  ok: boolean;
  error?: string;
  dataMode?: "demo" | "live";
  metrics?: OwnerMetrics;
};

export function OwnerDashboardClient() {
  const [session, setSession] = useState<Session | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [initializing, setInitializing] = useState(true);
  const [metricsLoading, setMetricsLoading] = useState(true);
  const [ordersLoading, setOrdersLoading] = useState(false);
  const [signingIn, setSigningIn] = useState(false);

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  // Keep public aggregate metrics and private administrator figures separate.
  const [demoMetrics, setDemoMetrics] = useState<OwnerMetrics | null>(null);
  const [adminMetrics, setAdminMetrics] = useState<OwnerMetrics | null>(null);
  const [publicMetricsDataMode, setPublicMetricsDataMode] = useState<
    "demo" | "live" | null
  >(null);

  const [orders, setOrders] = useState<OwnerOrderRow[]>([]);

  const [metricsError, setMetricsError] = useState("");
  const [ordersError, setOrdersError] = useState("");
  const [loginError, setLoginError] = useState("");

  // These counters invalidate requests from previous sessions.
  const sessionVersion = useRef(0);
  const metricsRequestVersion = useRef(0);
  const ordersRequestVersion = useRef(0);

  const browserClient = getBrowserSupabase();

  // Only the verified administrator can see private owner metrics.
  const metrics = isAdmin ? adminMetrics : demoMetrics;

  const loadMetrics = useCallback(
    async (
      mode: "admin" | "demo",
      token: string | undefined,
      expectedSessionVersion: number,
    ) => {
      const requestVersion = ++metricsRequestVersion.current;

      setMetricsLoading(true);
      setMetricsError("");

      try {
        const response = await fetch(
          mode === "admin" ? "/api/metrics" : "/api/public/metrics",
          {
            headers:
              mode === "admin" && token
                ? { Authorization: `Bearer ${token}` }
                : undefined,
            cache: "no-store",
          },
        );

        const data = (await response.json()) as MetricsResponse;

        if (!response.ok || !data.ok || !data.metrics) {
          throw new Error(
            data.error ?? "Unable to load business overview.",
          );
        }

        // Ignore responses from an old request or previous login session.
        if (
          requestVersion !== metricsRequestVersion.current ||
          expectedSessionVersion !== sessionVersion.current
        ) {
          return;
        }

        if (mode === "admin") {
          setAdminMetrics(data.metrics);
        } else {
          setDemoMetrics(data.metrics);
          setPublicMetricsDataMode(data.dataMode ?? "demo");
        }
      } catch (error) {
        if (
          requestVersion !== metricsRequestVersion.current ||
          expectedSessionVersion !== sessionVersion.current
        ) {
          return;
        }

        if (mode === "admin") {
          setAdminMetrics(null);
        } else {
          setDemoMetrics(null);
          setPublicMetricsDataMode(null);
        }

        setMetricsError(
          error instanceof Error
            ? error.message
            : "Unable to load business overview.",
        );
      } finally {
        if (
          requestVersion === metricsRequestVersion.current &&
          expectedSessionVersion === sessionVersion.current
        ) {
          setMetricsLoading(false);
        }
      }
    },
    [],
  );

  const loadOrders = useCallback(
    async (token: string, expectedSessionVersion: number) => {
      const requestVersion = ++ordersRequestVersion.current;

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
          throw new Error(
            data.error ?? "Unable to retrieve recent orders.",
          );
        }

        if (
          requestVersion !== ordersRequestVersion.current ||
          expectedSessionVersion !== sessionVersion.current
        ) {
          return;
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
        if (
          requestVersion !== ordersRequestVersion.current ||
          expectedSessionVersion !== sessionVersion.current
        ) {
          return;
        }

        setOrders([]);
        setOrdersError(
          error instanceof Error
            ? error.message
            : "Unable to retrieve recent orders.",
        );
      } finally {
        if (
          requestVersion === ordersRequestVersion.current &&
          expectedSessionVersion === sessionVersion.current
        ) {
          setOrdersLoading(false);
        }
      }
    },
    [],
  );

  useEffect(() => {
    let active = true;

    if (!browserClient) {
      const version = ++sessionVersion.current;

      void loadMetrics("demo", undefined, version);

      setInitializing(false);

      return () => {
        active = false;
        sessionVersion.current++;
        metricsRequestVersion.current++;
        ordersRequestVersion.current++;
      };
    }

    const authenticatedClient = browserClient;

    async function handleSessionChange(nextSession: Session | null) {
      if (!active) return;

      const version = ++sessionVersion.current;

      // Invalidate any pending orders request from the previous session.
      ordersRequestVersion.current += 1;

      setSession(nextSession);
      setIsAdmin(false);

      // Clear private information and loading state immediately.
      setAdminMetrics(null);
      setOrders([]);
      setOrdersError("");
      setOrdersLoading(false);

      if (!nextSession) {
        void loadMetrics("demo", undefined, version);
        return;
      }

      try {
        // A signed-in buyer is not automatically an administrator.
        const { data: adminStatus, error } =
          await authenticatedClient.rpc("is_admin", {});

        if (!active || version !== sessionVersion.current) return;

        if (error || adminStatus !== true) {
          setIsAdmin(false);
          void loadMetrics("demo", undefined, version);
          return;
        }

        setIsAdmin(true);

        void loadMetrics(
          "admin",
          nextSession.access_token,
          version,
        );

        void loadOrders(nextSession.access_token, version);
      } catch {
        if (!active || version !== sessionVersion.current) return;

        setIsAdmin(false);
        void loadMetrics("demo", undefined, version);
      }
    }

    const {
      data: { subscription },
    } = authenticatedClient.auth.onAuthStateChange(
      (_event, nextSession) => {
        if (!active) return;
        void handleSessionChange(nextSession);
      },
    );

    async function initializeSession() {
      const versionBeforeCheck = sessionVersion.current;

      try {
        const { data, error } =
          await authenticatedClient.auth.getSession();

        if (!active || versionBeforeCheck !== sessionVersion.current) {
          return;
        }

        if (error) {
          setLoginError(error.message);
        }

        await handleSessionChange(data.session);
      } catch (error) {
        if (!active || versionBeforeCheck !== sessionVersion.current) {
          return;
        }

        setLoginError(
          error instanceof Error
            ? error.message
            : "Unable to check administrator session.",
        );

        const version = ++sessionVersion.current;
        setSession(null);
        setIsAdmin(false);
        setAdminMetrics(null);
        setOrders([]);
        setOrdersError("");
        setOrdersLoading(false);
        void loadMetrics("demo", undefined, version);
      } finally {
        if (active) {
          setInitializing(false);
        }
      }
    }

    void initializeSession();

    return () => {
      active = false;
      // These counters intentionally invalidate pending requests on unmount.
      // eslint-disable-next-line react-hooks/exhaustive-deps
      sessionVersion.current++;
      // eslint-disable-next-line react-hooks/exhaustive-deps
      metricsRequestVersion.current++;
      ordersRequestVersion.current++;
      subscription.unsubscribe();
    };
  }, [browserClient, loadMetrics, loadOrders]);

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
    const version = sessionVersion.current;

    if (isAdmin && session) {
      await loadMetrics("admin", session.access_token, version);

      if (version === sessionVersion.current) {
        await loadOrders(session.access_token, version);
      }
    } else {
      await loadMetrics("demo", undefined, version);
    }
  }

  const topSellingItems = metrics?.topSellingItems ?? [];
  const lowStockItems = metrics?.lowStockItems ?? [];
  const lowStockCount =
    metrics?.lowStockCount ?? lowStockItems.length;

  const unavailable = !metrics && !metricsLoading;

  const cards = [
    {
      label: "Total orders",
      value: unavailable
        ? "Unavailable"
        : metrics
          ? String(metrics.totalOrders)
          : "—",
      description: "Saved marketplace transactions",
    },
    {
      label: "Total order value",
      value: unavailable
        ? "Unavailable"
        : metrics
          ? formatPrice(metrics.totalOrderValue)
          : "—",
      description: "Gross value of saved buyer orders",
    },
    {
      label: "Platform revenue",
      value: unavailable
        ? "Unavailable"
        : metrics
          ? formatPrice(metrics.platformRevenue)
          : "—",
      description: "Platform revenue recorded with saved orders",
    },
    {
      label: "Average order value",
      value: unavailable
        ? "Unavailable"
        : metrics
          ? formatPrice(metrics.averageOrderValue)
          : "—",
      description: "Average saved buyer order total",
    },
    {
      label: "Top-selling guitars",
      value: unavailable
        ? "Unavailable"
        : metrics && metrics.totalOrders === 0
          ? "No sales yet"
          : topSellingItems.length
            ? topSellingItems.map((item) => item.name).join(", ")
            : "No product sales recorded",
      description: topSellingItems.length
        ? `${topSellingItems[0].quantitySold} units sold`
        : metrics && metrics.totalOrders === 0
          ? "No recorded product sales"
          : "Product sales information",
    },
    {
      label: "Low-stock listings",
      value: unavailable
        ? "Unavailable"
        : metrics
          ? String(lowStockCount)
          : "—",
      description: `Stock threshold: ${metrics?.lowStockThreshold ?? "—"}`,
    },
  ];

  const orderState: OwnerOrdersState = ordersError
    ? { status: "error" }
    : ordersLoading && orders.length === 0
      ? { status: "loading" }
      : { status: "ready", orders };

  const publicMetricsAreLive = publicMetricsDataMode === "live";

  return (
    <div className="min-w-0">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <p className="text-sm text-muted">
          {isAdmin
            ? "Administrator dashboard"
            : "Public business overview"}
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
        <h2 id="owner-metrics-heading" className="mb-3 text-xl">
          Business overview
        </h2>

        <p className="mb-6 text-sm text-muted">
          {isAdmin
            ? "Live business metrics — administrator view"
            : publicMetricsAreLive
              ? "Live marketplace metrics — public aggregate view"
              : "Demo data — illustrative figures, not actual marketplace sales"}
        </p>

        {metricsError && (
          <div role="alert" className="owner-access-note mb-5">
            <p>{metricsError}</p>
            <button
              type="button"
              onClick={() =>
                void loadMetrics(
                  isAdmin ? "admin" : "demo",
                  isAdmin ? session?.access_token : undefined,
                  sessionVersion.current,
                )
              }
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

      {isAdmin && (
        <section
          className="mt-12"
          aria-labelledby="owner-low-stock-heading"
        >
          <h2 id="owner-low-stock-heading" className="mb-5 text-xl">
            Low-stock guitar details
          </h2>

          {metricsLoading ? (
            <p className="text-sm text-muted">Loading inventory...</p>
          ) : metricsError ? (
            <p className="text-sm text-muted">
              Inventory details are unavailable because metrics could not be
              loaded.
            </p>
          ) : lowStockItems.length === 0 ? (
            <p className="text-sm text-muted">
              No guitars are currently at or below the low-stock threshold.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-line">
                    <th className="py-3 pr-4">Guitar</th>
                    <th className="py-3">Remaining stock</th>
                  </tr>
                </thead>
                <tbody>
                  {lowStockItems.map((item, index) => (
                    <tr
                      key={`${item.name}-${index}`}
                      className="border-b border-line"
                    >
                      <td className="py-3 pr-4">{item.name}</td>
                      <td className="py-3">{item.stock}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {!isAdmin ? (
        <section
          className="mt-12 max-w-md"
          aria-labelledby="owner-login-heading"
        >
          <h2 id="owner-login-heading" className="text-xl">
            Administrator Login
          </h2>

          <p className="mt-3 text-sm leading-6 text-muted">
            Public aggregate marketplace metrics are available without signing
            in. Sign in with an administrator account to view private recent
            order records and detailed inventory information.
          </p>

          {session && (
            <p role="status" className="mt-4 text-sm text-muted">
              You are signed in with a non-administrator account. Public
              aggregate marketplace metrics remain visible; administrator
              access is required for private order records and detailed
              inventory information.
            </p>
          )}

          {!browserClient ? (
            <p role="status" className="owner-access-note mt-5">
              Administrator login is unavailable because Supabase browser
              configuration is missing. Public metrics may still be displayed
              when the public metrics service is available.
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
                <label
                  htmlFor="owner-password"
                  className="mb-2 block text-sm"
                >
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
                onClick={() => {
                  if (session) {
                    void loadOrders(
                      session.access_token,
                      sessionVersion.current,
                    );
                  }
                }}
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
