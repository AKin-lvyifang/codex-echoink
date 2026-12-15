import { createMaintenanceSectionSnapshot } from "../knowledge-base/maintenance-section-patch";
import { executeStagedMaintenanceFixture } from "./maintenance-staged-fixture";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, realpath, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import * as path from "node:path";
import {
  completeKnowledgeMaintenanceCandidateSources,
  validateKnowledgeMaintenanceCandidateSources
} from "../knowledge-base/knowledge-maintenance-protocol";
import { canonicalRawMarkdownForDigest, rawDigestFingerprint } from "../knowledge-base/raw-digest";
import { maintenanceFailureText } from "../knowledge-base/maintenance-user-copy";
import { emptyKnowledgeFolderBindings, registerKnowledgeFolderBindings } from "../knowledge-base/root-paths";
import { VaultDomainService } from "../harness/pi-native/vault-domain-service";
import { ObsidianVaultDomainAdapter } from "../plugin/obsidian-vault-domain-adapter";
import {
  ProductionPiKnowledgeMaintenanceToolPort,
  readPrivateMaintenanceRecords
} from "../plugin/pi-knowledge-maintenance-production";
import { nativeJournalFixture } from "./native-journal-fixture";
import { setRequestUrlForTests } from "./obsidian-shim";

// Regression coverage for preserving server-authenticated prior source evidence.
// The only simulated boundary is Obsidian host I/O; production source validation,
// planning, WAL, VaultDomainService writes, readback, and private records run here.
const TARGET = "wiki/AI.md";
const AGENT_LINK = "[[wiki/Agent.md|智能体]]";
const VAULT_ID = "source-characterization-vault";
const PERCENT_SOURCE = "raw/前1%目录.md";
const RAW = {
  "raw/old-a.md": "# 以前的资料 A\n智能体会调用工具。\n",
  "raw/old-b.md": "# 以前的资料 B\n保留旧资料的出处。\n",
  "raw/current-a.md": "# 本次资料 A\n本次新增的另一份知识。\n",
  "raw/current-b.md": "# 本次资料 B\n本次的第二份来源。\n"
} as const;
type RawPath = keyof typeof RAW;
type MarkerMode = "retained" | "omitted" | "all-evidence-omitted";
type Scenario = Readonly<{
  id: string;
  old: readonly RawPath[];
  selected: readonly RawPath[];
  markers: MarkerMode;
  rejection?: string;
  evidence?: readonly RawPath[];
}>;

const AMBIGUOUS = "来源关系不明确：请注明本候选采用的 Raw；程序不会编造多来源关系。";
const SCENARIOS: readonly Scenario[] = [
  { id: "old-single-marker_selected-single", old: ["raw/old-a.md"], selected: ["raw/current-a.md"], markers: "retained", evidence: ["raw/current-a.md"] },
  { id: "old-multiple-markers_selected-single", old: ["raw/old-a.md", "raw/old-b.md"], selected: ["raw/current-a.md"], markers: "retained", evidence: ["raw/current-a.md"] },
  { id: "old-single-marker_selected-multiple", old: ["raw/old-a.md"], selected: ["raw/current-a.md", "raw/current-b.md"], markers: "retained", rejection: AMBIGUOUS },
  { id: "old-multiple-markers_selected-multiple", old: ["raw/old-a.md", "raw/old-b.md"], selected: ["raw/current-a.md", "raw/current-b.md"], markers: "retained", rejection: AMBIGUOUS },
  { id: "old-visible-link-only_selected-single", old: ["raw/old-a.md"], selected: ["raw/current-a.md"], markers: "omitted", evidence: ["raw/current-a.md"] },
  { id: "old-evidence-dropped_selected-single", old: ["raw/old-a.md"], selected: ["raw/current-a.md"], markers: "all-evidence-omitted", evidence: ["raw/current-a.md"] },
  { id: "old-visible-link-only_selected-multiple", old: ["raw/old-a.md"], selected: ["raw/current-a.md", "raw/current-b.md"], markers: "omitted", rejection: AMBIGUOUS },
  { id: "old-evidence-dropped_selected-multiple", old: ["raw/old-a.md"], selected: ["raw/current-a.md", "raw/current-b.md"], markers: "all-evidence-omitted", rejection: AMBIGUOUS },
  { id: "old-source-in-current-snapshot_single", old: ["raw/old-a.md"], selected: ["raw/old-a.md"], markers: "retained", evidence: ["raw/old-a.md"] },
  { id: "old-source-in-current-snapshot_multiple", old: ["raw/old-a.md"], selected: ["raw/old-a.md", "raw/current-a.md"], markers: "retained", evidence: ["raw/old-a.md"] }
];

