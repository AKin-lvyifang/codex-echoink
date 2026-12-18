import { redactDecisionText } from "../security/local-secrets";
import type { KnowledgeJudgment, KnowledgeJudgmentInput } from "../membership/decision-client";
import { currentCandidates, prepareWikiRecall } from "./wiki-recall";
import { constraintSources, missingLocalConstraints, selectJudgedKnowledge, withDeliveredSources } from "./knowledge-selection";
import type { KnowledgeBodySearchPort } from "./vault-body-search";
import type { ChatKnowledgeCandidate, ChatKnowledgeCandidatesResult } from "./chat-knowledge-candidates";
import { KNOWLEDGE_NO_EVIDENCE_RESPONSE, KnowledgeRetrievalError, type KnowledgeReferenceBuilder } from "./query";
import type { KnowledgeReference, KnowledgeRetrievalResult } from "./types";

export interface ChatKnowledgePickClient {
  ready(turnId?: string): boolean;
  judgeKnowledge(input: KnowledgeJudgmentInput): Promise<KnowledgeJudgment | null>;
}

interface ChatSourceAccess {
  question: string;
  body?: KnowledgeBodySearchPort;
  referenceBuilder: Pick<KnowledgeReferenceBuilder, "buildReference">;
  allowsPath: (path: string) => boolean;
  canShare?(): Promise<boolean>;
  signal?: AbortSignal;
}

type ChatResult = KnowledgeRetrievalResult & { evidence?: ChatKnowledgeCandidate[]; incompleteWiki?: boolean };

/** null uses the local six-chunk retriever with the same Wiki expansion. */
export async function pickChatKnowledge(input: ChatSourceAccess & {
  decisionTurnId: string;
  conversationId?: string;
  recent?: readonly string[];
  candidates: Promise<ChatKnowledgeCandidatesResult | null>;
  client: ChatKnowledgePickClient;
  onStage?(): Promise<void>;
}): Promise<ChatResult | null> {
  const check = () => {
    if (input.signal?.aborted) throw Object.assign(new Error("Chat Knowledge pick aborted"), { name: "AbortError" });
  };
  check();
  if (!input.client.ready(input.decisionTurnId)) return null;
  let collected: ChatKnowledgeCandidatesResult | null;
  let cancel: (() => void) | undefined;
  try {
    collected = await Promise.race([input.candidates, new Promise<null>(resolve => {
      cancel = () => resolve(null);
      input.signal?.addEventListener("abort", cancel, { once: true });
      if (input.signal?.aborted) cancel();
    })]);
  } catch { check(); return null; }
  finally { if (cancel) input.signal?.removeEventListener("abort", cancel); }
  check();
  // Empty cold/deadline results do not mean that the user's library has no evidence.
  if (!collected?.candidates.length || !input.client.ready(input.decisionTurnId)) return null;
  await input.onStage?.();
  if (input.canShare && !await input.canShare()) return null;
  const { current: candidates } = await currentCandidates(collected.candidates, input.body, input.allowsPath, input.signal);
  if (!candidates.length || !input.client.ready(input.decisionTurnId)) return null;
  check();
  let judgment: KnowledgeJudgment | null;
  try {
    judgment = await input.client.judgeKnowledge({ turnId: input.decisionTurnId, conversationId: input.conversationId, text: input.question,
      recent: input.recent, notes: candidates.map(candidate => candidate.note), signal: input.signal });
  } catch { check(); return null; }
  check();
  if (!judgment) return null;
  const { selected, incomplete } = selectJudgedKnowledge(candidates, judgment);
  return materialize(input, selected.slice(0, 10), candidates.length, collected.incompleteWiki || incomplete ||
    selected.slice(10).some(item => item.wiki?.via?.type === "约束"));
}

