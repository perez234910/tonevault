import type { VerificationStatus } from "@/src/types";
import type { ScoreSource } from "@/src/lib/inspection/types";
import { verificationLabel } from "@/src/lib/format";
import { Icon } from "./ui/icon";

export function VerificationBadge({ status }: { status: VerificationStatus }) {
  return <span className="verification-badge" data-level={status}><Icon name="shield" size={12} />{verificationLabel(status)}</span>;
}

/**
 * `source` distinguishes seeded listing scores ("legacy") from scores the server
 * calculated from a ToneVault inspection. An inspection without a published
 * score means verification was refused, so nothing is "pending".
 */
export function ScoreBadge({ score, source = null }: { score: number | null; source?: ScoreSource | null }) {
  if (score == null) {
    return <span className="text-[10px] text-muted">{source === "inspection" ? "No published score" : "Score pending"}</span>;
  }
  return <span className="text-xs text-accent">
    <span className="font-medium">{score}</span><span className="ml-1 text-[10px] text-muted">/ 100</span>
    {source === "legacy" ? <span className="score-legacy" title="Listing score recorded before ToneVault inspections. No criterion breakdown is on file.">Legacy<span className="sr-only"> listing score, recorded before ToneVault inspections</span></span> : null}
  </span>;
}