export async function runKnowledgeLinkSourceCharacterizationTests(): Promise<void> {
  const startedAt = performance.now();
  const originalFetch = globalThis.fetch;
  let networkAttempts = 0;
  globalThis.fetch = async () => { networkAttempts++; throw new Error("Network forbidden in source characterization"); };
  const restoreRequestUrl = setRequestUrlForTests(async () => { networkAttempts++; throw new Error("Obsidian network forbidden in source characterization"); });
  const root = await realpath(await mkdtemp(path.join(tmpdir(), "echoink-source-characterization-")));
  try {
    console.log("Source characterization: real production port + VaultDomainService; temporary host fixture, no Provider.");
    await runShortSourceWriteAndResume(path.join(root, "short-resume"));
    await runShortSourceWriteAndResume(path.join(root, "short-ambiguous"), true);
    assertShortSourceValidation();
    for (const scenario of SCENARIOS) {
      const started = performance.now();
      const before = originalNote(scenario.old);
      const candidate = candidateNote(scenario, before);
      const selectedSources = bindings(scenario.selected);
      const directValidation = validationOutcome(candidate, scenario.selected, before);
      if (scenario.selected.includes("raw/old-a.md") && scenario.markers === "retained") {
        assert.deepEqual(directValidation, { evidence: ["raw/old-a.md"] });
      } else {
        assert.deepEqual(directValidation, { error: "knowledge_candidate_source_missing" });
      }

      let completed: string | undefined;
      if (scenario.rejection) {
        assert.throws(() => completeKnowledgeMaintenanceCandidateSources({ targetPath: TARGET, content: candidate, selectedSources, baselineContent: before }),
          (error: unknown) => error instanceof Error && error.message === scenario.rejection);
      } else {
        completed = completeKnowledgeMaintenanceCandidateSources({ targetPath: TARGET, content: candidate, selectedSources, baselineContent: before });
        assert.deepEqual(validationOutcome(completed, scenario.selected, before), { evidence: scenario.evidence });
        assert.equal(Buffer.from(undoConceptLink(completed)).equals(Buffer.from(before)), false,
          "successful completion changes more than the proposed concept link");
        assert.equal(frontmatter(completed), frontmatter(before), "this completion leaves the fixture frontmatter alone");
        if (scenario.markers === "omitted") {
          assert.ok(completed.includes("[[raw/old-a.md|旧材料 1]]"), "unselected visible Raw link survives");
          assert.equal(sourceMarkers(completed).some(marker => marker.path === "raw/old-a.md"), true,
            "an omitted marker can be restored from authenticated target bytes");
        }
        if (scenario.markers === "retained") {
          assert.equal(completed.includes(originalMarker("raw/old-a.md")), false, "old marker formatting is removed and rebuilt");
          assert.equal(count(completed, "[[raw/old-a.md|"), 2, "completion appends another readable source link");
          assert.equal(sourceMarkers(completed).length, new Set([...scenario.old, ...scenario.evidence!]).size, "prior and current source revisions coexist without duplicates");
        }
      }

      const production = await runProductionScenario(path.join(root, scenario.id), scenario, before, candidate, completed);
      console.log(JSON.stringify({ scenario: scenario.id, directValidation, completion: scenario.rejection ?? "accepted",
        ...production, elapsedMs: Math.round(performance.now() - started) }));
    }
    await runPercentSourceWriteAndResume(path.join(root, "percent-resume"));
    assertPercentSourceRoundTrips();
    assert.equal(networkAttempts, 0);
    console.log(`PASS: ${SCENARIOS.length} characterization scenarios; elapsedMs=${Math.round(performance.now() - startedAt)}; networkAttempts=0.`);
    console.log("Boundary: prior sources survive only with server-authenticated expectedTarget baseline; adopted evidence contains this batch's sources only.");
    console.log("Boundary: multiple selected sources still require an explicit relation to current evidence; old provenance alone cannot select a current source.");
    console.log("Not verified: real Obsidian UI or Provider.");
  } finally {
    globalThis.fetch = originalFetch;
    restoreRequestUrl();
    await rm(root, { recursive: true, force: true });
  }
}

