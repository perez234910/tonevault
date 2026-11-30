import { revalidateTag } from "next/cache";
import { isCatalogPreview } from "@/src/lib/catalog/preview-mode";
import { handleInspectionPost, inspectionError } from "@/src/lib/inspection/post";
import { recordInspection } from "@/src/lib/inspection/record";
import { requireAdmin } from "@/src/lib/owner/auth";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (isCatalogPreview()) return inspectionError(403, "Sample preview is read-only.");

  const { id } = await params;
  return handleInspectionPost(request, id, {
    authorize: requireAdmin,
    save: (admin, { productId, submission }) => recordInspection(admin.client, {
      ...submission,
      product_id: productId,
    }),
    revalidateTag,
  });
}
