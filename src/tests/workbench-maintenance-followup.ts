import { knowledgeMaintenanceBatchPrompt } from "../knowledge-base/initializer";
import { createObsidianWorkspaceService } from "../workspace/service";
import { createDesktopWorkspacePathGuard } from "../workspace/desktop-safety";
import { fixtureKnowledgeUnit } from "./maintenance-staged-fixture";
import { createMaintenanceSectionSnapshot } from "../knowledge-base/maintenance-section-patch";
import assert from "node:assert/strict";
import * as fs from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";
import { createServer } from "node:http";
import { CURRENT_SESSION_VERSION, SessionManager, VERSION } from "@earendil-works/pi-coding-agent";
import { FileConversationCatalog } from "../harness/pi-native/file-conversation-catalog";
import { FileProductRunStore } from "../harness/pi-native/file-product-run-store";
import { FileApprovalTicketStore } from "../harness/pi-native/tool-authorization";
import { FileDomainReceiptStore } from "../harness/pi-native/domain-receipt-store";
import { PersonalMemoryRepository } from "../harness/memory/personal-memory-repository";
import { FileKnowledgeUsageStore } from "../knowledge-base/usage";
import { devicePiCanonicalStoreRoots } from "../harness/pi/pi-store-layout";
import { createPiProductionRuntimeBundle } from "../plugin/pi-production-runtime-composition";
import { prepareTaskResumeSafety } from "../plugin/task-resume-safety";
import { DEFAULT_SETTINGS, createApiProviderConfig } from "../settings/settings";
import { emptyKnowledgeFolderBindings, registerKnowledgeFolderBindings, registerKnowledgePrivateRoot } from "../knowledge-base/root-paths";
import { persistPiActiveLeaf, inspectPiSessionJsonl } from "../harness/pi-native/pi-session-durability";
import { diskApp } from "./workbench-maintenance-chain";
import type { PiChatSubmitRequest } from "../harness/pi-native/contracts";
import { maintenanceVisibleCopyIsSafe } from "../knowledge-base/maintenance-user-copy";
import { privateMaintenanceSourceScope, readPrivateMaintenanceRecords } from "../plugin/pi-knowledge-maintenance-production";
import { armTurnWatchdog, clearTurnWatchdog, stopTurn, type CodexTurnLifecycleHost } from "../ui/codex-view/turn-lifecycle";

const source = "raw/articles/星系专题.md";
const other = "raw/articles/第二范围.md";
const third = "raw/articles/第三来源.md";
const markdownSource = "raw/articles/扩展名资料.markdown";
const wiki = "知识库（wiki）/维护成果.md";
const confirmation = "都按你推荐的去做";
const checklistContinuation = "/maintain 继续当前这批14篇来源的原维护清单，从已经写好7/12页的进度继续，不重写成功页。请先使用user_question问我是否继续，收到继续后完成剩余页面和地图收尾。";