async function runShortSourceWriteAndResume(root: string, ambiguous = false): Promise<void> {
  const vault = path.join(root, "vault"), privateRoot = path.join(root, "private");
  const fixture = await nativeJournalFixture(vault);
  const ordinary = "材料/实验记录.md", current = "材料/校准记录.md", old = "旧材料/校准清单.md";
  const written = "wiki/实验记录.md", pending = "wiki/校准要点.md";
  const sourcePaths = [ordinary, current];
  const oldText = "# 校准清单\n\n历次设备校准需要保存原始读数。\n";
  const oldMarker = sourceMarker(old, sha256(oldText));
  const shortLink = "[[校准清单#历史记录|旧校准记录]]";
  const other = "材料/校准清单.md";
  const otherSource = ambiguous ? `[[${other}]]\n${sourceMarker(other, sha256(oldText))}\n` : "";
  const before = `# 校准要点\n\n## 操作\n\n保留设备编号。\n\n## 来源\n\n${shortLink}\n${oldMarker}\n${otherSource}`;
  const after = before.replace("保留设备编号。", "保留设备编号，并记录校准时间。");
  const config = emptyKnowledgeFolderBindings();
  Object.assign(config.roles.raw, { enabled: true, readPaths: ["材料", "旧材料"], writePath: "材料" });
  Object.assign(config.roles.wiki, { enabled: true, readPaths: ["wiki"], writePath: "wiki" });
  const release = registerKnowledgeFolderBindings(vault, () => config);
  let port: ProductionPiKnowledgeMaintenanceToolPort | undefined;
  let restarted: ProductionPiKnowledgeMaintenanceToolPort | undefined;
  try {
    const adapter = new ObsidianVaultDomainAdapter(fixture.app, VAULT_ID, vault);
    const domain = new VaultDomainService(adapter, { allowMissingParentDirectories: true });
    const writes: string[] = [];
    const createFile = adapter.createFile.bind(adapter), updateFile = adapter.updateFile.bind(adapter);
    adapter.createFile = async (...args) => { await createFile(...args); writes.push(args[0].relativePath); };
    adapter.updateFile = async (...args) => { await updateFile(...args); writes.push(args[0].relativePath); };
    const makePort = () => new ProductionPiKnowledgeMaintenanceToolPort({ vaultRootPath: vault, privateKnowledgeRootPath: privateRoot, vaultId: VAULT_ID, userId: "fixture", deviceId: "fixture", domainService: domain, dateKey: () => "2026-10-15" });
    port = makePort();
    await port.initialize();
    const input = {
      vaultId: VAULT_ID, conversationId: "short-source-resume", piSessionId: "short-source-resume", productRunId: "short-source-resume", toolCallId: "short-source-write", mode: "maintain" as const, request: "", sourcePaths,
      preferenceSnapshot: { profileVersion: "echoink-knowledge-preference-profile-v1" as const, state: "default" as const, revision: `sha256:${"a".repeat(64)}` }
    };
    const interruption = "synthetic interruption before the short-source page's write-ahead log";
    await fixture.write(ordinary, "# 实验记录\n\n实验记录需要标注负责人员。\n");
    await fixture.write(current, "# 校准记录\n\n设备校准完成后应记录校准时间。\n");
    await fixture.write(old, oldText);
    if (ambiguous) await fixture.write(other, oldText);
    await fixture.write(pending, before);
    if (!ambiguous) {
      const state = port.state, createWal = state.createWal.bind(state);
      state.createWal = async wal => {
        if (wal.actions.some(entry => entry.action.targetPath === pending)) {
          state.createWal = createWal;
          throw new Error(interruption);
        }
        return createWal(wal);
      };
    }
    const first = await executeStagedMaintenanceFixture(port, domain, { ...input, candidateActions: [
      { targetPath: written, content: "# 实验记录\n\n记录实验操作和人员分工。\n\n## 要点\n\n实验记录应标注负责人员。\n", expectedTarget: { kind: "missing" } },
      { targetPath: pending, content: after, expectedTarget: { kind: "file", contentRevision: `sha256:${sha256(before)}` } }
    ] }, [[ordinary], [current]]);
    assert.equal(first.status, "failed", first.message);
    assert.deepEqual(writes, [written], first.message);
    assert.equal(await readFile(path.join(vault, pending), "utf8"), before);
    const firstBytes = await readFile(path.join(vault, written), "utf8"), writesBeforeResume = writes.length;
    const [checkpoint] = await readPrivateMaintenanceRecords(privateRoot, { vaultId: VAULT_ID });
    const draft = checkpoint.p1?.drafts["page-1"];
    assert.ok(draft);
    console.log(`Short source initial write: ${first.message.split("\n")[0]}; record=${checkpoint.recordId}; draft=${sha256(draft.content)}; successful page writes=${writes.length}.`);
    const failureCopy = "未能核对《校准要点》的来源。已保存的内容会保留。";
    if (ambiguous) assert.equal(first.userReceipt?.text, failureCopy);
    else assert.ok(first.message.includes(interruption), first.message);
    assert.ok(draft.content.includes(`${shortLink}\n${oldMarker}`));
    assert.ok(draft.content.includes(`[[${current}|`));
    restarted = makePort();
    await restarted.initialize();
    const resumed = await restarted.execute({ ...input, toolCallId: "short-source-resume", p1: { stage: "resume" } });
    if (ambiguous) {
      assert.equal(resumed.status, "failed", resumed.message);
      assert.match(resumed.message, /^knowledge_candidate_source_mismatch:/u);
      assert.equal(resumed.userReceipt?.text, failureCopy);
      assert.equal(maintenanceFailureText(resumed.message, pending, true), "Could not verify the sources for 《校准要点》. Saved work is preserved.");
      assert.equal(await readFile(path.join(vault, pending), "utf8"), before);
      assert.deepEqual(writes, [written]);
      console.log("PASS: ambiguous short source is rejected before writing; write and resume name the affected page without prompting another retry.");
      return;
    }
    assert.equal(resumed.status, "completed", resumed.message);
    assert.equal(resumed.recordId, checkpoint.recordId);
    assert.equal(resumed.maintenanceResult?.status, "completed");
    assert.equal(await readFile(path.join(vault, pending), "utf8"), draft.content);
    assert.equal(await readFile(path.join(vault, written), "utf8"), firstBytes);
    assert.deepEqual(writes.slice(writesBeforeResume).filter(relative => relative === written || relative === pending), [pending]);
    const wal = (await restarted.state.listRecoverableWals(VAULT_ID)).find(wal => wal.actions.some(entry => entry.action.targetPath === pending));
    assert.equal(wal?.status, "completed");
    assert.equal(wal?.authorization.contract.toolCallId, draft.toolCallId);
    assert.equal(fixture.providerCalls(), 0);
    console.log(`PASS: short source resumed same batch and draft; record=${checkpoint.recordId}; draft=${sha256(draft.content)}; successful page rewrites=0.`);
  } finally {
    await restarted?.dispose();
    await port?.dispose();
    release();
  }
}

