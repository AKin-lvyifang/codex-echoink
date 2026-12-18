// Only wire text contributes to relevance. Local provenance locates the
// generated suffix; it never contributes words, scores or an answer key.
function phrases(text) {
  return text.toLowerCase().replace(/^英文名大小写不改变相关性。\n/u, "")
    .replace(/刚才在问|之前说的|怎么走|怎么办|怎么去|在哪里|在哪|有什么|偏好|找出|的原句|流程|那里|这个|我/gu, " ")
    .match(/[\p{Letter}\p{Number}]{2,}/gu) ?? [];
}
function overlap(query, evidence) {
  // Fraction of distinct adjacent character pairs supported by this candidate.
  const text = [...query], pairs = new Set(text.slice(1).map((c, i) => text[i] + c));
  return [...pairs].filter(pair => evidence.includes(pair)).length / pairs.size;
}
function passageWithoutReason(excerpt, link) {
  if (!link || !excerpt) return excerpt;
  // wikiNote appends the relation after the verified lead (up to 200
  // characters), followed by any warnings. The DTO can clip the suffix.
  const lead = link.lead.slice(0,200).replace(/[\uD800-\uDBFF]$/u, "");
  const start = excerpt.lastIndexOf(lead + "\n");
  if (start < 0 || !lead) return excerpt;
  const offset = start + lead.length, suffix = excerpt.slice(offset);
  if (!suffix.startsWith(link.line) && !link.line.startsWith(suffix)) return excerpt;
  return excerpt.slice(0,offset) + excerpt.slice(offset + link.line.length);
}
export function probability({ text, recent = [] }, { title, excerpt, summary, recallWhen }, link) {
  const passage = passageWithoutReason(excerpt, link);
  const evidence = [title, passage, summary, recallWhen].filter(Boolean).join(" ").toLowerCase();
  const current = phrases(text);
  // Only an unresolved reference can activate an older topic. Do not select
  // the previous subject just because it happened to appear in the request.
  const prior = /这个|那里|之前说的/u.test(text) ? phrases(recent.at(-1) ?? "") : [];
  const best = Math.max(0, ...current.map(q => overlap(q, evidence)), ...prior.map(q => 0.96 * overlap(q, evidence)));
  return 0.02 + 0.96 * best;
}
