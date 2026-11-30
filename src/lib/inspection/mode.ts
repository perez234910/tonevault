import "server-only";
import { isCatalogPreview } from "@/src/lib/catalog/preview-mode";
import { resolveInspectionMode, type InspectionMode } from "./service";

/** Server-side mode selection; see `service.ts`. */
export function inspectionMode(): InspectionMode {
  return resolveInspectionMode({ preview: isCatalogPreview(), inspectionApi: process.env.TONEVAULT_INSPECTION_API });
}