function sourceMarker(path: string, digest: string): string {
  return `<!-- echoink-source: ${JSON.stringify({ path, revision: `sha256:${digest}` })} -->`;
}

function assertShortSourceValidation(): void {
  const prior = "旧材料/校准清单.md", current = "材料/本次记录.md", sameName = "材料/校准清单.md";
  const oldHash = sha256(prior), currentHash = sha256(current), currentMarker = sourceMarker(current, currentHash);
  const oldMarker = sourceMarker(prior, oldHash), oldLink = "[[校准清单#历史记录|旧校准记录]]";
  const baselineContent = `# 合成知识页\n\n${oldLink}\n${oldMarker}`;
  const content = `${baselineContent}\n[[知识页的普通关联]]\n[[${current}]]\n${currentMarker}`;
  const input = { targetPath: TARGET, baselineContent, content, selectedSources: [{ relativePath: current, contentSha256: currentHash }] };
  const evidence = [{ relativePath: current, revision: `sha256:${currentHash}` }];
  for (const link of [oldLink, "[[校准清单.md]]", "[[校准清单|之前的资料]]", "[旧资料](校准清单.md#历史记录)"]) {
    const candidate = { ...input, baselineContent: baselineContent.replace(oldLink, link), content: content.replace(oldLink, link) };
    assert.deepEqual(validateKnowledgeMaintenanceCandidateSources(candidate), evidence);
    const completed = completeKnowledgeMaintenanceCandidateSources(candidate);
    assert.deepEqual(validateKnowledgeMaintenanceCandidateSources({ ...candidate, content: completed }), evidence);
    assert.ok(completed.includes(`[[${current}|原始材料]]`));
    assert.ok(completed.includes("[[知识页的普通关联]]"));
  }
  const sameNameMarker = sourceMarker(sameName, sha256(sameName));
  const mismatch = /knowledge_candidate_source_mismatch/u;
  for (const candidate of [
    { ...input, selectedSources: [...input.selectedSources, { relativePath: sameName, contentSha256: sha256(sameName) }] },
    { ...input, baselineContent: `${baselineContent}\n${sameNameMarker}` }
  ]) {
    assert.throws(() => validateKnowledgeMaintenanceCandidateSources(candidate), mismatch);
    assert.throws(() => completeKnowledgeMaintenanceCandidateSources(candidate), mismatch);
  }
  const fullPath = { ...input, content: content.replace(oldLink, `[[${prior}]]`), selectedSources: [...input.selectedSources, { relativePath: sameName, contentSha256: sha256(sameName) }] };
  assert.deepEqual(validateKnowledgeMaintenanceCandidateSources(fullPath), evidence);
  assert.deepEqual(validateKnowledgeMaintenanceCandidateSources({ ...fullPath, content: content.replace(oldLink, `[[../${prior}]]`) }), evidence);
  assert.throws(() => validateKnowledgeMaintenanceCandidateSources({ ...input, content: content.replace(oldLink, "[[错误目录/校准清单.md]]") }), mismatch);
  const outsiders = { ...input, content: `${content}\n[[未绑定/额外笔记.md]]\n${sourceMarker("未绑定/额外笔记.md", sha256("outside"))}` };
  assert.throws(() => validateKnowledgeMaintenanceCandidateSources(outsiders), mismatch);
  assert.throws(() => completeKnowledgeMaintenanceCandidateSources(outsiders), /来源不在本次范围/u);
  const changed = { ...input, content: content.replace(oldMarker, sourceMarker(prior, sha256("changed"))) };
  assert.throws(() => validateKnowledgeMaintenanceCandidateSources(changed), /knowledge_candidate_source_revision_mismatch/u);
  assert.throws(() => completeKnowledgeMaintenanceCandidateSources(changed), /旧来源标记已变化/u);
  const markerOnly = { ...input, baselineContent: baselineContent.replace(oldLink, "") };
  assert.throws(() => validateKnowledgeMaintenanceCandidateSources(markerOnly), mismatch);
  assert.throws(() => completeKnowledgeMaintenanceCandidateSources(markerOnly), /旧来源标记已变化/u);
  const literalName = "材料/校准%20清单.md", decodedName = "材料/校准 清单.md";
  for (const [selected, expected] of [[[literalName, decodedName], literalName], [[decodedName], decodedName]] as const) {
    const selectedSources = selected.map(relativePath => ({ relativePath, contentSha256: sha256(relativePath) }));
    const candidate = { targetPath: TARGET, selectedSources, content: `[[校准%20清单]]\n${sourceMarker(expected, sha256(expected))}` };
    assert.deepEqual(validateKnowledgeMaintenanceCandidateSources(candidate), [{ relativePath: expected, revision: `sha256:${sha256(expected)}` }]);
  }
  console.log("PASS: short source links, display aliases, anchors, direct and completed candidates; scope, same-name and revision checks remain enforced.");
}

