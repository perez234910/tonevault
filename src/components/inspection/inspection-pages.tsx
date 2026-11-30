"use client";

import type { InspectionMode } from "@/src/lib/inspection/service";
import { InspectorGate } from "./inspector-gate";
import { InstrumentPicker } from "./instrument-picker";
import { InspectionWorkspace } from "./inspection-workspace";

export function InspectionListClient({ mode }: { mode: InspectionMode }) {
  return <InspectorGate mode={mode}>{() => <InstrumentPicker />}</InspectorGate>;
}

export function InspectionWorkspaceClient({ mode, productId }: { mode: InspectionMode; productId: string }) {
  return <InspectorGate mode={mode}>{(access) => <InspectionWorkspace mode={mode} productId={productId} access={access} />}</InspectorGate>;
}
