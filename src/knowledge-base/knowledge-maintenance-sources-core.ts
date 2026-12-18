/** Shared source authoring/validation; all filesystem policy is supplied by its host. */
import { matchesRawDigest } from "./raw-digest-core";
import { Phase3MaintenanceError } from "./maintenance-error";

export interface KnowledgeMaintenanceSourcesHost {
  normalizePath(value: string): string;
  rolePath(value: string): string;
  path: { normalize(value: string): string; join(...values: string[]): string; dirname(value: string): string };
}
const REVISION = /^sha256:[a-f0-9]{64}$/u;

export interface KnowledgeMaintenanceRawBinding {
  readonly relativePath: string;
  readonly contentSha256: string;
  readonly originalContentSha256?: string;
}

export interface KnowledgeMaintenanceSourceEvidence {
  readonly relativePath: string;
  readonly revision: string;
}

export function completeKnowledgeMaintenanceCandidateSources(input: Readonly<{
  targetPath: string;
  content: string;
  selectedSources: readonly Readonly<KnowledgeMaintenanceRawBinding>[];
  resolvePath?: (value: string) => string;
  /** Trusted current target bytes, authenticated by the host against expectedTarget. */
  baselineContent?: string;
}>, host: KnowledgeMaintenanceSourcesHost): string {
  const allowed = new Map(input.selectedSources.map((source) => [source.relativePath, source.contentSha256]));
  const baseline = baselineSources(input.baselineContent, input.targetPath, host);
  const markers = extractMachineSourceMarkers(input.content, host);
  const links = candidateSourceLinks(input.content, input.targetPath, host, allowed.keys(), baseline, markers);
  for (const [source, revision] of markers) {
    if (!allowed.has(source) && (!baseline.links.has(source) || baseline.markers.get(source) !== revision)) throw new Error(`来源不在本次范围或旧来源标记已变化：${source}`);
    links.add(source);
  }
  if (input.resolvePath) {
    for (const source of [...links]) { links.delete(source); links.add(input.resolvePath(source)); }
  }
  if (![...links].some(source => allowed.has(source)) && allowed.size === 1) links.add([...allowed.keys()][0]);
  if (![...links].some(source => allowed.has(source))) throw new Error("来源关系不明确：请注明本候选采用的 Raw；程序不会编造多来源关系。");
  for (const source of links) if (!allowed.has(source) && !baseline.links.has(source)) throw new Error(`来源不在本次范围：${source}`);
  const body = input.content
    .replace(/\[\[([^\]|#\r\n]+)([^\]\r\n]*)\]\]/gu, (match, target: string, suffix: string) => input.resolvePath && host.rolePath(target).startsWith("raw/") ? `[[${input.resolvePath(target)}${suffix}]]` : match)
    .replace(/\[([^\]\r\n]*)\]\(([^)\r\n]+)\)/gu, (match, label: string, target: string) => {
      const source = resolveRawLink(target, input.targetPath, host);
      return input.resolvePath && source ? `[${label}](${input.resolvePath(source)})` : match;
    })
    .replace(/<!--\s*echoink-source[^\n]*?-->/gu, "").trimEnd();
  return body + "\n\n" + [...links].flatMap(source => {
    const revision = allowed.has(source) ? `sha256:${allowed.get(source)}` : baseline.markers.get(source);
    return revision ? [`[[${source}|原始材料]]\n<!-- echoink-source: ${JSON.stringify({ path: source, revision })} -->`] : [];
  }).join("\n") + "\n";
}

/**
 * Fail-closed validation for every model-authored Wiki/Projects candidate.
 * Human links and machine revisions must form the same non-empty source set,
 * and every source must be locked for this run or retained from the trusted baseline.
 */
export function validateKnowledgeMaintenanceCandidateSources(input: Readonly<{
  targetPath: string;
  content: string;
  selectedSources: readonly Readonly<KnowledgeMaintenanceRawBinding>[];
  baselineContent?: string;
}>, host: KnowledgeMaintenanceSourcesHost): readonly Readonly<KnowledgeMaintenanceSourceEvidence>[] {
  const targetPath = host.normalizePath(input.targetPath);
  const allowed = new Map(input.selectedSources.map((source) => [
    normalizeRawPath(source.relativePath, host),
    { contentSha256: normalizeDigest(source.contentSha256), originalContentSha256: source.originalContentSha256 === undefined ? undefined : normalizeDigest(source.originalContentSha256) }
  ]));
  const baseline = baselineSources(input.baselineContent, targetPath, host);
  const markers = extractMachineSourceMarkers(input.content, host);
  const links = candidateSourceLinks(input.content, targetPath, host, allowed.keys(), baseline, markers);
  const missingLinks = [...markers.keys()].filter(relativePath => !links.has(relativePath));
  const affectedPaths = missingLinks.length ? `: ${JSON.stringify(missingLinks)}` : "";
  if (links.size === 0 || markers.size === 0) {
    throw new Error(`knowledge_candidate_source_missing${affectedPaths}`);
  }
  if (missingLinks.length) {
    throw sourceMismatch(targetPath, missingLinks);
  }
  const evidence: KnowledgeMaintenanceSourceEvidence[] = [];
  for (const relativePath of [...links].sort((left, right) =>
    left.localeCompare(right, "en")
  )) {
    const expectedDigest = allowed.get(relativePath);
    const revision = markers.get(relativePath);
    if (!expectedDigest) {
      if (!baseline.links.has(relativePath)) throw new Error("knowledge_candidate_source_outside_snapshot");
      if (revision !== baseline.markers.get(relativePath)) throw new Error("knowledge_candidate_source_revision_mismatch");
      continue;
    }
    if (!revision) {
      throw new Error("knowledge_candidate_source_outside_snapshot");
    }
    if (!matchesRawDigest(revision.slice("sha256:".length), expectedDigest.contentSha256, expectedDigest.originalContentSha256)) {
      throw new Error("knowledge_candidate_source_revision_mismatch");
    }
    evidence.push(Object.freeze({ relativePath, revision }));
  }
  if (!evidence.length) throw new Error("knowledge_candidate_source_missing");
  return Object.freeze(evidence);
}

function baselineSources(content: string | undefined, targetPath: string, host: KnowledgeMaintenanceSourcesHost) {
  const markers = extractMachineSourceMarkers(content ?? "", host);
  const paths = new Set(markers.keys());
  const { links } = readableSourceLinks(content ?? "", targetPath, host, paths, shortSourceTargets(paths), paths);
  return { links, markers };
}

function candidateSourceLinks(
  content: string,
  targetPath: string,
  host: KnowledgeMaintenanceSourcesHost,
  selectedPaths: Iterable<string>,
  baseline: ReturnType<typeof baselineSources>,
  markers: ReadonlyMap<string, string>
): Set<string> {
  const selected = [...selectedPaths];
  const allowed = new Set([...selected, ...baseline.links]);
  // Even an unreadable baseline marker can make a short link ambiguous. Only
  // sources with a current marker or readable baseline link can be matched.
  const candidates = new Set([...selected, ...baseline.markers.keys()]);
  const marked = new Set([...markers.keys(), ...baseline.links]);
  const { links, ambiguous } = readableSourceLinks(content, targetPath, host, allowed, shortSourceTargets(candidates), marked);
  // A retained marker must not cause completion to hide an ambiguous short link
  // by synthesizing the missing full-path link for it.
  const unresolved = [...marked].filter(source => ambiguous.has(sourceBaseName(source)) && !links.has(source));
  if (unresolved.length) throw sourceMismatch(targetPath, unresolved);
  return links;
}

function sourceMismatch(targetPath: string, sources: readonly string[]): Phase3MaintenanceError {
  return new Phase3MaintenanceError("proposal_invalid", `knowledge_candidate_source_mismatch: ${JSON.stringify(sources)}`, targetPath);
}

function shortSourceTargets(candidates: ReadonlySet<string>): Map<string, string | null> {
  const targets = new Map<string, string | null>();
  for (const source of candidates) {
    const name = sourceBaseName(source);
    if (name) targets.set(name, targets.has(name) ? null : source);
  }
  return targets;
}

function sourceBaseName(source: string): string {
  return (source.split("/").at(-1) ?? "").replace(/\.md$/iu, "");
}

function shortSourceName(value: string): string {
  const target = value.split(/[?#]/u, 1)[0] ?? "";
  return /[/\\:]/u.test(target) ? "" : target.replace(/\.md$/iu, "");
}

export function extractMachineSourceMarkers(content: string, host: Pick<KnowledgeMaintenanceSourcesHost, "normalizePath">): Map<string, string> {
  const markers = new Map<string, string>();
  const markerLikeCount = [...content.matchAll(/echoink-source/giu)].length;
  let parsedCount = 0;
  for (const match of content.matchAll(
    /<!--\s*echoink-source\s*:\s*(\{[^\r\n]*\})\s*-->/gu
  )) {
    parsedCount += 1;
    let value: unknown;
    try {
      value = JSON.parse(match[1] ?? "");
    } catch {
      throw new Error("knowledge_candidate_source_marker_invalid");
    }
    if (!value || typeof value !== "object" || Array.isArray(value)) {
      throw new Error("knowledge_candidate_source_marker_invalid");
    }
    const record = value as Record<string, unknown>;
    if (
      Object.keys(record).sort().join("\0") !== "path\0revision"
      || typeof record.path !== "string"
      || typeof record.revision !== "string"
      || !REVISION.test(record.revision)
    ) {
      throw new Error("knowledge_candidate_source_marker_invalid");
    }
    const relativePath = normalizeRawPath(record.path, host);
    const existing = markers.get(relativePath);
    if (existing && existing !== record.revision) {
      throw new Error("knowledge_candidate_source_marker_conflict");
    }
    markers.set(relativePath, record.revision);
  }
  if (markerLikeCount !== parsedCount) {
    throw new Error("knowledge_candidate_source_marker_invalid");
  }
  return markers;
}

function readableSourceLinks(
  content: string,
  knowledgePath: string,
  host: KnowledgeMaintenanceSourcesHost,
  allowed: ReadonlySet<string>,
  shortTargets: ReadonlyMap<string, string | null>,
  marked: ReadonlySet<string>
): { links: Set<string>; ambiguous: Set<string> } {
  const links = new Set<string>();
  const ambiguous = new Set<string>();
  const resolveShort = (literal: string, decoded: string): string | null => {
    const literalName = shortSourceName(literal);
    const name = shortTargets.has(literalName) ? literalName : shortSourceName(decoded);
    const source = shortTargets.get(name);
    if (source === null) ambiguous.add(name);
    return source && allowed.has(source) && marked.has(source) ? source : null;
  };
  for (const match of content.matchAll(
    /\[\[([^\]|#\r\n]+)(?:#[^\]|\r\n]+)?(?:\|[^\]\r\n]+)?\]\]/gu
  )) {
    const relativePath = resolveRawLink(match[1] ?? "", knowledgePath, host, allowed, resolveShort);
    if (relativePath) links.add(relativePath);
  }
  for (const match of content.matchAll(/\[[^\]\r\n]*\]\(([^)\r\n]+)\)/gu)) {
    const target = (match[1] ?? "").trim().replace(/^<|>$/gu, "")
      .split(/\s+["']/u, 1)[0] ?? "";
    const relativePath = resolveRawLink(target, knowledgePath, host, allowed, resolveShort);
    if (relativePath) links.add(relativePath);
  }
  return { links, ambiguous };
}

function resolveRawLink(
  value: string,
  knowledgePath: string,
  host: KnowledgeMaintenanceSourcesHost,
  allowed?: ReadonlySet<string>,
  resolveShort?: (literal: string, decoded: string) => string | null
): string | null {
  const literal = value.trim();
  if (allowed) {
    const exact = resolveRawLinkPath(literal, knowledgePath, host, allowed);
    if (exact) return exact;
  }
  let decoded = literal;
  try {
    decoded = decodeURIComponent(literal);
  } catch { /* A literal percent sign is valid in a source filename. */ }
  const decodedMatch = allowed && decoded !== literal ? resolveRawLinkPath(decoded, knowledgePath, host, allowed) : null;
  // Still surface links to Raw files outside the allowed snapshot for validation.
  return decodedMatch ?? resolveRawLinkPath(decoded, knowledgePath, host) ?? resolveShort?.(literal, decoded) ?? null;
}

function resolveRawLinkPath(value: string, knowledgePath: string, host: KnowledgeMaintenanceSourcesHost, allowed?: ReadonlySet<string>): string | null {
  if (!value || /^[a-z]+:\/\//iu.test(value)) return null;
  const withoutAnchor = value.split(/[?#]/u, 1)[0]?.replace(/^\/+/, "") ?? "";
  const candidate = (allowed ? allowed.has(withoutAnchor) : host.rolePath(withoutAnchor).toLowerCase().startsWith("raw/"))
    ? host.path.normalize(withoutAnchor)
    : host.path.normalize(host.path.join(
        host.path.dirname(knowledgePath),
        withoutAnchor
      ));
  try {
    if (allowed && !allowed.has(candidate)) return null;
    if (!allowed && !host.rolePath(candidate).toLowerCase().startsWith("raw/")) return null;
    return normalizeRawPath(candidate, host);
  } catch {
    return null;
  }
}

function normalizeRawPath(value: string, host: Pick<KnowledgeMaintenanceSourcesHost, "normalizePath">): string {
  const relativePath = host.normalizePath(value);
  if (
     relativePath.split("/").some((segment) => segment.startsWith("."))
  ) {
    throw new Error("knowledge_candidate_raw_path_invalid");
  }
  return relativePath;
}

function normalizeDigest(value: string): string {
  if (!/^[a-f0-9]{64}$/u.test(value)) {
    throw new Error("knowledge_candidate_source_digest_invalid");
  }
  return value;
}