/** The actual production runtime, durable session, security and maintenance service. */
export async function runWorkbenchMaintenanceFollowupTests(root: string): Promise<void> {
  await fs.mkdir(root, { recursive: true });
  const report: object[] = [];
  for (const diaryEnabled of [true, false]) await scenario(`dual-bound-diary-${diaryEnabled ? "writable" : "read-only"}`, async f => {
    const diary = "00-日记库/合成日记.md";
    const original = "---\n提炼状态: 未提炼\n---\n# 日记\n合成的观测记录具有可追溯的实验依据。\n";
    await f.useDiaryOrganizer(diaryEnabled);
    await f.write(diary, original);
    const batch = { mode: "batch", sourcePaths: [diary] } as const;
    const request = knowledgeMaintenanceBatchPrompt({ sourcePaths: [diary], batchIndex: 0, expectedBatches: 1, origin: "workbench" });
    assert.deepEqual((await privateMaintenanceSourceScope(f.vault)).sourcePaths, [diary]);
    if (!diaryEnabled) {
      const denied = await f.runScripted(request, { maintenanceScope: batch }, (_body, tool, call) => call === 0
        ? tool("note_update", { relativePath: diary, expectedVersion: "missing", content: "must never write" })
        : call === 1 ? tool("knowledge_maintain", { stage: "plan", writingPlan: [{ targetPath: diary, sourcePaths: [diary] }] }) : undefined);
      assert.equal(denied.terminalState, "failed");
      assert.match(String(denied.error), /agent_capability_module_disabled:journal/u);
      assert.equal(await fs.readFile(path.join(f.vault, diary), "utf8"), original);
    }
    const completed = await f.run(request, { maintenanceScope: batch }, diary, "diary");
    assert.equal(completed.result.terminalState, "completed");
    assert.equal(completed.tool.isError, false);
    assert.match(await f.wiki(), /合成日记/u);
    const after = await fs.readFile(path.join(f.vault, diary), "utf8");
    if (diaryEnabled) assert.match(after, /已提炼/u);
    else assert.equal(after, original);
    await f.reopen();
    assert.deepEqual((await privateMaintenanceSourceScope(f.vault)).sourcePaths, []);
    const records = await readPrivateMaintenanceRecords(path.join(f.vault, ".obsidian/plugins/echoink/pi-agent-product-v1/knowledge"));
    assert.ok(records.some(record => record.sources.some(item => item.path === diary && item.status === "processed" && item.evidencePaths.includes(wiki))));
  }, true);
  await scenario("large-source-segments-survive-reopen-and-bound-provider-context", async f => {
    const large = "raw/articles/合成大文件.md";
    const line = "这段合成观测记录只用于检验长文的读取和拆解范围。";
    const content = Array.from({ length: 2000 }, (_, i) => `${line} PORTION_${i.toString().padStart(4, "0")} ${line}\n`).join("");
    const sourceRevision = `sha256:${createHash("sha256").update(content).digest("hex")}`;
    await f.write(large, content);
    const scope = { mode: "batch", sourcePaths: [large] } as const;
    const quote = content.split("\n")[0];
    const unit = { ...fixtureKnowledgeUnit("large-unit", large, content, "维护成果"), evidence: [{ sourcePath: large, sourceRevision, quote }] };
    const request = knowledgeMaintenanceBatchPrompt({ sourcePaths: [large], batchIndex: 0, expectedBatches: 1, origin: "workbench" });
    let nextOffset = 0, chunks = 0;
    const providerBytes: number[] = [];
    const read = (tool: ScriptTool) => tool("note_read", { relativePath: large, offset: nextOffset, expectedContentRevision: sourceRevision });
    const decompose = (body: ScriptBody, tool: ScriptTool) => {
      const snapshot = JSON.parse(lastToolText(body)).snapshot;
      const { start, end, nextOffset: next } = snapshot.segment;
      assert.equal(start, nextOffset);
      nextOffset = next ?? content.length;
      chunks++;
      const visibleRaw = body.messages.filter(message => message.role === "tool" && (String(message.content).match(/PORTION_/gu)?.length ?? 0) > 1);
      assert.equal(visibleRaw.length, 1, "checkpointed source bodies are removed from later provider requests");
      providerBytes.push(Buffer.byteLength(JSON.stringify(body.messages)));
      return tool("knowledge_maintain", { stage: "decompose", decompositions: [{ sourcePath: large, summary: "合成观测与范围校验",
        units: start === 0 ? [unit] : [], segment: { start, end, sourceRevision }, complete: next === undefined }] });
    };
    await f.runScripted(request, { maintenanceScope: scope }, (body, tool, call) =>
      call === 0 ? read(tool) : call === 1 ? decompose(body, tool) : undefined);
    assert.ok(nextOffset > 0 && nextOffset < content.length);
    await f.compactBeforeReopen();
    await f.reopen();
    const before = await f.wiki();
    const intro = createMaintenanceSectionSnapshot(before).regions.find(region => region.kind === "introduction")!;
    const result = await f.runScripted("继续整理", {}, (body, tool, call) => {
      if (call === 0) return tool("knowledge_maintain", { stage: "inspect", view: "units" });
      const last = lastToolText(body);
      if (last.includes('"snapshot"') && last.includes('"segment"')) return decompose(body, tool);
      if (nextOffset < content.length) return read(tool);
      if (last.includes('"phase":"plan"')) return tool("note_read", { relativePath: wiki });
      if (last.includes('"snapshot"') && !last.includes('"stage":"sections"')) return tool("knowledge_maintain", { stage: "plan",
        writingPlan: [{ id: "large", targetPath: wiki, sourcePaths: [large], expectedTarget: { kind: "file",
          contentRevision: `sha256:${createHash("sha256").update(before).digest("hex")}` },
        knowledge: { unitIds: [unit.id], decision: { kind: "same_point", reason: "同一主题", candidatePath: wiki } } }] });
      if (last.includes('"phase":"write"')) return tool("knowledge_maintain", { stage: "sections", targetPath: wiki });
      if (last.includes('"stage":"sections"')) return tool("knowledge_maintain", { stage: "write", pageId: "large",
        sectionPatches: [{ regionId: intro.id, operation: "replace", content: "来自完整长文的观测知识。\n\n" }] });
      return undefined;
    });
    assert.equal(result.terminalState, "completed");
    assert.ok(chunks >= 10);
    assert.ok(Buffer.byteLength(content) >= 300_000);
    assert.match(await f.wiki(), /来自完整长文的观测知识/u);
    assert.match(await fs.readFile(path.join(f.vault, large), "utf8"), /提炼到:/u);
    const run = await f.productRuns.read(result.productRunId);
    assert.deepEqual(run?.maintenance?.processedSourcePaths, [large]);
    const compactedRequests = f.bodies.filter(body => body.messages.some((message: { role: string; content: unknown }) =>
      message.role === "tool" && String(message.content).includes("本段拆解已保存")));
    assert.ok(compactedRequests.length);
    for (const body of compactedRequests) {
      const callIds = new Set(body.messages.flatMap((message: { tool_calls?: { id: string }[] }) => message.tool_calls?.map(call => call.id) ?? []));
      for (const message of body.messages.filter((item: { role: string }) => item.role === "tool")) {
        assert.ok(callIds.has(message.tool_call_id));
        assert.ok(typeof message.content === "string" && message.content.trim());
      }
    }
    console.log(JSON.stringify({ scenario: "large-source", sourceBytes: Buffer.byteLength(content), chunks, providerRequestMessagesPeakBytes: Math.max(...providerBytes) }));
  });
  await scenario("skip-from-conversation-keeps-selected-source-pending", async f => {
    const paths = [source, other];
    const support = await fs.readFile(path.join(f.vault, source), "utf8");
    const original = await fs.readFile(path.join(f.vault, other), "utf8");
    const before = await f.wiki();
    const unit = fixtureKnowledgeUnit("skip-remaining", source, support, "维护成果");
    await f.runScripted("/maintain 原批", { maintenanceScope: { mode: "batch", sourcePaths: paths } }, (body, tool, call) => {
      if (call === 0) return tool("note_read", { relativePath: source });
      if (call === 1) return tool("knowledge_maintain", { stage: "decompose", decompositions: [{ sourcePath: source, summary: "可读资料", units: [unit] }] });
      return undefined;
    });
    const moved = path.join(f.vault, "暂时不可用.md");
    await fs.rename(path.join(f.vault, other), moved);
    const skipped = await f.runScripted(`跳过 \`${other}\``, {}, (body, tool, call) => {
      if (call === 0) return tool("note_read", { relativePath: other });
      if (call === 1) return tool("knowledge_maintain", { stage: "skip", skip: { sourcePath: other, reason: "读取失败" } });
      if (call === 2) return tool("note_read", { relativePath: wiki });
      if (call === 3) return tool("knowledge_maintain", { stage: "plan", writingPlan: [{
        id: "kept", targetPath: wiki, sourcePaths: [source], expectedTarget: { kind: "file", contentRevision: `sha256:${createHash("sha256").update(before).digest("hex")}` },
        knowledge: { unitIds: [unit.id], decision: { kind: "same_point", reason: "同一主题", candidatePath: wiki } }
      }] });
      if (call === 4) return tool("knowledge_maintain", { stage: "sections", targetPath: wiki });
      if (call === 5) return tool("knowledge_maintain", { stage: "write", pageId: "kept", sectionPatches: [{ regionId: createMaintenanceSectionSnapshot(before).regions.find(region => region.kind === "introduction")!.id, operation: "replace", content: "可读资料整理结果。\n\n" }] });
      return undefined;
    });
    await fs.rename(moved, path.join(f.vault, other));
    assert.equal(skipped.terminalState, "completed");
    const outcome = (await f.productRuns.read(skipped.productRunId))?.maintenance;
    assert.deepEqual(outcome?.processedSourcePaths, [source]);
    assert.deepEqual(outcome?.pendingSourcePaths, [other]);
    assert.equal(await fs.readFile(path.join(f.vault, other), "utf8"), original);
    const recent = (await f.branchEntries()).filter(entry => entry.type === "message" && entry.message.role === "toolResult" && entry.message.toolName === "knowledge_maintain").at(-1);
    assert.match(JSON.stringify(recent), /已整理 1 篇，跳过 1 篇：读取失败/u);
  });
  await scenario("new-conversation-reorganizes-sources-after-removing-large-note", async f => {
    await f.write(other, "旧版本读不完的原文".repeat(4000));
    const paths = [source, other];
    const unit = fixtureKnowledgeUnit("old-checkpoint", source, await fs.readFile(path.join(f.vault, source), "utf8"), "维护成果");
    await f.runScripted("/maintain 旧批只拆解", { maintenanceScope: { mode: "batch", sourcePaths: paths } }, (_body, tool, call) => {
      if (call === 0) return tool("note_read", { relativePath: source });
      if (call === 1) return tool("knowledge_maintain", { stage: "decompose", decompositions: [{ sourcePath: source, summary: "旧批检查点", units: [unit] }] });
      return undefined;
    });
    await fs.rename(path.join(f.vault, other), path.join(f.vault, "移出后.md"));
    await f.createConversation("fresh-after-move");
    const fresh = await f.run("/maintain 整理剩余资料", { conversationId: "fresh-after-move", maintenanceScope: { mode: "batch", sourcePaths: [source] } }, source);
    assert.equal(fresh.result.terminalState, "completed");
    assert.deepEqual((await f.productRuns.read(fresh.result.productRunId))?.maintenance?.processedSourcePaths, [source]);
  });
  await scenario("short-batch-still-reads-each-of-twenty-sources-once", async f => {
    const paths = Array.from({ length: 20 }, (_, index) => `raw/articles/短笔记-${index}.md`);
    for (const [index, relative] of paths.entries()) await f.write(relative, `# 短篇${index}\n短篇合成观测记录${index}。\n`);
    const result = await f.run(knowledgeMaintenanceBatchPrompt({ sourcePaths: paths, batchIndex: 0, expectedBatches: 1, origin: "workbench" }),
      { maintenanceScope: { mode: "batch", sourcePaths: paths } }, paths);
    assert.equal(result.result.terminalState, "completed");
    assert.deepEqual((await f.productRuns.read(result.result.productRunId))?.maintenance?.processedSourcePaths, paths);
    const reads = (await f.branchEntries()).flatMap(entry => entry.type === "message" && entry.message.role === "assistant"
      ? entry.message.content.filter(part => part.type === "toolCall" && part.name === "note_read") : []);
    assert.equal(reads.length, 21, "one read per source plus the existing Wiki target");
  });
  await scenario("two-short-sources-share-the-model-id-and-write-in-one-turn", async f => {
    const paths = [source, other];
    const before = await f.wiki();
    const units = await Promise.all(paths.map(async relative =>
      fixtureKnowledgeUnit("s01_u1", relative, await fs.readFile(path.join(f.vault, relative), "utf8"), "维护成果")));
    const result = await f.runScripted("/maintain 整理两份短文", { maintenanceScope: { mode: "batch", sourcePaths: paths } }, (body, tool, call) => {
      if (call < 2) return tool("note_read", { relativePath: paths[call] });
      if (call === 2) return tool("knowledge_maintain", { stage: "decompose", decompositions: paths.map((relative, index) => ({
        sourcePath: relative, summary: "校准摘要", units: [units[index]]
      })) });
      if (call === 3) {
        const receipt = JSON.parse(lastToolText(body).split("\n")[1]);
        assert.deepEqual(receipt.inspection.items.filter((item: { sourcePath?: string }) => item.sourcePath).map((item: { unitId: string }) => item.unitId),
          ["s01_u1", "s01_u1-2"]);
        return tool("note_read", { relativePath: wiki });
      }
      if (call === 4) return tool("knowledge_maintain", { stage: "plan", writingPlan: [{ id: "both", targetPath: wiki, sourcePaths: paths,
        expectedTarget: { kind: "file", contentRevision: `sha256:${createHash("sha256").update(before).digest("hex")}` },
        knowledge: { unitIds: ["s01_u1", "s01_u1-2"], decision: { kind: "same_point", reason: "核对两份资料", candidatePath: wiki } } }] });
      if (call === 5) return tool("knowledge_maintain", { stage: "sections", targetPath: wiki });
      if (call === 6) return tool("knowledge_maintain", { stage: "write", pageId: "both", sectionPatches: [{
        regionId: createMaintenanceSectionSnapshot(before).regions.find(region => region.kind === "introduction")!.id, operation: "replace", content: "两份资料已核对。\n\n"
      }] });
      return undefined;
    });
    assert.equal(result.terminalState, "completed");
    assert.deepEqual((await f.productRuns.read(result.productRunId))?.maintenance?.processedSourcePaths, paths);
    assert.equal((await f.branchEntries()).some(entry => entry.type === "message" && entry.message.role === "toolResult"
      && entry.message.toolName === "knowledge_maintain" && entry.message.isError), false);
  });
  await scenario("provider-protocol-failure-does-not-report-an-earlier-tool-error", async f => {
    const raw = await fs.readFile(path.join(f.vault, source), "utf8");
    const unit = fixtureKnowledgeUnit("s01_u1", source, raw, "维护成果");
    const result = await f.runScripted("/maintain 核对模型报错", { maintenanceScope: { mode: "batch", sourcePaths: [source] } }, (_body, tool, call) => {
      if (call === 0) return tool("note_read", { relativePath: source });
      if (call === 1 || call === 2) return tool("knowledge_maintain", { stage: "decompose", decompositions: [{ sourcePath: source,
        summary: "合成摘要", units: [call === 2 ? unit : { ...unit, evidence: [{ ...unit.evidence[0], quote: "虚构引用" }] }] }] });
      const malformed = tool("knowledge_maintain", { stage: "plan" });
      malformed.function.arguments = '{"stage":"plan",';
      return malformed;
    });
    assert.equal(result.terminalState, "failed");
    assert.match(result.error ?? "", /^provider_protocol_failed\n.*provider_tool_arguments_json_invalid/su);
    assert.doesNotMatch(result.error ?? "", /维护工具未执行|虚构引用/u);
  });
  await scenario("r-da4ae1-partial-new-conversation-guard", async f => {
    await f.write(source, "---\n<% synthetic_template %>\n---\n# 星系专题\n星系专题记录可追溯的观测资料。\n");
    const settled = await f.run("/maintain 原批", { maintenanceScope: { mode: "batch", sourcePaths: [source] } }, source);
    assert.equal(settled.tool?.isError, false, settled.tool?.content);
    assert.match(settled.tool?.content ?? "", /部分来源属性无法安全回写/u);
    await f.createConversation("new-retry-conversation");
    const requests = f.bodies.length;
    await assert.rejects(f.preflight("/maintain 重试已保存成果", { conversationId: "new-retry-conversation", maintenanceScope: { mode: "batch", sourcePaths: [source] } }), /回到原整理任务/u);
    await assert.rejects(f.preflight("/maintain 混合旧来源与新来源", { maintenanceScope: { mode: "batch", sourcePaths: [source, other] } }), /单独重试/u);
    assert.equal(f.bodies.length, requests, "cross-conversation and mixed retries fail before any provider request");
  });
  await scenario("r-da4ae1-queued-supplied-scope-preacceptance", async f => {
    await f.run("/maintain 原批", { maintenanceScope: { mode: "batch", sourcePaths: [source] } }, source, "plan");
    const before = await f.branchEntries();
    const providerCount = f.bodies.length;
    await assert.rejects(f.preflight("/maintain 后续批次", { maintenanceScope: { mode: "batch", sourcePaths: [other] } }), /原批整理尚未结束/u);
    assert.equal(f.bodies.length, providerCount, "a rejected queued batch never reaches the provider");
    const after = await f.branchEntries();
    assert.deepEqual(after.filter(entry => entry.type === "message" && entry.message.role === "user").map(entry => entry.id),
      before.filter(entry => entry.type === "message" && entry.message.role === "user").map(entry => entry.id), "rejection precedes durable user entry acceptance");
    const resumed = await f.run("继续", {}, source, "resume");
    assert.equal(resumed.tool?.isError, false, resumed.tool?.content);
  });
  for (const genericResume of [false, true]) await scenario(`r-da4ae1-legacy-second-batch-${genericResume ? "generic-resume" : "confirmation"}`, async f => {
    const first = await f.run(knowledgeMaintenanceBatchPrompt({ sourcePaths: [source], batchIndex: 0, expectedBatches: 2 }), { maintenanceScope: { mode: "batch", sourcePaths: [source] } }, source, "plan");
    let interrupted: Awaited<ReturnType<typeof f.interruptConfirmation>> | undefined;
    await f.withLegacyScopeBehavior(async () => {
      await f.run(knowledgeMaintenanceBatchPrompt({ sourcePaths: [other], batchIndex: 1, expectedBatches: 2 }), { maintenanceScope: { mode: "batch", sourcePaths: [other] } });
      if (genericResume) interrupted = await f.interruptConfirmation();
    });
    await f.reopen();
    let resumeContext: PiChatSubmitRequest["resumeContext"];
    if (interrupted) {
      const safety = await prepareTaskResumeSafety({ catalog: f.catalog, productRuns: f.productRuns, receipts: f.receipts, approvals: f.approvals,
        vaultRootPath: f.vault, conversationId: "followup", interruptedRunId: interrupted.productRunId });
      assert.deepEqual(safety.maintenanceContext?.scope.mode === "batch" ? safety.maintenanceContext.scope.sourcePaths : [], [other], "legacy recovery and saved scope both name the wrong newer batch");
      resumeContext = { safety, interruption: interrupted.interruption! };
    }
    const searches = f.rawQueries.length;
    const followed = await f.run(genericResume ? "请带着本任务已有上下文继续，先核对已经完成的内容和未完成步骤。" : "继续", resumeContext ? { resumeContext } : {}, source, "resume");
    assert.equal(followed.tool?.isError, false, followed.tool?.content);
    assert.equal(f.rawQueries.length, searches);
    assert.equal(followed.result.piSessionId, first.result.piSessionId);
    assert.deepEqual((await f.productRuns.read(followed.result.productRunId))?.maintenance?.processedSourcePaths, [source]);
    assert.doesNotMatch(await f.wiki(), /第二范围/u);
  });
  for (const genericResume of [false, true]) await scenario(`r-da4ae1-explicit-new-advice-${genericResume ? "resume" : "confirm"}`, async f => {
    await f.run("/maintain 原批", { maintenanceScope: { mode: "batch", sourcePaths: [source] } }, source, "plan");
    await f.run(`请整理 ${other}，先分析建议，不要执行。`, { permission: "read-only" });
    if (genericResume) {
      const interrupted = await f.interruptConfirmation();
      await f.reopen();
      const safety = await prepareTaskResumeSafety({ catalog: f.catalog, productRuns: f.productRuns, receipts: f.receipts, approvals: f.approvals,
        vaultRootPath: f.vault, conversationId: "followup", interruptedRunId: interrupted.productRunId });
      const followed = await f.run("请带着本任务已有上下文继续，先核对已经完成的内容和未完成步骤。", { resumeContext: { safety, interruption: interrupted.interruption! } }, other, "resume-only");
      assert.match(followed.tool?.content ?? "", /原批整理尚未结束/u);
    } else {
      const followed = await f.run("继续", {}, other, "resume-only");
      assert.match(followed.tool?.content ?? "", /原批整理尚未结束/u);
    }
  });
  for (const topic of ["/ask 帮我查另一件事", "/dream", "/skill:synthetic 换个任务"]) await scenario(`r-da4ae1-topic-${topic.split(" ")[0].replace(/[^a-z]/giu, "")}`, async f => {
    await f.run("/maintain 原批", { maintenanceScope: { mode: "batch", sourcePaths: [source] } }, source, "plan");
    await f.appendTopicBoundary(topic);
    const followed = await f.run("继续", {}, source, "resume-only");
    assert.match(followed.tool?.content ?? "", /请说明要维护哪些资料/u, "another topic cannot revive an open maintenance job");
  });
  for (const polluted of [false, true]) await scenario(`original-checklist-continuation-${polluted ? "legacy-query" : "fresh"}`, async f => {
    const paths = [source, other, third];
    const first = await f.run("/maintain 整理这批资料", { maintenanceScope: { mode: "batch", sourcePaths: paths } }, paths, "plan");
    assert.equal(first.tool?.isError, false);
    if (polluted) {
      // Reproduce the old composer preflight's durable, incorrectly narrowed query.
      await f.withLegacyScopeBehavior(async () => { await f.run(checklistContinuation, { maintenanceScope: { mode: "query", candidatePaths: [other] } }); });
      await f.reopen();
    }
    const searches = f.rawQueries.length;
    const followed = await f.run(checklistContinuation, {}, paths, "resume");
    assert.equal(f.rawQueries.length, searches, "continuing the original checklist must not search execution instructions");
    assert.equal(followed.tool?.isError, false, followed.tool?.content);
    assert.deepEqual((await f.productRuns.read(followed.result.productRunId))?.maintenance?.processedSourcePaths, paths);
  });
  await scenario("checklist-continuation-explicit-replacement-wins", async f => {
    await f.run("/maintain 星系专题");
    const followed = await f.run(`/maintain 继续原维护清单，但改为整理 ${other} 这篇资料`, {}, other);
    assert.equal(followed.tool?.isError, false, followed.tool?.content);
    assert.match(await f.wiki(), /第二范围/u);
    assert.doesNotMatch(await f.wiki(), /星系专题/u);
  });
  await scenario("checklist-continuation-new-query-wins", async f => {
    await f.run("/maintain 星系专题");
    const searches = f.rawQueries.length;
    const before = await f.wiki();
    await assert.rejects(f.run("/maintain 继续原维护清单，但改为整理第二范围这篇资料", {}, other), /未找到可准确匹配/u);
    assert.ok(f.rawQueries.length > searches, "an explicit replacement query still resolves a fresh selection");
    assert.equal(await f.wiki(), before, "an unmatched new query fails closed instead of silently inheriting the old source");
  });
  for (const stages of ["omitted-root-source-paths", "narrowed-write-root"] as const) await scenario(`sdk-${stages}-frozen-batch`,async f=>{
    const idea="inbox/并列的第二来源.md",paths=[source,idea];
    await f.write(idea,"# 并列第二来源\n本篇保留独立证据，在计划阶段汇总为同一页。\n");
    const beforeWiki=await f.wiki();
    const result=await f.run("/maintain 按冻结批次整理两篇资料",{maintenanceScope:{mode:"batch",sourcePaths:paths}},paths,stages);
    const run=await f.productRuns.read(result.result.productRunId);
    if(stages==="omitted-root-source-paths"){
      assert.equal(result.result.terminalState,"completed", JSON.stringify(result));assert.equal(result.tool?.isError,false,result.tool?.content);
      assert.deepEqual(run?.maintenance?.processedSourcePaths,paths);assert.deepEqual(run?.maintenance?.pendingSourcePaths,[]);
      for(const selected of paths)assert.ok((await f.wiki()).includes(selected),"omitting every tool root sourcePaths still inherits the whole frozen Raw+Inbox batch");
    }else{
      assert.equal(result.result.terminalState,"failed");assert.equal(result.tool?.isError,true);
      assert.match(result.tool?.content??"",/knowledge_maintenance_source_scope_invalid/u);
      for(const selected of paths)assert.ok(result.tool?.content.includes(selected),"root narrowing still prints both authorized paths");
      assert.deepEqual(run?.maintenance?.processedSourcePaths,[]);assert.deepEqual(run?.maintenance?.pendingSourcePaths,paths);
      assert.equal(await f.wiki(),beforeWiki,"a single-page root cannot authorize a write outside the frozen batch contract");
    }
  });
  for (const stage of ["bad-decompose", "bad-plan"] as const) await scenario(`sdk-${stage}-aggregated-bounded-diagnostics`, async f => {
    const before = await f.maintenanceSnapshot();
    const result = await f.run("/maintain 检查工具多处错误", { maintenanceScope: { mode: "batch", sourcePaths: [source] } }, source, stage);
    assert.equal(result.result.terminalState, "failed");
    assert.equal(result.tool?.isError, true);
    assert.match(result.tool?.content ?? "", /共\d+项错误/u, "the real SDK session must reach bounded diagnostics instead of AJV's unbounded argument echo");
    assert.match(result.tool?.content ?? "", stage === "bad-plan" ? /knowledge\.unitIds/u : /decompositions\[0\]/u);
    assert.doesNotMatch(result.tool?.content ?? "", /Received arguments|DO_NOT_ECHO_THIS_BODY/u);
    assert.ok(Buffer.byteLength(result.tool?.content ?? "") < 8_000);
    assert.deepEqual(await f.maintenanceSnapshot(), before, "rejected arguments cannot create a maintenance record or modify content");
  });
  await scenario("sdk-omitted-unit-aliases-safe-default", async f => {
    const result = await f.run("/maintain 整理来源", { maintenanceScope: { mode: "batch", sourcePaths: [source] } }, source, "omitted-aliases");
    assert.equal(result.result.terminalState, "completed");
    assert.equal(result.tool?.isError, false, result.tool?.content);
  });
  await scenario("processed-batch-new-conversation-readonly-noop", async f => {
    const paths = [source, other];
    const first = await f.run("/maintain 整理这批资料", { maintenanceScope: { mode: "batch", sourcePaths: paths } }, paths);
    assert.equal(first.result.terminalState, "completed");
    assert.equal(first.tool?.isError, false);
    const before = await f.maintenanceSnapshot();
    assert.ok(Object.keys(before).some(relative => relative.includes("/records/maintenance-")), "the first run created real private maintenance records");
    for (const stage of ["inspect", "resume-only"] as const) {
      const conversationId = `processed-repeat-${stage}`;
      await f.createConversation(conversationId);
      const repeat = await f.run("/maintain 检查同一批已整理资料", { conversationId, maintenanceScope: { mode: "batch", sourcePaths: paths } }, paths, stage);
      assert.equal(repeat.result.terminalState, "completed", repeat.result.error);
      assert.equal(repeat.tool?.isError, false, repeat.tool?.content);
      const run = await f.productRuns.read(repeat.result.productRunId);
      assert.deepEqual(run?.maintenance?.processedSourcePaths, paths);
      assert.deepEqual(run?.maintenance?.pendingSourcePaths, []);
      assert.deepEqual(run?.maintenance?.warnings, []);
      assert.match(repeat.tool?.content ?? "", /已提炼|已处理/u);
      assert.deepEqual(await f.maintenanceSnapshot(), before, "repeat only reads: Raw/Inbox/Wiki/maps and maintenance record bytes stay identical");
    }
  });
  await scenario("unprocessed-inspect-still-requires-decomposition", async f => {
    const before = await f.maintenanceSnapshot();
    const result = await f.run("/maintain 检查尚未整理的资料", { maintenanceScope: { mode: "batch", sourcePaths: [source] } }, source, "inspect");
    assert.equal(result.result.terminalState, "failed");
    assert.equal(result.tool?.isError, true);
    assert.match(result.tool?.content ?? "", /没有未完成清单；先stage=decompose/u);
    const run = await f.productRuns.read(result.result.productRunId);
    assert.deepEqual(run?.maintenance?.processedSourcePaths, []);
    assert.deepEqual(run?.maintenance?.pendingSourcePaths, [source]);
    assert.deepEqual(await f.maintenanceSnapshot(), before);
  });
  await scenario("noop-inspect-keeps-authorized-source-boundary", async f => {
    const first = await f.run("/maintain 整理授权来源", { maintenanceScope: { mode: "batch", sourcePaths: [source] } }, source);
    assert.equal(first.result.terminalState, "completed");
    const before = await f.maintenanceSnapshot();
    await f.createConversation("out-of-scope-inspect");
    const repeat = await f.run("/maintain 检查授权来源", { conversationId: "out-of-scope-inspect", maintenanceScope: { mode: "batch", sourcePaths: [source] } }, other, "inspect");
    assert.equal(repeat.result.terminalState, "failed");
    assert.equal(repeat.tool?.isError, true);
    assert.ok(repeat.tool?.content.includes(source), "the rejection still prints the complete authorized path");
    assert.deepEqual(await f.maintenanceSnapshot(), before);
  });
  await scenario("processed-noop-cannot-hide-historical-unfinished-job", async f => {
    const paths = [source];
    const first = await f.run("/maintain 先保存清单", { maintenanceScope: { mode: "batch", sourcePaths: paths } }, paths, "plan");
    assert.equal(first.result.terminalState, "completed");
    await f.write(source, "---\n提炼状态: 已提炼\n---\n# 星系专题\n星系专题记录可追溯的观测资料。\n");
    const before = await f.maintenanceSnapshot();
    await f.createConversation("historical-inspect");
    const repeat = await f.run("/maintain 检查这批资料", { conversationId: "historical-inspect", maintenanceScope: { mode: "batch", sourcePaths: paths } }, paths, "inspect");
    assert.equal(repeat.result.terminalState, "failed");
    assert.equal(repeat.tool?.isError, true);
    assert.match(repeat.tool?.content ?? "", /未完成清单|未完清单/u);
    assert.deepEqual((await f.productRuns.read(repeat.result.productRunId))?.maintenance?.pendingSourcePaths, paths);
    assert.deepEqual(await f.maintenanceSnapshot(), before);
  });
  await scenario("completed-earlier-batch-cannot-settle-new-pending-source", async f => {
    const firstPaths = [source, other];
    const first = await f.run("/maintain 整理首批", { maintenanceScope: { mode: "batch", sourcePaths: firstPaths } }, firstPaths);
    assert.equal(first.result.terminalState, "completed");
    const before = await f.maintenanceSnapshot();
    const next = await f.run("/maintain 检查下一批", { maintenanceScope: { mode: "batch", sourcePaths: [third] } }, third, "inspect");
    assert.equal(next.result.terminalState, "failed");
    assert.match(next.tool?.content ?? "", /先stage=decompose/u);
    const run = await f.productRuns.read(next.result.productRunId);
    assert.deepEqual(run?.maintenance?.processedSourcePaths, []);
    assert.deepEqual(run?.maintenance?.pendingSourcePaths, [third]);
    assert.deepEqual(await f.maintenanceSnapshot(), before);
  });
  await scenario("reset-source-state-overrides-completed-conversation-record", async f => {
    const paths = [source];
    const first = await f.run("/maintain 整理来源", { maintenanceScope: { mode: "batch", sourcePaths: paths } }, paths);
    assert.equal(first.result.terminalState, "completed");
    await f.write(source, "---\n提炼状态: 未提炼\n---\n# 星系专题\n星系专题记录可追溯的观测资料。\n");
    const before = await f.maintenanceSnapshot();
    const repeat = await f.run("/maintain 检查被重置的来源", { maintenanceScope: { mode: "batch", sourcePaths: paths } }, paths, "inspect");
    assert.equal(repeat.result.terminalState, "failed");
    assert.match(repeat.tool?.content ?? "", /先stage=decompose/u);
    const run = await f.productRuns.read(repeat.result.productRunId);
    assert.deepEqual(run?.maintenance?.processedSourcePaths, []);
    assert.deepEqual(run?.maintenance?.pendingSourcePaths, paths);
    assert.deepEqual(await f.maintenanceSnapshot(), before);
  });
  await scenario("p1-raw-inbox-plan-pause-cold-resume", async f => {
    const idea = "inbox/间隔复习随手记.md", paths = [source, idea];
    await f.write(idea, "# 收件箱想法\n间隔复习与星系专题需要定期回顾。\n");
    const first = await f.run("/maintain 请先拆解并保存写作清单后停下，等下一轮继续。", { maintenanceScope: { mode: "batch", sourcePaths: paths } }, paths, "plan");
    assert.equal(first.result.terminalState, "completed", "a durable stage pause is not a failed ProductRun");
    const firstRun = await f.productRuns.read(first.result.productRunId);
    assert.equal(firstRun?.knowledge?.workflow, "maintain");
    assert.deepEqual(firstRun?.maintenance?.processedSourcePaths, []);
    assert.deepEqual(firstRun?.maintenance?.pendingSourcePaths, paths);
    assert.doesNotMatch(await f.wiki(), /星系专题/u, "decomposition and plan cannot write Wiki");
    await f.reopen();
    const resumed = await f.run("继续", {}, paths, "resume");
    assert.equal(resumed.result.terminalState, "completed"); assert.equal(resumed.tool?.isError, false, resumed.tool?.content);
    for (const selected of paths) assert.ok((await f.wiki()).includes(selected));
    const completed = await f.productRuns.read(resumed.result.productRunId);
    assert.equal(completed?.knowledge?.workflow, "maintain", "cold continuation updates execution and durable observation workflow together");
    assert.deepEqual(completed?.maintenance?.processedSourcePaths, paths);
  });
  await scenario("p1-stage-success-then-write-failure", async f => {
    const result = await f.run("/maintain 按清单整理", { maintenanceScope: { mode: "batch", sourcePaths: [source] } }, source, "invalid-write");
    assert.equal(result.result.terminalState, "failed", "earlier successful stages cannot hide an uncorrected page failure");
    assert.equal(result.tool?.isError, true);
    assert.doesNotMatch(await f.wiki(), /星系专题/u);
    const run = await f.productRuns.read(result.result.productRunId);
    assert.deepEqual(run?.maintenance?.processedSourcePaths, []); assert.deepEqual(run?.maintenance?.pendingSourcePaths, [source]);
  });
  await scenario("sdk-concurrent-user-edit-cold-refresh-and-new-patch", async f => {
    const failed = await f.run("/maintain 整理后保留我的编辑", { maintenanceScope: { mode: "batch", sourcePaths: [source] } }, source, "concurrent-write");
    assert.equal(failed.result.terminalState, "failed"); assert.equal(failed.tool?.isError, true);
    const edited = await f.wiki(), editedStat = await fs.stat(path.join(f.vault, wiki));
    assert.ok(edited.includes("用户并发手写决定，不能撤回。")); assert.ok(edited.includes("用户保留的关键原句。"));
    assert.ok(failed.tool?.userReceipt, "the actual durable failed toolResult carries the trusted user channel");
    assert.ok(maintenanceVisibleCopyIsSafe(failed.tool.userReceipt.text));
    await f.reopen();
    const unread = await f.run("继续，先核对这页", {}, source, "unread-sections");
    assert.equal(unread.tool?.isError, true); assert.match(unread.tool?.content ?? "", /先完整note_read/u); assert.equal(await f.wiki(), edited);
    const stale = await f.run("继续，重读后刷新区域", {}, source, "stale-region");
    assert.equal(stale.tool?.isError, true); assert.equal(await f.wiki(), edited); assert.equal((await fs.stat(path.join(f.vault, wiki))).mtimeMs, editedStat.mtimeMs);
    await f.reopen();
    const complete = await f.run("继续完成，保留我的手写", {}, source, "resume");
    assert.equal(complete.result.terminalState, "completed"); assert.equal(complete.tool?.isError, false, complete.tool?.content);
    assert.ok((await f.wiki()).includes("用户并发手写决定，不能撤回。")); assert.ok((await f.wiki()).includes("用户保留的关键原句。  \n"));
    assert.ok(complete.tool?.userReceipt); assert.ok(maintenanceVisibleCopyIsSafe(complete.tool.userReceipt.text));
    assert.deepEqual(complete.tool.userReceipt.pageCounts, { written: 1, created: 0, updated: 1 });
    const providerToolMessages = f.bodies.flatMap(body => body.messages).filter((message: any) => message.role === "tool").map((message: any) => String(message.content));
    assert.ok(providerToolMessages.some((content: string) => content.includes('"inspection"') && content.includes('"nextOffset"')), "provider retains the full internal paging channel");
    assert.ok(providerToolMessages.some((content: string) => content.includes('"snapshot"') && content.includes('"virtualRegions"')), "provider still receives real region IDs and snapshot JSON");
  });
  await scenario("signal7-reopen-completed", async f => {
    const first = await f.run("请先给出这批资料的整理建议，等我确认。", { maintenanceScope: { mode: "batch", sourcePaths: [source] },
      workbenchSource: { version: 1, signalId: 7, moduleId: "knowledge-base", businessKey: "v9:raw", objects: [source], capturedAt: Date.now(), prompt: "整理这些资料" } });
    await f.reopen();
    const followed = await f.run(confirmation, {}, source);
    assert.equal(followed.tool?.isError ?? false, false, "a new ProductRun inherits the saved signal7 scope after reopening");
    assert.match(await f.wiki(), /星系专题/u);
    assert.notEqual(first.result.productRunId, followed.result.productRunId);
    const written = await f.wiki();
    const completed = await f.run(confirmation, {}, source);
    assert.match(completed.tool?.content ?? "", /请说明要维护哪些资料/u, "processed sources cannot be inherited or replaced by a confirmation search");
    assert.equal(await f.wiki(), written);
  });
  await scenario("parsed-scope-across-clarification", async f => {
    await f.run("/maintain 星系专题");
    await f.reopen();
    await f.run("你推荐先整理哪部分？");
    const followed = await f.run("按上面的方案执行", {}, source);
    assert.equal(followed.tool?.isError ?? false, false, "a clarification does not discard the latest unfinished parsed scope");
    assert.match(await f.wiki(), /星系专题/u);
  });
  for (const [name, text] of [["non-whitelist-do-all", "好的，都做吧"], ["non-whitelist-second-plan", "那就执行你推荐的第二个方案吧"]]) {
    await scenario(name, async f => {
      await f.run("请先给出这篇资料的两种整理建议，等我确认。", { maintenanceScope: { mode: "batch", sourcePaths: [source] } });
      await f.setDecoyText(text);
      await f.reopen();
      const searchCount = f.rawQueries.length;
      const followed = await f.run(text, {}, source);
      assert.equal(f.rawQueries.length, searchCount, "an unfinished frozen selection is inherited before attempting any new Raw query");
      assert.equal(followed.tool?.isError, false, "non-whitelisted follow-up wording keeps the selected source A");
      assert.match(await f.wiki(), /星系专题/u);
      assert.doesNotMatch(await f.wiki(), /第二范围/u);
    });
  }
  await scenario("legacy-signal7-partial-batch", async f => {
    const paths = [source, other, third];
    await f.run("请给出这批资料的整理建议，等我确认。", {
      workbenchSource: { version: 1, signalId: 7, moduleId: "knowledge-base", businessKey: "v9:legacy", objects: paths, capturedAt: Date.now(), prompt: "整理这些资料" }
    });
    await f.reopen();
    await f.createConversation("partial-source-run");
    await f.run("先整理星系专题", { conversationId: "partial-source-run", maintenanceScope: { mode: "batch", sourcePaths: [source] } }, source);
    const followed = await f.run("行，就这么办", {}, paths);
    for (const selected of paths) assert.ok((await f.wiki()).includes(selected), "a partially completed task keeps all three original source paths");
    assert.doesNotMatch(followed.tool?.content ?? "", /维护参数未通过/u);
  });
  await scenario("no-scope-readable", async f => {
    const before = await f.wiki();
    const followed = await f.run(confirmation, {}, source);
    assert.match(followed.tool?.content ?? "", /请说明要维护哪些资料/u);
    assert.doesNotMatch(followed.tool?.content ?? "", /knowledge_maintenance_command_unavailable/u);
    assert.equal(await f.wiki(), before);
  });
  await scenario("stale-binding-is-not-refreshed", async f => {
    await f.run("请先给出建议，等我确认。", { maintenanceScope: { mode: "batch", sourcePaths: [source], folderBindingsRevision: 999 } });
    await f.reopen();
    const followed = await f.run(confirmation, {}, source);
    assert.match(followed.tool?.content ?? "", /目录配置已变化/u, "persisting selection facts must not bless a stale directory revision");
    assert.doesNotMatch(await f.wiki(), /星系专题/u);
  });
  await scenario("explicit-new-scope", async f => {
    await f.run("/maintain 星系专题");
    const followed = await f.run(`请改为维护 ${other} 这篇资料，并更新 ${wiki}`, {}, other);
    assert.equal(followed.tool?.isError ?? false, false, "an explicit new source overrides the earlier scope without /maintain");
    assert.match(await f.wiki(), /第二范围/u);
    assert.doesNotMatch(await f.wiki(), /星系专题/u);
  });
  await scenario("new-scope-advice-then-confirmation", async f => {
    await f.run("/maintain 星系专题");
    await f.run(`请改为整理 ${other} 这篇，先给建议，等我确认。`);
    assert.doesNotMatch(await f.wiki(), /第二范围/u, "capturing a new selection does not execute maintenance");
    await f.reopen();
    const followed = await f.run(confirmation, {}, other);
    assert.equal(followed.tool?.isError ?? false, false, "the third turn inherits B selected by the advice-only second turn");
    assert.match(await f.wiki(), /第二范围/u);
    assert.doesNotMatch(await f.wiki(), /星系专题/u);
  });
  await scenario("bare-path-advice-overrides-saved-scope", async f => {
    await f.run("/maintain 星系专题");
    await f.run(`就这篇 ${other}，先给建议`);
    assert.doesNotMatch(await f.wiki(), /第二范围/u);
    await f.reopen();
    const searchCount = f.rawQueries.length;
    const followed = await f.run("好的，都做吧", {}, other);
    assert.equal(f.rawQueries.length, searchCount);
    assert.equal(followed.tool?.isError, false);
    assert.match(await f.wiki(), /第二范围/u);
    assert.doesNotMatch(await f.wiki(), /星系专题/u);
  });
  await scenario("wiki-target-followup-keeps-source-scope", async f => {
    await f.run("/maintain 星系专题");
    const queryCount = f.rawQueries.length;
    await f.run(`按建议更新 ${wiki}，先给建议`);
    const advised = await f.run(`请维护 ${wiki} 这篇笔记，先给建议`);
    assert.equal(f.rawQueries.length, queryCount, "target-only advice must not resolve a new Raw selection regardless of the leading verb");
    const safety = await prepareTaskResumeSafety({ catalog: f.catalog, productRuns: f.productRuns, receipts: f.receipts, approvals: f.approvals,
      vaultRootPath: f.vault, conversationId: "followup", interruptedRunId: advised.result.productRunId });
    assert.ok(JSON.stringify(safety.maintenanceContext).includes(source), "recovery and live runtime use the same source/target role boundary");
    await f.reopen();
    const searchCount = f.rawQueries.length;
    const followed = await f.run(`请维护 ${wiki} 这篇笔记`, {}, source);
    assert.equal(f.rawQueries.length, searchCount, "a Wiki target cannot replace the selected Raw source with a new query");
    assert.equal(followed.tool?.isError, false);
    assert.match(await f.wiki(), /星系专题/u);
  });
  await scenario("advice-empty-raw", async f => {
    const before = f.bodies.length;
    const advised = await f.run("请整理知识库的维护流程，先给我建议，不要执行。");
    assert.equal(advised.result.terminalState, "completed");
    assert.ok(f.bodies.length > before, "an unmatched advice-only request still reaches the provider in an empty Raw library");
    const confirmed = await f.run(confirmation, {}, source);
    assert.match(confirmed.tool?.content ?? "", /请说明要维护哪些资料/u);
  }, true);
  await scenario("missing-new-source-keeps-old-scope-blocked", async f => {
    await f.run("/maintain 星系专题");
    const before = f.bodies.length;
    const advised = await f.run("请改为整理 raw/articles/不存在B.md 这篇资料，先给建议，等我确认。");
    assert.equal(advised.result.terminalState, "completed");
    assert.ok(f.bodies.length > before);
    const confirmed = await f.run(confirmation, {}, source);
    assert.match(confirmed.tool?.content ?? "", /请说明要维护哪些资料/u);
    assert.doesNotMatch(await f.wiki(), /星系专题/u);
  });
  await scenario("unmatched-new-advice-blocks-old-scope", async f => {
    await f.run("/maintain 星系专题");
    const before = f.bodies.length;
    const advised = await f.run("请整理知识库的zzscopev9nomatch987流程，先给我建议，不要执行。");
    assert.equal(advised.result.terminalState, "completed");
    assert.ok(f.bodies.length > before);
    const conversation = (await f.catalog.get("followup"))!;
    const session = inspectPiSessionJsonl({ sessionRoot: f.catalog.sessionRootPath, sessionFile: conversation.sessionFile! });
    assert.ok(session.valid);
    assert.equal(session.entries.some(entry => entry.type === "custom" && entry.customType === "echoink-maintenance-scope-v1"
      && (entry.data as { productRunId?: string }).productRunId === advised.result.productRunId), false, "the new query had no resolvable Raw selection");
    await f.reopen();
    const confirmed = await f.run(confirmation, {}, source);
    assert.match(confirmed.tool?.content ?? "", /请说明要维护哪些资料/u);
    assert.doesNotMatch(await f.wiki(), /星系专题/u);
  });
  await scenario("explicit-markdown-extension", async f => {
    const followed = await f.run(`请维护 ${markdownSource} 并更新 ${wiki}`, {}, markdownSource);
    assert.ok((await f.wiki()).includes(markdownSource), ".markdown is preserved as the complete source path");
    assert.doesNotMatch(followed.tool?.content ?? "", /维护参数未通过/u);
  });
  await scenario("unmatched-scope-readable", async f => {
    const followed = await f.run("zzscopev9nomatch987", {}, source);
    assert.match(followed.tool?.content ?? "", /请说明要维护哪些资料/u);
  });
  await scenario("topic-boundary", async f => {
    await f.run("/maintain 星系专题");
    await f.run("换个话题，帮我想一个旅行标题。");
    const followed = await f.run(confirmation, {}, source);
    assert.match(followed.tool?.content ?? "", /请说明要维护哪些资料/u, "confirmation of another topic cannot reactivate an old maintenance scope");
  });
  await scenario("conversation-isolation", async f => {
    await f.run("/maintain 星系专题");
    await f.createConversation("other-conversation");
    const followed = await f.run(confirmation, { conversationId: "other-conversation" }, source);
    assert.match(followed.tool?.content ?? "", /请说明要维护哪些资料/u);
  });
  await scenario("branch-isolation", async f => {
    const first = await f.run("/maintain 星系专题");
    const entry = (await f.catalog.get("followup"))!;
    const inspection = inspectPiSessionJsonl({ sessionRoot: f.catalog.sessionRootPath, sessionFile: entry.sessionFile! });
    assert.ok(inspection.valid);
    const user = inspection.entries.find(item => item.id === first.result.userEntryId)!;
    assert.ok(user.parentId);
    await f.runtime().navigateBranch("followup", user.parentId!, { summarize: false });
    const followed = await f.run(confirmation, {}, source);
    assert.match(followed.tool?.content ?? "", /请说明要维护哪些资料/u, "only scope belonging to a user entry on the selected branch is eligible");
  });
  await scenario("production-resume", async f => {
    const first = await f.run("/maintain 星系专题");
    assert.equal(first.result.terminalState, "failed", "the untouched source remains unfinished");
    const interrupted = await f.interruptConfirmation();
    assert.equal(interrupted.terminalState, "cancelled");
    await f.reopen();
    const safety = await prepareTaskResumeSafety({ catalog: f.catalog, productRuns: f.productRuns, receipts: f.receipts, approvals: f.approvals,
      vaultRootPath: f.vault, conversationId: "followup", interruptedRunId: interrupted.productRunId });
    assert.match(JSON.stringify(safety), /星系专题/u, "the production resume snapshot carries the saved original scope");
    const resumed = await f.run("请带着本任务已有上下文继续，先核对已经完成的内容和未完成步骤。", {
      resumeContext: { safety, interruption: interrupted.interruption! }
    }, source);
    assert.equal(resumed.tool?.isError ?? false, false, "runtime consumes the scope from the actual production recovery snapshot");
    assert.equal(resumed.result.piSessionId, first.result.piSessionId);
    assert.match(await f.wiki(), /星系专题/u);
  });
  await fs.writeFile(path.join(root, "followup-scope-report.json"), JSON.stringify(report, null, 2));
  console.log(`Workbench follow-up scope: PASS (${report.length} production scenarios)`);

  async function scenario(name: string, body: (f: Awaited<ReturnType<typeof fixture>>) => Promise<void>, emptyRaw = false) {
    const f = await fixture(root, name, emptyRaw);
    try { await body(f); report.push({ name, passed: true, vault: f.vault, runs: f.runs }); }
    finally { await f.close(); await fs.writeFile(path.join(root, `followup-${name}.json`), JSON.stringify({ name, vault: f.vault, runs: f.runs, requests: f.bodies }, null, 2)); }
  }
}

