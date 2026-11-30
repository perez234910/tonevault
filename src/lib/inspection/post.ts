import { z } from "zod";
import { httpStatusFor } from "@/src/lib/catalog/http";
import { productIdSchema } from "@/src/lib/validators/catalog";
import type { ActionResult } from "@/src/types";
import { evaluateInspection } from "./outcome";
import type { RecordedInspection } from "./record";
import {
  CRITERION_FIELDS,
  INSPECTION_AUTHENTICITY,
  MAX_INSPECTION_RATING,
  RUBRIC_VERSION,
} from "./rules";
import { inspectionResultSchema } from "./validation";

const criterionFields = z.enum(CRITERION_FIELDS);
const submissionSchema = z.object({
  rubric_version: z.literal(RUBRIC_VERSION),
  ratings: z.record(criterionFields, z.number().int().min(0).max(MAX_INSPECTION_RATING)),
  authenticity: z.enum(INSPECTION_AUTHENTICITY),
  public_notes: z.string().trim().max(600).nullable().transform((notes) => notes || null),
});

type InspectionToSave = {
  productId: string;
  submission: z.output<typeof submissionSchema>;
  outcome: ReturnType<typeof evaluateInspection>;
};

type AccessFailure = { ok: false; status: 401 | 403 | 500; error: string };
type InspectionPostOptions<Admin extends { ok: true; userId: string }> = {
  authorize: (request: Request) => Promise<Admin | AccessFailure>;
  save?: (admin: Admin, inspection: InspectionToSave) => Promise<ActionResult<RecordedInspection>>;
  revalidateTag?: (tag: string, profile: "max") => void;
};

const codes = {
  400: "VALIDATION_ERROR",
  401: "UNAUTHORIZED",
  403: "FORBIDDEN",
  404: "NOT_FOUND",
  409: "CONFLICT",
  500: "INTERNAL_ERROR",
  503: "SERVICE_UNAVAILABLE",
} as const;

const headers = { "Cache-Control": "private, no-store" };

export function inspectionError(
  status: keyof typeof codes,
  error: string,
  issues?: { path: string; message: string }[],
) {
  return Response.json({ ok: false, code: codes[status], error, issues }, { status, headers });
}

export async function handleInspectionPost<Admin extends { ok: true; userId: string }>(
  request: Request,
  productId: string,
  { authorize, save, revalidateTag }: InspectionPostOptions<Admin>,
) {
  try {
    const admin = await authorize(request);
    if (!admin.ok) return inspectionError(admin.status, admin.error);

    if (!productIdSchema.safeParse(productId).success) {
      const message = "Product ID must be a valid UUID.";
      return inspectionError(400, message, [{ path: "product_id", message }]);
    }

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return inspectionError(400, "Request body must be valid JSON.");
    }

    const parsed = submissionSchema.safeParse(body);
    if (!parsed.success) {
      return inspectionError(400, "Check the inspection fields.", parsed.error.issues.map((issue) => ({
        path: issue.path.join(".") || "(root)",
        message: issue.message,
      })));
    }

    if (!save) return inspectionError(503, "Inspection saving is not connected yet.");

    const submission = parsed.data;
    const outcome = evaluateInspection(submission.ratings, submission.authenticity);
    const saved = await save(admin, { productId, submission, outcome });
    if (!saved.ok) {
      return saved.code === "INTERNAL_ERROR"
        ? inspectionError(500, "Unable to save the inspection.")
        : Response.json(saved, { status: httpStatusFor(saved), headers });
    }

    for (const tag of ["products", `product-${productId}`]) {
      try {
        revalidateTag?.(tag, "max");
      } catch {
        // The inspection already saved. A cache error must not prompt a duplicate save.
        console.error("Inspection saved, but catalog refresh failed for", tag);
      }
    }

    // This also removes the private inspector ID from the response.
    const result = inspectionResultSchema.safeParse(saved.data);
    if (!result.success || result.data.sample ||
      saved.data.inspector_id !== admin.userId || result.data.product_id !== productId ||
      result.data.rubric_version !== submission.rubric_version ||
      result.data.authenticity !== outcome.authenticity ||
      result.data.condition_score !== outcome.conditionScore ||
      result.data.published_score !== outcome.publishedScore ||
      result.data.verification_status !== outcome.verificationStatus) {
      return inspectionError(500, "The inspection was saved, but its result could not be confirmed. Reload the listing before retrying.");
    }

    return Response.json({ ok: true, data: { inspection: result.data } }, { status: 201, headers });
  } catch {
    return inspectionError(500, "Unable to save the inspection.");
  }
}