function assertPercentSourceRoundTrips(): void {
  const literal = "raw/同名%20资料.md";
  const space = "raw/同名 资料.md";
  const binding = (relativePath: string) => ({ relativePath, contentSha256: sha256(relativePath) });
  const marker = (source: ReturnType<typeof binding>) => `<!-- echoink-source: ${JSON.stringify({ path: source.relativePath, revision: `sha256:${source.contentSha256}` })} -->`;
  const percent = binding(PERCENT_SOURCE);
  const unencoded = binding(space);
  const encoded = binding(literal);
  const base = { targetPath: TARGET, content: "# 合成知识页" };
  for (const { selectedSources, content, expected } of [
    { selectedSources: [percent], content: base.content, expected: [percent] },
    { selectedSources: [encoded, unencoded], content: `${base.content}\n[[${literal}|来源]]`, expected: [encoded] },
    { selectedSources: [unencoded], content: `${base.content}\n[来源](${literal})`, expected: [unencoded] }
  ]) {
    const input = { ...base, content, selectedSources };
    const completed = completeKnowledgeMaintenanceCandidateSources(input);
    assert.deepEqual(validateKnowledgeMaintenanceCandidateSources({ ...input, content: completed }), expected.map(source => ({ relativePath: source.relativePath, revision: `sha256:${source.contentSha256}` })));
  }
  for (const [code, input] of [
    ["knowledge_candidate_source_missing", { ...base, selectedSources: [percent], content: `${base.content}\n${marker(percent)}` }],
    ["knowledge_candidate_source_mismatch", { ...base, selectedSources: [percent, unencoded], content: `[[${space}]]\n${marker(unencoded)}\n${marker(percent)}` }]
  ] as const) {
    assert.throws(() => validateKnowledgeMaintenanceCandidateSources(input), (error: unknown) => {
      assert.ok(error instanceof Error);
      assert.ok(error.message.startsWith(`${code}:`));
      assert.ok(error.message.includes(PERCENT_SOURCE));
      assert.ok(!error.message.includes(space));
      assert.equal(maintenanceFailureText(error.message, TARGET), maintenanceFailureText(code, TARGET));
      return true;
    });
  }
}