type ScriptBody = { messages: { role: string; content: unknown; tool_call_id?: string }[] };
type ScriptTool = (name: string, args: object) => { id: string; type: string; function: { name: string; arguments: string } };

export async function runWorkbenchMaintenanceCandidateTests(root: string): Promise<void> {
  for (const scenario of ["watchdog", "user_stopped", "deadline"] as const) {
    const f = await fixture(root, `candidates-${scenario}`);
    try {
      const unit = fixtureKnowledgeUnit("candidate", source, await fs.readFile(path.join(f.vault, source), "utf8"), "维护成果");
      const units = [{ ...unit, points: [...unit.points, "已核对的设计约束。"] }];
      const wikiBefore = await f.wiki();
      const scope = { maintenanceScope: { mode: "batch", sourcePaths: [source] } as const };
      const index = f.knowledgeIndex();
      const snapshot = index.maintenanceCandidateSnapshot.bind(index);
      let notifyBlocked!: () => void;
      const blocked = new Promise<void>(resolve => { notifyBlocked = resolve; });
      let finishLate!: () => void;
      let searchBatches = 0;
      let readAborted = false;
      let blockedAt = 0;
      index.maintenanceCandidateSnapshot = async signal => {
        const prepared = await snapshot(signal);
        return { ...prepared, searchWiki: async (queries, candidateSignal) => {
          searchBatches++;
          if (scenario === "deadline" && searchBatches === 1) return await prepared.searchWiki!(queries, candidateSignal);
          candidateSignal.addEventListener("abort", () => { readAborted = true; }, { once: true });
          return await new Promise(resolve => {
            finishLate = () => resolve(new Map(queries.map(query => [query, [wiki]])));
            blockedAt = performance.now();
            notifyBlocked();
          });
        } };
      };
      let maintainId = "", searchId = "";
      const pending = f.runScripted("/maintain 合成候选", scope, (body, tool, call) => {
        if (call === 0) return [tool("note_read", { relativePath: source }), tool("note_read", { relativePath: wiki })];
        if (call === 1) {
          const maintain = tool("knowledge_maintain", { stage: "decompose", decompositions: [{ sourcePath: source, summary: "合成候选测试", units }] });
          const search = tool("knowledge_search", { query: "尚未整理", kinds: ["wiki"] });
          maintainId = maintain.id;
          searchId = search.id;
          return [maintain, search];
        }
        if (call !== 2 || scenario !== "deadline") return undefined;
        const receipt = body.messages.findLast(message => message.role === "tool" && message.tool_call_id === maintainId);
        assert.match(String(receipt?.content), /正文查重未完成/u);
        return tool("knowledge_maintain", { stage: "plan", writingPlan: [{
          id: "known-page", targetPath: wiki, sourcePaths: [source], expectedTarget: { kind: "file", contentRevision: `sha256:${createHash("sha256").update(wikiBefore).digest("hex")}` },
          knowledge: { unitIds: [unit.id], decision: { kind: "same_point", reason: "已核对的旧页与原始资料对应", candidatePath: wiki } }
        }] });
      });
      await Promise.race([blocked, pending.then(result => { throw new Error(`候选读取尚未开始，运行已结束：${result.error ?? result.terminalState}`); })]);

      const maintenanceRoot = path.join(f.vault, ".obsidian/plugins/echoink/pi-agent-product-v1/knowledge");
      const record = async () => (await readPrivateMaintenanceRecords(maintenanceRoot)).find(item => item.originConversationId === "followup")!;
      const before = await record();
      assert.equal(before.p1?.phase, "decompose");
      assert.equal(before.p1?.decompositions.length, 1);
      const stopAt = performance.now();
      if (scenario !== "deadline") {
        const runtime = f.runtime();
        const host = {
          running: true, activeRunId: "fixture", turnWatchdog: null,
          activeRunSession: () => ({ id: "followup" }), pauseQueueForSession() {}, applyStatus() {},
          clearTurnWatchdog: () => clearTurnWatchdog(host),
          plugin: { isPiProductionRun: () => true, recordTaskInterruption: runtime.recordTaskInterruption.bind(runtime),
            cancelHarnessRun: () => runtime.abort("followup") }
        } as unknown as CodexTurnLifecycleHost;
        if (scenario === "watchdog") armTurnWatchdog(host, 25, "Fixture watchdog");
        else await stopTurn(host);
      }
      const result = await pending;
      const elapsedMs = Math.round(performance.now() - (scenario === "deadline" ? blockedAt : stopAt));
      assert.ok(readAborted, "the underlying candidate read observed the stop or deadline");
      const entries = await f.branchEntries();
      const toolResults = entries.flatMap(entry => entry.type === "message" && entry.message.role === "toolResult" ? [entry.message] : []);
      finishLate();
      const projection = await f.runtime().readProjection("followup");
      const settled = await f.productRuns.read(result.productRunId);
      assert.equal(settled?.state, "product_run_settled");
      assert.ok(!projection.diagnostics.some(item => item.message.includes("projection_unsettled")));
      const card = (id: string) => projection.messages.find(item => item.id.endsWith(`:tool:${id}`))?.status;
      const maintainStatus = card(maintainId), searchStatus = card(searchId);
      if (scenario === "deadline") {
        assert.equal(result.terminalState, "completed", result.error);
        assert.ok(elapsedMs >= 29_000 && elapsedMs < 33_000, `Unexpected elapsed time: ${elapsedMs} ms`);
        assert.equal((await record()).p1?.phase, "write");
        assert.deepEqual((await record()).p1?.p2?.candidates[0].bodyCoverage, { searched: 1, total: 2 });
        assert.ok(toolResults.some(item => item.toolCallId === searchId && !item.isError), "the queued search runs after a partial candidate result");
      } else {
        assert.equal(result.terminalState, "cancelled", result.error);
        assert.ok(elapsedMs < 2_000, `Stop took ${elapsedMs} ms`);
        assert.equal(settled.interruption?.reason, scenario);
        assert.equal(maintainStatus, "interrupted");
        assert.equal(searchStatus, "interrupted");
        assert.ok(!toolResults.some(item => item.toolCallId === searchId), "the subsequent search did not run");
        assert.equal((await record()).p1?.p2, undefined, "late candidate results did not advance the checkpoint");
        assert.equal(searchBatches, 1);
        await f.reopen();
        const restored = await f.runtime().readProjection("followup");
        assert.equal(restored.messages.find(item => item.id.endsWith(`:tool:${searchId}`))?.status, "interrupted");
        const resumed = await f.runScripted("/maintain 继续原清单", scope, (_body, tool, call) => call === 0 ? tool("knowledge_maintain", { stage: "resume" }) : undefined);
        assert.equal(resumed.terminalState, "completed", resumed.error);
        const after = await record();
        assert.equal(after.recordId, before.recordId);
        assert.deepEqual(after.p1?.decompositions, before.p1?.decompositions);
        assert.equal(after.p1?.phase, "plan");
      }
      assert.equal(await f.wiki(), wikiBefore);
      console.log(JSON.stringify({ kind: "maintenance-candidate-production", scenario, elapsedMs, searchBatches, maintainStatus, searchStatus, runState: settled.state }));
    } finally {
      await f.close();
    }
  }
}

