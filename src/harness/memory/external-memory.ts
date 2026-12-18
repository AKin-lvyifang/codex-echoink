import { redactDecisionText, redactExternalText } from "../../security/local-secrets";
import { isPersonalMemoryKind, type PersonalMemoryKind } from "./personal-memory-contracts";

export const EXTERNAL_INBOX = "shared-user/.runtime/external-memory-proposals.json";
const statuses = ["pending", "accepted", "linked", "needs_review", "revoked", "forgotten"] as const;
export type ProposalStatus = typeof statuses[number];

export interface ProposalReceipt {
  receiptId: string;
  status: ProposalStatus;
}
export interface ExternalProposalView extends ProposalReceipt {
  agentName: string;
  content: string;
  createdAt: number;
  memoryId?: string;
}
export interface ExternalProposal extends ExternalProposalView {
  evidence: string;
  kind?: PersonalMemoryKind;
}

export type ProposalDecision =
  | { action: "link"; memoryId: string }
  | { action: "review" }
  | { action: "create"; kind: PersonalMemoryKind; title: string; recallWhen: string; recallUnless: string };

export function externalMemorySource({ receiptId, agentName }: ExternalProposal): string {
  return `external-agent:${receiptId}:${encodeURIComponent(agentName)}`;
}

export function parseExternalMemorySource(source: string) {
  const match = /^external-agent:(ext_[a-f0-9]{32}):(.+)$/u.exec(source);
  if (!match) return null;
  try { return { receiptId: match[1], agentName: redactDecisionText(decodeURIComponent(match[2])) }; }
  catch { return null; }
}

export function normalizedProposalText(text: string): string {
  return text.normalize("NFKC").trim().replace(/\s+/gu, " ");
}

// As in the original wire format, allow tabs, LF, CR and complete Unicode pairs.
function invalidProposalCharacter(char: string): boolean {
  const code = char.codePointAt(0)!;
  return (code < 32 && code !== 9 && code !== 10 && code !== 13)
    || code === 127 || (code >= 0xd800 && code <= 0xdfff);
}

export function cleanProposal(args: Record<string, unknown>, token?: string) {
  const clean = (value: unknown, limit: number) => {
    if (typeof value !== "string" || !value.trim()) throw new TypeError("invalid_arguments");
    const chars = Array.from(value);
    if (chars.length > limit || chars.some(invalidProposalCharacter)) throw new TypeError("invalid_arguments");
    return redactDecisionText(redactExternalText(value.trim().replace(/\r\n?/gu, "\n"), token));
  };
  const kind = args.kind;
  if (kind != null && kind !== "" && !isPersonalMemoryKind(kind)) throw new TypeError("invalid_arguments");
  const agentName = redactDecisionText(normalizedProposalText(clean(args.agentName, 64)));
  if (!agentName || Array.from(agentName).length > 64) throw new TypeError("invalid_arguments");
  return { agentName, content: clean(args.content, 1000), evidence: clean(args.evidence, 1000), ...(kind ? { kind } : {}) };
}

/** A damaged inbox must never be treated as an empty deduplication ledger. */
export function parseExternalInbox(text: string): ExternalProposal[] {
  const parsed = JSON.parse(text) as { schemaVersion?: unknown; proposals?: ExternalProposal[] } | null;
  if (parsed?.schemaVersion !== 1 || !Array.isArray(parsed.proposals) ||
      !parsed.proposals.every(p => p && /^ext_[a-f0-9]{32}$/u.test(p.receiptId)
        && statuses.includes(p.status) && Number.isSafeInteger(p.createdAt) && typeof p.agentName === "string"
        && typeof p.content === "string" && typeof p.evidence === "string" && (p.kind === undefined || isPersonalMemoryKind(p.kind))
        && (p.status !== "pending" || !!(p.agentName && p.content && p.evidence))
        && (p.status !== "accepted" && p.status !== "linked" || typeof p.memoryId === "string"))
      || new Set(parsed.proposals.map(p => p.receiptId)).size !== parsed.proposals.length)
    throw new Error("external_inbox_invalid");
  return parsed.proposals;
}

export function checkProposalLimits(proposals: readonly ExternalProposal[], now: number): void {
  const reject = (code: string) => { throw Object.assign(new Error(code), { code }); };
  if (proposals.filter(p => p.status === "pending").length >= 32) reject("proposal_inbox_full");
  if (proposals.filter(p => now - p.createdAt < 60_000).length >= 5) reject("proposal_minute_limit");
  if (proposals.filter(p => now - p.createdAt < 86_400_000).length >= 30) reject("proposal_day_limit");
}

export function retireProposal(row: ExternalProposal, status: "revoked" | "forgotten"): void {
  row.status = status;
  row.content = row.evidence = "";
  delete row.memoryId;
  delete row.kind;
}