async function runPercentSourceWriteAndResume(root: string): Promise<void> {
  const vault = path.join(root, "vault"), privateRoot = path.join(root, "private");
  const fixture = await nativeJournalFixture(vault);
  const ordinary = "raw/普通资料.md";
  const written = "wiki/先写入.md";
  const pending = "wiki/百分号知识页.md";
  const sourcePaths = [ordinary, PERCENT_SOURCE];
  await mkdir(path.join(vault, "wiki"), { recursive: true });
  await fixture.write(ordinary, "# 普通资料\n\n合成材料说明如何记录实验过程。\n");
  await fixture.write(PERCENT_SOURCE, "# 百分号资料\n\n合成材料说明如何核对实验结论。\n");
  const adapter = new ObsidianVaultDomainAdapter(fixture.app, VAULT_ID, vault);
  const domain = new VaultDomainService(adapter, { allowMissingParentDirectories: true });
  const writes: string[] = [];
  const createFile = adapter.createFile.bind(adapter);
  adapter.createFile = async (...args) => { await createFile(...args); writes.push(args[0].relativePath); };
  const port = new ProductionPiKnowledgeMaintenanceToolPort({ vaultRootPath: vault, privateKnowledgeRootPath: privateRoot, vaultId: VAULT_ID, userId: "fixture", deviceId: "fixture", domainService: domain, dateKey: () => "2026-10-15" });
  await port.initialize();
  const interruption = "synthetic interruption before the second page's write-ahead log";
  const createWal = port.state.createWal.bind(port.state);
  port.state.createWal = async wal => {
    if (wal.actions.some(entry => entry.action.targetPath === pending)) {
      port.state.createWal = createWal;
      throw new Error(interruption);
    }
    return createWal(wal);
  };
  const input = {
    vaultId: VAULT_ID, conversationId: "percent-resume", piSessionId: "percent-resume", productRunId: "percent-resume", toolCallId: "percent-write", mode: "maintain" as const, request: "", sourcePaths,
    preferenceSnapshot: { profileVersion: "echoink-knowledge-preference-profile-v1" as const, state: "default" as const, revision: `sha256:${"a".repeat(64)}` }
  };
  const actions = [
    { targetPath: written, content: "# 先写入\n\n记录实验的操作过程。\n\n## 要点\n\n先明确记录的范围。\n" },
    { targetPath: pending, content: "# 百分号知识页\n\n核对实验的结论与过程。\n\n## 要点\n\n回看记录并检验结论。\n" }
  ].map(action => ({ ...action, expectedTarget: { kind: "missing" as const } }));
  const first = await executeStagedMaintenanceFixture(port, domain, { ...input, candidateActions: actions }, [[ordinary], sourcePaths]);
  assert.equal(first.status, "failed", first.message);
  assert.ok(first.message.includes(interruption), first.message);
  assert.deepEqual(writes, [written]);
  await assert.rejects(readFile(path.join(vault, pending)), { code: "ENOENT" });
  const firstBytes = await readFile(path.join(vault, written), "utf8");
  const [checkpoint] = await readPrivateMaintenanceRecords(privateRoot, { vaultId: VAULT_ID });
  const draft = checkpoint.p1?.drafts["page-1"];
  assert.ok(draft);
  assert.deepEqual(new Set(sourceMarkers(draft.content).map(marker => marker.path)), new Set(sourcePaths));

  const resumed = await port.execute({ ...input, toolCallId: "percent-resume", p1: { stage: "resume" } });
  assert.equal(resumed.status, "completed", resumed.message);
  assert.equal(resumed.maintenanceResult?.status, "completed");
  const readback = await readFile(path.join(vault, pending), "utf8");
  assert.equal(readback, draft.content);
  assert.ok(readback.includes(`[[${PERCENT_SOURCE}|`));
  assert.equal(await readFile(path.join(vault, written), "utf8"), firstBytes);
  const wals = (await port.state.listRecoverableWals(VAULT_ID)).filter(wal => wal.actions.some(entry => entry.action.targetPath === pending || entry.action.targetPath === written));
  assert.equal(wals.length, 2);
  assert.equal(wals.find(wal => wal.actions[0].action.targetPath === pending)?.authorization.contract.toolCallId, draft.toolCallId);
  assert.ok(wals.every(wal => wal.status === "completed" && wal.actions[0].status === "completed"));
  assert.deepEqual(writes.filter(relative => relative === written || relative === pending), [written, pending]);
  assert.equal(fixture.providerCalls(), 0);
  console.log("PASS: percent source write and resume reused the persisted draft and did not rewrite the committed page.");
}

