/**
 * The single integration boundary for inspection writes.
 *
 * - "live": posts to the inspection API (Member 4). Enabled only when the server
 *   sets TONEVAULT_INSPECTION_API=enabled, after the issue #50 contract is agreed.
 * - "fixture": local sample mode only. Results are calculated in memory, carry
 *   `sample: true`, and are always shown with the development-fixture notice.
 * - "unavailable": everywhere else. Nothing can be submitted.
 *
 * There is no automatic fallback between modes.
 */
import type { VerificationStatus } from "@/src/types";
import { inspectionResultSchema } from "./validation";
import type { InspectionResult, InspectionSubmission } from "./types";

export type InspectionMode = "live" | "fixture" | "unavailable";

export const FIXTURE_NOTICE = "Results are calculated in this browser for interface testing only. Nothing is saved, and product listings do not change.";

/** PROVISIONAL endpoint (issue #50 §4). Change here once Member 4 confirms the path. */
export const INSPECTION_ENDPOINT = (productId: string) => `/api/products/${encodeURIComponent(productId)}/inspections`;

export function resolveInspectionMode(env: { preview: boolean; inspectionApi?: string }): InspectionMode {
  if (env.preview) return "fixture";
  return env.inspectionApi === "enabled" ? "live" : "unavailable";
}

export type InspectionErrorKind = "validation" | "unauthenticated" | "forbidden" | "not_found" | "conflict" | "server" | "network" | "unavailable" | "malformed";

export class InspectionSubmitError extends Error {
  constructor(
    public readonly kind: InspectionErrorKind,
    message: string,
    public readonly issues: { path: string; message: string }[] = [],
  ) {
    super(message);
    this.name = "InspectionSubmitError";
  }
}

const statusKinds: Record<number, InspectionErrorKind> = { 400: "validation", 401: "unauthenticated", 403: "forbidden", 404: "not_found", 409: "conflict" };

const defaultMessages: Record<InspectionErrorKind, string> = {
  validation: "Some answers were not accepted. Review the highlighted criteria.",
  unauthenticated: "Your session has ended. Sign in again to submit this inspection.",
  forbidden: "Administrator access is required to record inspections.",
  not_found: "This instrument could not be found. It may have been removed.",
  conflict: "This instrument changed while you were assessing it. Reload the instrument before submitting.",
  server: "The inspection was not saved. Try again in a moment.",
  network: "We could not confirm the result. The inspection may have been saved; check the listing before submitting again.",
  unavailable: "The inspection service is not connected yet. Assessments cannot be submitted.",
  malformed: "The inspection service returned an unexpected response. Check the listing before submitting again.",
};

export type SubmitContext = {
  mode: InspectionMode;
  productId: string;
  currentStatus: VerificationStatus;
  submission: InspectionSubmission;
  accessToken?: string | null;
  fetcher?: typeof fetch;
};

export async function submitInspection(context: SubmitContext): Promise<InspectionResult> {
  if (context.mode === "unavailable") throw new InspectionSubmitError("unavailable", defaultMessages.unavailable);
  if (context.mode === "fixture") {
    // Loaded only in local sample mode, so fixture code stays out of live submissions.
    const { calculateFixtureInspection } = await import("./dev-fixtures");
    return calculateFixtureInspection(context.productId, context.currentStatus, context.submission);
  }
  if (!context.accessToken) throw new InspectionSubmitError("unauthenticated", defaultMessages.unauthenticated);

  const fetcher = context.fetcher ?? fetch;
  let response: Response;
  try {
    response = await fetcher(INSPECTION_ENDPOINT(context.productId), {
      method: "POST",
      cache: "no-store",
      headers: { "Content-Type": "application/json", Accept: "application/json", Authorization: `Bearer ${context.accessToken}` },
      body: JSON.stringify(context.submission),
    });
  } catch {
    throw new InspectionSubmitError("network", defaultMessages.network);
  }

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new InspectionSubmitError(response.ok ? "malformed" : statusKinds[response.status] ?? "server", response.ok ? defaultMessages.malformed : defaultMessages[statusKinds[response.status] ?? "server"]);
  }

  if (!response.ok) {
    const kind = statusKinds[response.status] ?? "server";
    const body = (payload ?? {}) as { error?: unknown; issues?: unknown };
    const issues = Array.isArray(body.issues)
      ? body.issues.filter((issue): issue is { path: string; message: string } =>
        typeof issue?.path === "string" && typeof issue?.message === "string")
      : [];
    const message = kind === "server" || typeof body.error !== "string" ? defaultMessages[kind] : body.error;
    throw new InspectionSubmitError(kind, message, issues);
  }

  const parsed = inspectionResultSchema.safeParse((payload as { data?: { inspection?: unknown } })?.data?.inspection);
  if (!parsed.success || (payload as { ok?: unknown }).ok !== true || parsed.data.product_id !== context.productId || parsed.data.sample) {
    throw new InspectionSubmitError("malformed", defaultMessages.malformed);
  }
  return parsed.data;
}