export async function localChatKnowledge(input: ChatSourceAccess & {
  result: KnowledgeRetrievalResult; explicitPaths: readonly string[];
}): Promise<ChatResult> {
  const { result, body, question, signal, explicitPaths } = input;
  if (!body?.wikiPages || result.status !== "ready" || !result.references.some(source => source.sourceType === "wiki")) return result;
  const direct = result.references.map((ref, i) => ({
    hit: { ...ref, entryId: ref.referenceId, kind: ref.sourceType ?? "notes", rawSources: [],
      recordedAt: ref.recordedAt ?? 0, verificationStatus: ref.verificationStatus ?? "local_revision_verified" },
    note: { id: `n${i}`, title: ref.title, excerpt: ref.excerpt }
  }));
  const { candidates, incomplete } = await prepareWikiRecall({ candidates: direct, question, body, signal,
    allowed: input.allowsPath, explicitPaths });
  const primary = candidates.filter(item => !item.wiki?.via);
  // Only local direct hits have navigation already filtered by the retriever.
  // Keep it for unchanged plain pages, never for managed sections or new leads.
  for (const item of primary) {
    if (!item.wiki || item.wiki.redacted || item.safeLead !== undefined
      || item.bounds?.start !== 1 || item.bounds.end !== item.hit.totalLines) continue;
    const original = direct.find(source => source.hit.entryId === item.hit.entryId);
    if (original) item.hit = original.hit;
  }
  const related = candidates.filter(item => item.wiki?.via);
  const ordered = [...primary.slice(0, 1), ...related, ...primary.slice(1)];
  const page = await materialize(input, ordered, candidates.length, incomplete || missingLocalConstraints(candidates));
  return { ...page, coverage: result.coverage, localIssues: result.localIssues, remaining: result.remaining,
    hasMore: result.hasMore, exhausted: result.exhausted, total: (result.remaining ?? 0) + candidates.length };
}

async function materialize(input: ChatSourceAccess, selected: ChatKnowledgeCandidate[], total: number,
  incompleteWiki?: boolean): Promise<ChatResult> {
  const references: KnowledgeReference[] = [];
  for (const { hit, wiki, note, safeLead } of selected) {
    input.signal?.throwIfAborted();
    if (!input.allowsPath(hit.vaultRelativePath)) continue;
    try {
      const ref = await input.referenceBuilder.buildReference({
        vaultRelativePath: hit.vaultRelativePath, question: input.question,
        lineStart: hit.lineStart, lineEnd: hit.lineEnd, columnStart: hit.columnStart, columnEnd: hit.columnEnd,
        excerpt: hit.excerpt, sectionTitle: hit.sectionTitle, matchSources: hit.matchSources,
        inclusionReason: hit.inclusionReason, outline: hit.outline, related: hit.related, linkCues: hit.linkCues,
        allowUnrefined: hit.kind === "raw", expectedContentRevision: hit.contentRevision, signal: input.signal
      });
      // Verify the raw evidence first. The chat prompt and the displayed Wiki references share its safe projection.
      references.push({ ...ref, ...(wiki && Object.keys(wiki).length ? { wiki } : {}),
        ...(wiki ? {
          title: note.title, excerpt: safeLead ?? hit.maskedExcerpt ?? ref.excerpt,
          ...(ref.sectionTitle ? { sectionTitle: redactDecisionText(ref.sectionTitle) } : {})
        } : {}) });
    } catch (error) {
      input.signal?.throwIfAborted();
      if (!(error instanceof KnowledgeRetrievalError)
        || !["not-found", "source-changed", "not-markdown", "invalid-utf8", "read-failed", "forbidden-path"].includes(error.code)) throw error;
    }
  }
  input.signal?.throwIfAborted();
  const delivered = withDeliveredSources(references.filter(reference => input.allowsPath(reference.vaultRelativePath)),
    constraintSources(selected));
  const page = { evidence: selected, incompleteWiki: incompleteWiki || delivered.length < selected.length,
    total, remaining: 0, hasMore: false, exhausted: true };
  return delivered.length
    ? { ...page, status: "ready", shouldInvokePi: true, references: delivered, returned: delivered.length }
    : { ...page, status: "no_evidence", shouldInvokePi: true, references: [], returned: 0, fixedResponse: KNOWLEDGE_NO_EVIDENCE_RESPONSE };
}