async function runProductionScenario(root: string, scenario: Scenario, before: string, candidate: string, _completed?: string) {
  const vault = path.join(root, "vault"), privateRoot = path.join(root, "private");
  const fixture = await nativeJournalFixture(vault);
  for (const [relative, content] of Object.entries(RAW)) await fixture.write(relative, content);
  await fixture.write(TARGET, before); await fixture.write("wiki/Agent.md", "---\naliases: [智能体]\n---\n# Agent\n");
  const adapter = new ObsidianVaultDomainAdapter(fixture.app, VAULT_ID, vault);
  const events: string[] = [], writes: string[] = [];
  const updateFile = adapter.updateFile.bind(adapter), createFile = adapter.createFile.bind(adapter);
  adapter.updateFile = async (...args) => { await updateFile(...args); writes.push(args[0].relativePath); events.push(`write:${args[0].relativePath}`); };
  adapter.createFile = async (...args) => { await createFile(...args); writes.push(args[0].relativePath); events.push(`write:${args[0].relativePath}`); };
  const domain = new VaultDomainService(adapter, { allowMissingParentDirectories: true });
  let sequence = 0;
  const port = new ProductionPiKnowledgeMaintenanceToolPort({ vaultRootPath: vault, privateKnowledgeRootPath: privateRoot, vaultId: VAULT_ID, userId: "fixture", deviceId: "fixture", domainService: domain,
    dateKey: () => "2026-10-15", createPreviewId: () => `preview-${scenario.id}-${++sequence}`, faultInjector: point => { events.push(point); } });
  await port.initialize();
  const createWal = port.state.createWal.bind(port.state);
  port.state.createWal = async wal => { const saved = await createWal(wal); events.push(wal.terminalRecord ? "terminal-only-wal" : "knowledge-wal"); return saved; };
  // Legacy prose alone could not disambiguate multiple current sources. The new
  // plan must declare that exact relation before a write can be authorized.
  const pageSources = scenario.rejection ? [] : scenario.evidence!;
  const result = await executeStagedMaintenanceFixture(port, domain, {
    vaultId: VAULT_ID, conversationId: "fixture-conversation", piSessionId: "fixture-session", productRunId: scenario.id, toolCallId: "maintain", mode: "maintain", request: "", sourcePaths: [...scenario.selected],
    preferenceSnapshot: { profileVersion: "echoink-knowledge-preference-profile-v1", state: "default", revision: `sha256:${"a".repeat(64)}` },
    candidateActions: [{ targetPath: TARGET, content: candidate, expectedTarget: { kind: "file", contentRevision: `sha256:${sha256(before)}` } }]
  }, [pageSources]);
  const afterBytes = await readFile(path.join(vault, TARGET)), wals = await port.state.listRecoverableWals(VAULT_ID);
  const knowledgeWals = wals.filter(wal => wal.actions.some(entry => entry.action.purpose === "knowledge"));
  const terminalWals = wals.filter(wal => wal.terminalRecord);
  const records = await readPrivateMaintenanceRecords(privateRoot, { vaultId: VAULT_ID });
  assert.equal(records.length, 1); const record = records[0];
  if (scenario.rejection) {
    assert.equal(result.status, "failed", result.message); assert.equal(result.errorCode, "proposal_invalid");
    assert.match(result.message, /来源|清单/u, "ambiguous current-source mapping is rejected at plan stage");
    assert.ok(afterBytes.equals(Buffer.from(before)), "rejected page stays byte exact"); assert.deepEqual(writes, []); assert.equal(wals.length, 0, "invalid source mapping cannot reach a write WAL");
    assert.equal(record.p1?.phase, "plan"); assert.equal(record.sources.some(source => source.status === "processed"), false);
  } else {
    assert.equal(result.status, "completed", result.message); assert.equal(result.maintenanceResult?.status, "completed");
    assert.equal(frontmatter(afterBytes.toString("utf8")), frontmatter(before));
    const withoutSources = (markdown: string) => {
      const sources = createMaintenanceSectionSnapshot(markdown).regions.find(region => region.kind === "sources");
      assert.ok(sources, "the fixture and output have an independently managed source region");
      return markdown.slice(0, sources.start) + markdown.slice(sources.end);
    };
    assert.equal(undoConceptLink(withoutSources(afterBytes.toString("utf8"))), withoutSources(before), "only the requested concept link and the independent source region may change; all other paragraphs/whitespace are byte exact");
    assert.ok(afterBytes.includes(Buffer.from(AGENT_LINK)), "requested concept patch is persisted");
    assert.deepEqual(validationOutcome(afterBytes.toString("utf8"), scenario.selected, before), { evidence: scenario.evidence });
    assert.deepEqual(writes.filter(relative => relative.startsWith("wiki/")), [TARGET, "wiki/合成回归索引.md"], "P2 adds one managed domain map after the content page");
    assert.equal(knowledgeWals.length, 2, "content and managed map both have ordinary WAL/readback"); assert.equal(terminalWals.length, 0, "P1 settles the existing parent record instead of creating duplicate terminal WAL records");
    assert.equal(knowledgeWals[0].status, "completed"); assert.equal(knowledgeWals[0].actions[0].status, "completed");
    assert.ok(events.indexOf("knowledge-wal") < events.indexOf("after-wal-before-first-write")); assert.ok(events.indexOf("after-wal-before-first-write") < events.indexOf(`write:${TARGET}`));
    assert.deepEqual(result.producedPaths, [TARGET]); assert.deepEqual([...result.processedSourcePaths ?? []].sort(), [...scenario.selected].sort());
    assert.deepEqual(record.sources.filter(source => source.status === "processed").map(source => ({ path: source.path, evidencePaths: source.evidencePaths })).sort((a, b) => a.path.localeCompare(b.path)),
      scenario.selected.map(relative => ({ path: relative, evidencePaths: scenario.evidence?.includes(relative) ? [TARGET] : [] })).sort((a, b) => a.path.localeCompare(b.path)));
  }
  for (const [relative, content] of Object.entries(RAW)) {
    const actual = await readFile(path.join(vault, relative), "utf8");
    if (scenario.rejection || !scenario.selected.includes(relative as RawPath)) assert.equal(actual, content);
    else assert.equal(canonicalRawMarkdownForDigest(actual), canonicalRawMarkdownForDigest(content), "selected source body is immutable while controlled metadata may be added");
  }
  assert.equal(await readFile(path.join(vault, "wiki/Agent.md"), "utf8"), "---\naliases: [智能体]\n---\n# Agent\n"); assert.equal(fixture.providerCalls(), 0);
  return { productionStatus: result.status, resultStatus: result.maintenanceResult?.status, errorCode: result.errorCode ?? null, formalWrites: writes.length, targetByteIdentical: afterBytes.equals(Buffer.from(before)), knowledgeWals: knowledgeWals.length, terminalOnlyWals: terminalWals.length, persistedMachineSources: sourceMarkers(afterBytes.toString("utf8")).map(marker => marker.path), processedSources: result.processedSourcePaths ?? [] };
}