function lastToolText(body: ScriptBody): string {
  return String(body.messages.findLast(message => message.role === "tool")?.content ?? "");
}

async function fixture(root: string, name: string, emptyRaw = false) {
  const vault = await fs.mkdtemp(path.join(root, `v9-${name}-`));
  await fs.mkdir(path.join(vault, "raw/articles"), { recursive: true });
  await fs.mkdir(path.join(vault, "知识库（wiki）"), { recursive: true });
  if (!emptyRaw) {
    await fs.writeFile(path.join(vault, source), "# 星系专题\n星系专题记录可追溯的观测资料。\n");
    // A confirmation search would find this unrelated source, exposing widening.
    await fs.writeFile(path.join(vault, other), `# 第二范围\n${confirmation}。第二范围是另一件事的合成资料。\n`);
    await fs.writeFile(path.join(vault, third), "# 第三来源\n第三篇合成资料记录另一组观测。\n");
    await fs.writeFile(path.join(vault, markdownSource), "# 扩展名资料\n这篇合成资料使用完整的 Markdown 扩展名。\n");
  }
  await fs.writeFile(path.join(vault, wiki), "# 维护成果\n尚未整理。\n");
  const replies: any[] = [], bodies: any[] = [], runs: any[] = [];
  let responseNumber = 0, callNumber = 0, blockNextRequest = false, injectUserEdit = false;
  let conflictRegionId: string | undefined;
  let scriptedReply: ((body: ScriptBody) => unknown) | undefined;
  const server = createServer(async (req, res) => {
    let body = ""; for await (const chunk of req) body += chunk;
    const payload = JSON.parse(body);
    bodies.push(payload);
    if (blockNextRequest) { blockNextRequest = false; return; }
    const discoversMaintenance = name === "unmatched-scope-readable" && bodies.length === 1;
    if (discoversMaintenance) {
      assert(payload.tools.some((tool: any) => tool.function.name === "resource_lookup"));
      assert(!payload.tools.some((tool: any) => tool.function.name === "knowledge_maintain"));
    }
    const message = discoversMaintenance
      ? {
        role: "assistant",
        content: null,
        tool_calls: [{
          id: `v9-${++callNumber}`,
          type: "function",
          function: {
            name: "resource_lookup",
            arguments: JSON.stringify({ items: [{ action: "tools", id: "knowledge_maintain" }] }),
          },
        }],
      }
      : scriptedReply?.(payload) ?? replies.shift();
    if (!message) { res.writeHead(500); res.end("Unexpected extra provider request"); return; }
    if (injectUserEdit && message.tool_calls?.some((call: any) => call.function.name === "knowledge_maintain" && JSON.parse(call.function.arguments).stage === "write")) {
      injectUserEdit = false;
      const before = await fs.readFile(path.join(vault, wiki), "utf8");
      await fs.writeFile(path.join(vault, wiki), `${before}\n## 用户区域\n用户并发手写决定，不能撤回。\n\n## 关键原句\n用户保留的关键原句。  \n`, "utf8");
    }
    const delta = { ...message, ...(message.tool_calls ? { tool_calls: message.tool_calls.map((call: any, index: number) => ({ ...call, index })) } : {}) };
    const chunk = { id: `completion-${++responseNumber}`, object: "chat.completion.chunk", created: 1, model: "deepseek-chat", choices: [{ index: 0, delta, finish_reason: null }] };
    const done = { ...chunk, choices: [{ index: 0, delta: {}, finish_reason: message.tool_calls ? "tool_calls" : "stop" }] };
    res.writeHead(200, { "Content-Type": "text/event-stream" });
    res.end(`data: ${JSON.stringify(chunk)}\n\ndata: ${JSON.stringify(done)}\n\ndata: [DONE]\n\n`);
  });
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  const address = server.address(); assert.ok(address && typeof address === "object");
  const settings = structuredClone(DEFAULT_SETTINGS);
  settings.memory.useLongTermMemory = false;
  const provider = createApiProviderConfig("deepseek", "fixture-provider");
  provider.baseUrl = `http://127.0.0.1:${address.port}/v1`; provider.apiKey = "synthetic-test-only";
  settings.apiProviders = [provider]; settings.activeApiProviderId = provider.id;
  const bindings = emptyKnowledgeFolderBindings();
  for (const [role, directory] of [["raw", "raw"], ["inbox", "inbox"], ["wiki", "知识库（wiki）"]] as const) bindings.roles[role] = { enabled: true, readPaths: [directory], writePath: directory, allowedSubdirectories: [] };
  settings.knowledgeBase.folderBindings = bindings;
  const unbind = registerKnowledgeFolderBindings(vault, () => bindings);
  const pluginRoot = path.join(vault, ".obsidian/plugins/echoink"), storage = path.join(pluginRoot, "pi-agent-product-v1");
  await fs.mkdir(storage, { recursive: true });
  registerKnowledgePrivateRoot(vault, path.join(storage, "knowledge"));
  const vaultId = `fixture-${path.basename(vault)}`;
  const catalog = new FileConversationCatalog({ storageRootPath: storage, vaultId });
  const productRuns = new FileProductRunStore({ storageRootPath: storage, vaultId, catalog });
  const approvals = new FileApprovalTicketStore({ storageRootPath: storage, vaultId });
  const receipts = new FileDomainReceiptStore({ storageRootPath: storage, vaultId });
  const knowledgeUsageStore = new FileKnowledgeUsageStore({ storageRootPath: storage, vaultId });
  const personalMemory = new PersonalMemoryRepository({ vaultPath: storage, vaultId });
  await Promise.all([catalog.initialize(), productRuns.initialize(), approvals.initialize(), receipts.initialize(), knowledgeUsageStore.initialize(), personalMemory.initialize()]);
  const device = path.join(vault, "fixture-device"); await fs.mkdir(device);
  const workspaceFiles = createObsidianWorkspaceService(diskApp(vault), { assertSafePath: createDesktopWorkspacePathGuard(vault) });
  const plugin = { app: diskApp(vault), getWorkspaceFiles: () => workspaceFiles, settings, getVaultPath: () => vault, getPluginDataDirName: () => "echoink", persistPiNativeSettings: async () => {},
    resolveOpenAICodexAccessToken: async () => "", buildRuntimeEchoInkResourceCatalog: async () => [], readPersistedEchoInkResourceSnapshot: async () => settings.resources,
    listEchoInkMcpTools: async () => [], callEchoInkMcpTool: async () => { throw new Error("unused MCP"); }, callEchoInkMcpToolFromResourceSnapshot: async () => { throw new Error("unused MCP"); },
    getTodoStore: () => ({}), createSkillReviewLlmPort: () => null, requireAvailableEchoInkSkill: async () => { throw new Error("unexpected Skill"); },
    getSkillRuntimeCoordinator: () => ({ maintainRecordedSkills: async () => {}, maySelectForTask: async () => true, selectForTask: async () => null, reviewCompletedTask: async () => {}, recordUse: async () => {} }) } as never;
  const localData = { vaultRootPath: vault, pluginDataRootPath: pluginRoot, piNativeStorageRootPath: storage,
    deviceScope: { stateRootPath: device, vaultIdDigest: vaultId, deviceIdDigest: "fixture-device" },
    storeScope: { pluginDataRootPath: pluginRoot, vaultRootPath: vault, deviceControlRootPath: device, vaultIdDigest: vaultId, deviceIdDigest: "fixture-device" },
    roots: devicePiCanonicalStoreRoots(pluginRoot), catalog, productRuns, approvals, receipts, knowledgeUsageStore, personalMemory,
    sessionApi: { codingAgentVersion: VERSION, currentSessionVersion: CURRENT_SESSION_VERSION, open: (file: string, directory: string, cwd: string) => SessionManager.open(file, directory, cwd) } } as never;
  let bundle = await createPiProductionRuntimeBundle(plugin, localData);
  const rawQueries: string[] = [];
  const observeRawQueries = () => {
    const index = bundle.knowledgeAgentIndex;
    const search = index.search.bind(index);
    index.search = async request => {
      if (request.kinds?.includes("raw")) rawQueries.push(request.query);
      return await search(request);
    };
  };
  observeRawQueries();
  const createConversation = (conversationId: string) => bundle.runtime.createConversation({ conversationId, title: "维护跟进", cwd: vault });
  await createConversation("followup");
  const branchEntries = async () => {
    const entry = (await catalog.get("followup"))!;
    const inspection = inspectPiSessionJsonl({ sessionRoot: catalog.sessionRootPath, sessionFile: entry.sessionFile! });
    assert.ok(inspection.valid); return inspection.entries;
  };
  return { vault, catalog, productRuns, approvals, receipts, bodies, runs, rawQueries, createConversation, branchEntries,
    useDiaryOrganizer: async (enabled: boolean) => {
      const directory = "00-日记库";
      bindings.roles.raw.readPaths.push(directory);
      // 2026-11-25: per-Agent journal opt-outs are gone; a read-only diary now means the journal module itself is off.
      bindings.roles.journal = { enabled, readPaths: [directory], writePath: directory, allowedSubdirectories: [] };
      settings.agentRegistry.agents.push({ id: "organizer", name: "整理员", avatar: { kind: "default" }, position: "", styleId: "analysis",
        capabilityIds: ["knowledge"] });
      const entry = (await catalog.get("followup"))!;
      await catalog.updateTaskMetadata(entry.conversationId, { agentId: "organizer" }, entry.taskMetadataUpdatedAt, Date.now());
    },
    preflight: (text: string, extra: Partial<PiChatSubmitRequest>) => bundle.runtime.submit({ conversationId: "followup", text, submittedAt: Date.now(), permission: "workspace-write", runtimeProviderId: provider.runtimeProviderId, modelId: provider.models[0].id, reasoning: "none", memoryMode: "no_memory", ...extra }),
    withLegacyScopeBehavior: async (operation: () => Promise<void>) => {
      const options = (bundle.runtime as any).options;
      const knowledge = options.knowledge;
      options.knowledge = { ...knowledge, openMaintenanceSelection: async () => null };
      try { await operation(); } finally { options.knowledge = knowledge; }
    },
    appendTopicBoundary: async (text: string) => {
      await bundle.runtime.shutdown();
      const entry = (await catalog.get("followup"))!;
      const manager = SessionManager.open(entry.sessionFile!, catalog.sessionRootPath, vault);
      manager.appendMessage({ role: "user", content: text, timestamp: Date.now() });
      persistPiActiveLeaf({ sessionRoot: catalog.sessionRootPath, sessionManager: manager });
      bundle = await createPiProductionRuntimeBundle(plugin, localData); observeRawQueries();
    }, runtime: () => bundle.runtime, knowledgeIndex: () => bundle.knowledgeAgentIndex,
    maintenanceSnapshot: async () => {
      const snapshot: Record<string, string> = {};
      const visit = async (relative: string): Promise<void> => {
        for (const entry of await fs.readdir(path.join(vault, relative), { withFileTypes: true }).catch(error => { if (error.code === "ENOENT") return []; throw error; })) {
          const child = `${relative}/${entry.name}`;
          if (entry.isDirectory()) await visit(child);
          else if (entry.isFile()) snapshot[child] = (await fs.readFile(path.join(vault, child))).toString("base64");
        }
      };
      for (const relative of ["raw", "inbox", "知识库（wiki）", ".obsidian/plugins/echoink/pi-agent-product-v1/knowledge/records"]) await visit(relative);
      return snapshot;
    },
    wiki: () => fs.readFile(path.join(vault, wiki), "utf8"),
    write: async (relative: string, text: string) => { await fs.mkdir(path.dirname(path.join(vault, relative)), { recursive: true }); await fs.writeFile(path.join(vault, relative), text); },
    setDecoyText: (text: string) => fs.writeFile(path.join(vault, other), `# 第二范围\n${text}。这篇不相关资料专门检测确认语被拿去检索。\n`),
    compactBeforeReopen: async () => {
      await bundle.runtime.releaseConversation("followup");
      const conversation = (await catalog.get("followup"))!;
      const manager = SessionManager.open(conversation.sessionFile!);
      const keep = manager.getBranch().findLast(entry => entry.type === "message" && entry.message.role === "assistant");
      assert.ok(keep?.type === "message" && keep.message.role === "assistant");
      manager.appendCompaction("已保存首段拆解，继续同一原文版本。", keep.id, 120_000);
      assert.equal(manager.buildSessionContext().messages.some(message => message.role === "toolResult" && message.toolName === "note_read"), false);
      persistPiActiveLeaf({ sessionRoot: catalog.sessionRootPath, sessionManager: manager });
    },
    reopen: async () => { await bundle.runtime.shutdown(); bundle = await createPiProductionRuntimeBundle(plugin, localData); observeRawQueries(); },
    close: async () => { await bundle.runtime.shutdown(); unbind(); await new Promise<void>(resolve => server.close(() => resolve())); },
    interruptConfirmation: async () => {
      const start = bodies.length;
      blockNextRequest = true;
      const handle = await bundle.runtime.submit({ conversationId: "followup", text: confirmation, submittedAt: Date.now(), permission: "workspace-write",
        runtimeProviderId: provider.runtimeProviderId, modelId: provider.models[0].id, reasoning: "none", memoryMode: "no_memory" });
      for (let count = 0; bodies.length === start && count < 100; count++) await new Promise(resolve => setTimeout(resolve, 10));
      assert.ok(bodies.length > start, "the confirmation was accepted and its provider request began before interruption");
      await bundle.runtime.abort("followup");
      const result = await handle.result; runs.push({ text: confirmation, result }); return result;
    },
    runScripted: async (text: string, extra: Partial<PiChatSubmitRequest>, next: (body: ScriptBody, tool: ScriptTool, call: number) => ReturnType<ScriptTool> | ReturnType<ScriptTool>[] | undefined) => {
      let call = 0;
      const tool: ScriptTool = (name, args) => ({ id: `v9-${++callNumber}`, type: "function", function: { name, arguments: JSON.stringify(args) } });
      scriptedReply = (body) => {
        const requested = next(body, tool, call++);
        return requested ? { role: "assistant", content: null, tool_calls: Array.isArray(requested) ? requested : [requested] } : { role: "assistant", content: "本轮依据工具真实结果结束。" };
      };
      try {
        const handle = await bundle.runtime.submit({ conversationId: "followup", text, submittedAt: Date.now(), permission: "workspace-write",
          runtimeProviderId: provider.runtimeProviderId, modelId: provider.models[0].id, reasoning: "none", memoryMode: "no_memory", ...extra });
        return await handle.result;
      } finally { scriptedReply = undefined; }
    },
    run: async (text: string, extra: Partial<PiChatSubmitRequest> = {}, maintainSource?: string | readonly string[], stages: "all" | "diary" | "plan" | "resume" | "invalid-write" | "inspect" | "resume-only" | "bad-decompose" | "bad-plan" | "omitted-aliases" | "omitted-root-source-paths" | "narrowed-write-root" | "concurrent-write" | "unread-sections" | "stale-region" = "all") => {
      const requestStart = bodies.length;
      const toolCall = (name: string, args: object) => {
        let parameters=args;
        if(name==="knowledge_maintain"&&(stages==="omitted-root-source-paths" || stages==="diary"))parameters=Object.fromEntries(Object.entries(args).filter(([key])=>key!=="sourcePaths"));
        if(name==="knowledge_maintain"&&stages==="narrowed-write-root"&&(args as {stage?:string}).stage==="write")parameters={...args,sourcePaths:[typeof maintainSource==="string"?maintainSource:maintainSource![0]]};
        return { id: `v9-${++callNumber}`, type: "function", function: { name, arguments: JSON.stringify(parameters) } };
      };
      let maintenanceCallId: string | undefined;
      if (maintainSource) {
        const paths = typeof maintainSource === "string" ? [maintainSource] : maintainSource;
        const before = await fs.readFile(path.join(vault, wiki), "utf8");
        replies.push({ role: "assistant", content: null, tool_calls: [...paths.map(relativePath => toolCall("note_read", { relativePath })), ...(stages === "unread-sections" ? [] : [toolCall("note_read", { relativePath: wiki })])] });
        const units = await Promise.all(paths.map(async (sourcePath, index) => fixtureKnowledgeUnit(`source-${index}`, sourcePath, await fs.readFile(path.join(vault, sourcePath), "utf8").catch(() => ""), before.match(/^#\s+(.+)$/mu)?.[1] ?? "合成知识点")));
        const decomposition = toolCall("knowledge_maintain", { stage: "decompose", sourcePaths: paths, decompositions: paths.map((sourcePath, index) => ({ sourcePath, summary: `合成摘要 ${sourcePath}`, units: [stages === "omitted-aliases" ? Object.fromEntries(Object.entries(units[index]).filter(([key]) => key !== "aliases")) : units[index]] })) });
        const plan = toolCall("knowledge_maintain", { stage: "plan", sourcePaths: paths, writingPlan: [{ id: "summary", targetPath: wiki, sourcePaths: paths, knowledge: { unitIds: units.map(unit => unit.id), decision: { kind: "same_point", reason: "合成夹具：维护同一主题原有页以验证范围继承", candidatePath: wiki } }, expectedTarget: { kind: "file", contentRevision: `sha256:${createHash("sha256").update(before).digest("hex")}` } }] });
        const snapshot = createMaintenanceSectionSnapshot(before), intro = snapshot.regions.find(region => region.kind === "introduction")!;
        if (stages === "concurrent-write") { conflictRegionId = intro.id; injectUserEdit = true; }
        const sections = toolCall("knowledge_maintain", { stage: "sections", sourcePaths: paths, targetPath: wiki });
        const maintenance = toolCall("knowledge_maintain", { stage: "write", sourcePaths: paths, pageId: "summary", sectionPatches: [{ regionId: stages === "invalid-write" ? "invalid-region" : stages === "stale-region" ? conflictRegionId! : intro.id, operation: "replace", content: paths.map(selected => `已整理 [[${selected}|原始资料]]。`).join("\n") + "\n\n" }] });
        const resume = toolCall("knowledge_maintain", { stage: "resume", sourcePaths: paths });
        const inspect = toolCall("knowledge_maintain", { stage: "inspect", sourcePaths: paths, view: "pages" });
        const badDecompose = toolCall("knowledge_maintain", { stage: "decompose", sourcePaths: paths, debugPayload: "DO_NOT_ECHO_THIS_BODY".repeat(5_000), decompositions: [{ sourcePath: paths[0], summary: 123, units: [{ id: 1, type: "unknown", title: null, domain: "", aliases: null, points: [], evidence: [{ sourcePath: 1, sourceRevision: 5, quote: [] }] }, "old string"] }] });
        const badPlan = toolCall("knowledge_maintain", { stage: "plan", sourcePaths: paths, extra: "DO_NOT_ECHO_THIS_BODY".repeat(5_000), writingPlan: [{ id: "p1", targetPath: wiki, sourcePaths: paths, summary: "unknown extra", unitIds: ["source-0"], expectedTarget: { kind: "file" }, knowledge: { unitIds: [], decision: null } }] });
        const ordered = stages === "bad-decompose" ? [badDecompose] : stages === "bad-plan" ? [badPlan] : stages === "inspect" ? [inspect] : stages === "resume-only" ? [resume] : stages === "unread-sections" ? [sections] : stages === "diary" ? [decomposition, inspect, plan, sections, maintenance] : stages === "plan" ? [decomposition, plan] : stages === "resume" || stages === "stale-region" ? [resume, sections, maintenance] : [decomposition, plan, sections, maintenance];
        maintenanceCallId = ordered.at(-1)!.id;
        for (const stage of ordered) replies.push({ role: "assistant", content: null, tool_calls: [stage] });
      }
      replies.push({ role: "assistant", content: maintainSource ? "本轮依据工具真实结果结束。" : "建议按现有知识库结构整理，等待确认后再执行。" });
      const handle = await bundle.runtime.submit({ conversationId: "followup", text, submittedAt: Date.now(), permission: "workspace-write",
        runtimeProviderId: provider.runtimeProviderId, modelId: provider.models[0].id, reasoning: "none", memoryMode: "no_memory", ...extra });
      const result = await handle.result;
      assert.equal(replies.length, 0, "the production runtime consumed exactly the planned provider replies");
      const tool = bodies.slice(requestStart).flatMap(body => body.messages).filter((message: any) => message.role === "tool" && message.tool_call_id === maintenanceCallId).at(-1);
      if (maintainSource) {
        assert.ok(tool, "the production Tool result reached the provider");
        const conversation = (await catalog.get(extra.conversationId ?? "followup"))!;
        const inspection = inspectPiSessionJsonl({ sessionRoot: catalog.sessionRootPath, sessionFile: conversation.sessionFile! });
        assert.ok(inspection.valid);
        const receipt = inspection.entries.find(entry => entry.type === "message" && entry.message.role === "toolResult" && entry.message.toolCallId === maintenanceCallId);
        assert.ok(receipt?.type === "message" && receipt.message.role === "toolResult");
        tool.isError = receipt.message.isError;
        tool.userReceipt = (receipt.message.details as { userReceipt?: unknown } | undefined)?.userReceipt;
      }
      const outcome = { text, result, tool }; runs.push(outcome); return outcome;
    }
  };
}