function originalNote(sources: readonly RawPath[]): string {
  return "---\naliases: [人工智能]\nstatus: established\n---\n# AI\n\n智能体会调用工具。\n\n## 来源\n"
    + sources.map((relative, index) => `[[${relative}|旧材料 ${index + 1}]]\n${originalMarker(relative)}\n`).join("");
}

function originalMarker(relative: RawPath): string {
  return `<!-- echoink-source: { "revision": "sha256:${digest(relative)}", "path": "${relative}" } -->`;
}

function candidateNote(scenario: Scenario, before: string): string {
  let candidate = before.replace("智能体", AGENT_LINK);
  if (scenario.markers !== "retained") candidate = candidate.replace(/^<!-- echoink-source:[^\n]*-->\n/gmu, "");
  if (scenario.markers === "all-evidence-omitted") candidate = candidate.replace(/^\[\[raw\/[^\n]*\]\]\n/gmu, "");
  if (scenario.markers === "retained") assert.equal(undoConceptLink(candidate), before, "candidate itself only adds the concept link");
  return candidate;
}

function bindings(paths: readonly RawPath[]) { return paths.map(relativePath => ({ relativePath, contentSha256: digest(relativePath) })); }
function digest(relative: RawPath): string { return rawDigestFingerprint(relative, Buffer.from(RAW[relative])).split(":").at(-1)!; }
function sha256(content: string): string { return createHash("sha256").update(content).digest("hex"); }
function undoConceptLink(content: string): string { return content.replace(AGENT_LINK, "智能体"); }
function frontmatter(content: string): string { return content.match(/^---\n[\s\S]*?\n---\n/u)?.[0] ?? ""; }
function count(content: string, needle: string): number { return content.split(needle).length - 1; }
function sourceMarkers(content: string): { path: string; revision: string }[] {
  return [...content.matchAll(/<!--\s*echoink-source\s*:\s*(\{[^\r\n]*\})\s*-->/gu)].map(match => JSON.parse(match[1]));
}
function validationOutcome(content: string, selected: readonly RawPath[], baselineContent?: string): { evidence: readonly string[] } | { error: string } {
  try { return { evidence: validateKnowledgeMaintenanceCandidateSources({ targetPath: TARGET, content, selectedSources: bindings(selected), baselineContent }).map(source => source.relativePath) }; }
  catch (error) { return { error: error instanceof Error ? error.message : String(error) }; }
}
