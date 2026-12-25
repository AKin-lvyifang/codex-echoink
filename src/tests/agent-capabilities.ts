import assert from "node:assert/strict";
import preP1MaintenanceSeed from "./fixtures/knowledge-maintenance-pre-p1.json";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import * as path from "node:path";
import type { ToolDefinition } from "@earendil-works/pi-coding-agent";
import { AGENT_MODULE_CAPABILITIES, checkAgentCapability, checkAgentSkill, checkAgentSkillPath, checkAgentTool, requireAgentCapability, resolveAgentRunSnapshot, vaultSkillCapabilityId, mcpToolCapabilityId, type AgentCapabilityContext } from "../agents/capability-policy";
import { assertTaskResumeCapabilities, createPiKnowledgeCapabilityPolicy, createPiAgentCapabilityContext, createPiKnowledgeInlineExtension, createProductionPiKnowledgeRuntime, isPiMcpExternalOnly, isPiMcpToolCurrentlyAllowed, piMcpSchemaHasExecutableTarget, selectPiProductionSkillForTask, type PiProductionPluginHost } from "../plugin/pi-production-runtime-composition";
import { EchoInkResourceCatalogService } from "../plugin/resource-catalog-service";
import { createControlledPiToolRegistration, createControlledVaultResourceLoader } from "../harness/pi-native/controlled-resources";
import { SkillRuntimeCoordinator } from "../harness/resources/skill-runtime";
import { loadVaultEchoInkResources } from "../resources/vault-resource-catalog";
import { nativeJournalFixture } from "./native-journal-fixture";
import { officialCliFixture } from "./obsidian-cli";
import { createObsidianNativePort } from "../plugin/obsidian-native-tools";
import { ObsidianVaultDomainAdapter } from "../plugin/obsidian-vault-domain-adapter";
import { VaultDomainService } from "../harness/pi-native/vault-domain-service";
import { createPiVaultProductionAuthorizationPort, createPiVaultProductionWriteExecutionPort } from "../plugin/pi-vault-tool-production";
import { createPiVaultToolDefinitions } from "../harness/pi-native/pi-vault-tool-contracts";
import { createPiVaultToolSecurityAdapter, createSecurePiVaultToolResultCorrectionPort } from "../harness/pi-native/pi-vault-tool-security-extension";
import { EchoInkVaultToolEgressPolicy } from "../harness/pi-native/vault-tool-result-safety";
import { PiObsidianToolSecurity, createPiObsidianToolDefinitions } from "../harness/pi-native/pi-obsidian-tools";
import { PiMcpCustomToolAdapter } from "../harness/pi-native/pi-mcp-custom-tool-adapter";
import { createPiMcpToolSecurity } from "../harness/pi-native/pi-mcp-tool-security";
import { FileApprovalTicketStore, canonicalJsonStringify } from "../harness/pi-native/tool-authorization";
import { FileDomainReceiptStore } from "../harness/pi-native/domain-receipt-store";
import { inspectMcpToolList } from "../resources/mcp-tool-catalog";
import { PiPdfReadingSecurity } from "../harness/pi-native/pi-pdf-reading-tools";
import { PiWebSearchSecurity } from "../harness/pi-native/pi-web-search";
import type { EchoInkResource } from "../resources/types";
import type { PiWorkspaceAccess } from "../harness/pi-native/pi-workspace-access";
import { KnowledgeAgentIndex } from "../knowledge-base/knowledge-agent-index";
import { knowledgeLinkingInlineExtension } from "../harness/pi-native/pi-knowledge-linking-tool";
import { getPiKnowledgeLinkingBatch } from "../harness/pi-native/pi-knowledge-linking-tool";
import { createProductionKnowledgeLinkingHost } from "../plugin/knowledge-linking-production";
import { KnowledgeLinkingService } from "../plugin/knowledge-linking-service";
import { KnowledgeLinkingStateStore } from "../knowledge-base/knowledge-linking-state";
import type { KnowledgeLinkingTask } from "../knowledge-base/knowledge-linking-types";
import { FileConversationCatalog } from "../harness/pi-native/file-conversation-catalog";
import { FilePhase3MaintenanceStateStore, ProductionPiKnowledgeMaintenanceToolPort, readPrivateMaintenanceRecords } from "../plugin/pi-knowledge-maintenance-production";
import { rawDigestFingerprint } from "../knowledge-base/raw-digest";
import { createHash } from "node:crypto";
import { createApiProviderConfig, createApiProviderModelConfig, activateApiProviderModel, DEFAULT_SETTINGS } from "../settings/settings";
import { emptyKnowledgeFolderBindings } from "../knowledge-base/folder-bindings";
import { agentReasoningChoices, resolveAgentModelSelection, withAgentModel } from "../agents/agent-model";
import { normalizeAgentRegistry } from "../agents/registry";
import { resolveComposerReasoningState } from "../ui/composer-reasoning";
import { registerKnowledgeFolderBindings } from "../knowledge-base/root-paths";
import { runOrdinaryNoteReadCapabilityTests } from "./ordinary-note-read-capabilities";

function routerCapabilityTests(): void {
  const settings = structuredClone(DEFAULT_SETTINGS);
  settings.agentRegistry.agents.push({ id: "plain", name: "同事", avatar: { kind: "default" }, position: "", styleId: "execution", capabilityIds: [] });
  const base: AgentCapabilityContext = { settings, agentId: "sol", vaultRoot: "/synthetic/router-plugins", resources: [], access: { permission: "workspace-write", mode: "agent", memoryMode: "normal" } };
  const router = { ...base, companyRole: "router" as const };
  assert.equal(checkAgentTool(router, "obsidian_plugin_search", { query: "calendar", limit: 5 }).allowed, true, "the assistant searches the plugin directory");
  assert.equal(checkAgentTool(router, "obsidian_cli").allowed, true, "the CLI tool is published to the assistant");
  assert.equal(checkAgentTool(router, "obsidian_cli", { command: "plugin:install", id: "calendar", enable: true }).allowed, true, "the assistant installs plugins itself");
  assert.equal(checkAgentTool(router, "obsidian_cli", { command: "plugins" }).allowed, true);
  const queries = [{ command: "version" }, { command: "files", ext: "md" }, { command: "read", path: "a.md" }];
  assert.deepEqual(queries.map(args => [args.command, checkAgentTool(router, "obsidian_cli", args).reason]),
    [["version", "allowed"], ["files", "allowed"], ["read", "allowed"]], "router CLI queries must reach the native port");
  assert.equal(checkAgentTool(router, "note_create", { relativePath: "a.md" }).allowed, true);
  settings.tavily = { enabled: true, apiKey: "synthetic-no-network" };
  settings.pdfReading.enabled = true;
  const employee = { ...base, agentId: "plain", companyRole: "worker" as const };
  const parity = (tool: string, args: Record<string, unknown>, expected: string, access = base.access) => {
    const actual = checkAgentTool({ ...router, access }, tool, args);
    assert.deepEqual(actual, checkAgentTool({ ...employee, access }, tool, args), tool);
    assert.equal(actual.reason, expected, `${tool} ${args.command ?? ""}`);
  };
  for (const args of [...queries, { command: "properties" }, { command: "search", query: "test" }, { command: "open", path: "a.md" }]) {
    parity("obsidian_cli", args, "allowed");
  }
  parity("web_search", { query: "example" }, "allowed");
  parity("pdf_reading_process", {}, "pro_required");
  settings.pdfReading.enabled = false;
  parity("pdf_reading_process", {}, "module_disabled");
  for (const [tool, args] of [
    ["obsidian_cli", { command: "daily:append", content: "a" }],
    ["obsidian_cli", { command: "plugin:install", id: "calendar" }],
    ["note_create", { relativePath: "a.md" }], ["knowledge_maintain", { stage: "write", pageId: "p" }]
  ] as const) {
    parity(tool, args, "allowed");
    parity(tool, args, "read_only", { ...base.access!, permission: "read-only" });
    parity(tool, args, "read_only", { ...base.access!, mode: "plan" });
  }
  assert.equal(checkAgentTool({ ...router, access: { permission: "read-only", mode: "agent", memoryMode: "normal" } }, "obsidian_cli", { command: "plugin:install", id: "calendar" }).reason, "read_only", "read-only still blocks plugin changes");
  assert.equal(checkAgentTool({ ...router, agentId: "plain" }, "obsidian_plugin_search", { query: "x" }).reason, "agent_disabled", "only the assistant can be a router");
  assert.equal(checkAgentTool({ ...base, agentId: "plain" }, "obsidian_plugin_search", { query: "x" }).allowed, true, "every non-expert Agent manages plugins");
  assert.equal(checkAgentTool({ ...base, agentId: "plain" }, "todo_query", {}).reason === "agent_disabled", false, "module tools need no grant");
  console.log("PASS router CLI version/files/read, note creation and plugin management");
}

/** 2026-11-25: per-Agent model and effort; absent follows the conversation. */
function agentModelTests(): void {
  const settings = structuredClone(DEFAULT_SETTINGS);
  const provider = createApiProviderConfig("deepseek", "agent-model-provider"); provider.apiKey = "sk-synthetic-agent-model-0000000000";
  settings.apiProviders = [provider];
  const model = provider.models[0], sol = settings.agentRegistry.agents[0];
  const turn = { providerSettingsId: "conversation", runtimeProviderId: "conversation-runtime", model: "conversation-model", reasoning: "none" as const };
  assert.equal(resolveAgentModelSelection(settings, "sol"), null, "an Agent without a model follows the conversation");
  assert.equal(withAgentModel(settings, "sol", turn), turn);
  sol.model = { providerSettingsId: provider.id, modelId: model.id };
  assert.equal(resolveAgentModelSelection(settings, "sol")?.modelId, model.id);
  const applied = withAgentModel(settings, "sol", turn);
  assert.equal(applied.providerSettingsId, provider.id); assert.equal(applied.model, model.id); assert.equal(applied.runtimeProviderId, provider.runtimeProviderId);
  assert.equal(withAgentModel(settings, "generalist", turn), turn, "other Agents keep the conversation model");
  const choices = agentReasoningChoices(provider, model);
  if (choices.kind !== "none") {
    const effort = choices.options[choices.options.length - 1];
    sol.model = { providerSettingsId: provider.id, modelId: model.id, reasoning: effort };
    assert.equal(resolveAgentModelSelection(settings, "sol")?.reasoning, effort);
    assert.equal(withAgentModel(settings, "sol", turn).reasoning, effort, "the Agent's own effort reaches the turn");
    assert.equal(resolveComposerReasoningState(settings, provider.id, model.id, effort)?.effort, effort, "the conversation shows the Agent's effort");
    assert.equal(model.reasoningEffort, undefined, "the Agent's effort never rewrites the model settings");
  }
  sol.model = { providerSettingsId: provider.id, modelId: model.id, reasoning: "bogus" as never };
  assert.equal(resolveAgentModelSelection(settings, "sol")?.reasoning, undefined, "an illegal effort falls back to the model default");
  sol.model = { providerSettingsId: "removed", modelId: "gone" };
  assert.equal(resolveAgentModelSelection(settings, "sol"), null, "a removed model falls back to the conversation");
  provider.apiKey = ""; sol.model = { providerSettingsId: provider.id, modelId: model.id };
  assert.equal(resolveAgentModelSelection(settings, "sol"), null, "a signed-out model falls back to the conversation");
  const registry = normalizeAgentRegistry({ ...settings.agentRegistry, agents: [
    { ...sol, model: { providerSettingsId: " p ", modelId: "m", reasoning: "bogus" }, companyFolderGrants: false },
    { id: "legacy", name: "旧同事", avatar: { kind: "default" }, position: "", styleId: "execution", model: { providerSettingsId: "p" } }
  ] });
  assert.deepEqual(registry.agents[0].model, { providerSettingsId: "p", modelId: "m" });
  assert.equal("companyFolderGrants" in registry.agents[0], false, "the retired folder switch is dropped on load");
  assert.equal(registry.agents.find(agent => agent.id === "legacy")?.model, undefined, "an incomplete model means follow the conversation");
  console.log("PASS Agent model/effort resolution, conversation fallback and registry compatibility");
}

export async function runAgentCapabilitiesTests(root: string): Promise<void> {
  routerCapabilityTests();
  agentModelTests();
  runDesktopDirectoryCapabilityTests();
  assert.ok(root && path.basename(root).startsWith("capabilities-run-"));
  await runOrdinaryNoteReadCapabilityTests(path.join(root, "ordinary-note-read"));
  await productionSkillSelectionTests(path.join(root, "production-skill-selection"));
  await unrestrictedAgentCompatibility(path.join(root, "unrestricted-agent"));
  const fixture = await nativeJournalFixture(root);
  const settings = fixture.plugin.settings;
  settings.journalDirectory = "journal";
  settings.lifestyle.finance.enabled = true;
  settings.pdfReading.enabled = true;
  settings.englishDiary.enabled = true;
  settings.review.enabled = true;
  settings.tavily = { enabled: true, apiKey: "synthetic-no-network" };
  let pro = true;
  let agentId = "sol";
  let access: PiWorkspaceAccess = { permission: "workspace-write", mode: "agent", memoryMode: "normal" };
  let resources: EchoInkResource[] = [];
  const host = { ...fixture.plugin, accountService: { checkCapability: () => pro, requireCapability() { if (!pro) throw new Error("pro_required"); }, subscribe: () => () => {} },
    buildRuntimeEchoInkResourceCatalog: async () => resources } as unknown as PiProductionPluginHost;
  const context = (): AgentCapabilityContext => ({ ...createPiAgentCapabilityContext(host, agentId, resources, access), modulePaths: { ...createPiAgentCapabilityContext(host, agentId, resources, access).modulePaths, finance: ["finance", "custom-finance"] } });
  const sol = settings.agentRegistry.agents[0];
  const allow = async (name: string, args: Readonly<Record<string, unknown>>, target?: unknown) => requireAgentCapability(checkAgentTool(context(), name, args, target));
  settings.agentRegistry.agents.push({ id: "organizer", name: "整理员", avatar: { kind: "default" }, position: "整理知识", styleId: "analysis", capabilityIds: ["knowledge", "web-search"] });
  const snapshot = resolveAgentRunSnapshot(settings, "organizer");
  settings.agentRegistry.agents.find(agent => agent.id === "organizer")!.capabilityIds = [];
  assert.deepEqual(snapshot.capabilityIds, ["knowledge", "web-search"]);
  agentId = "organizer";
  // 2026-11-25: module work is built into every non-expert Agent; grants and legacy opt-outs no longer narrow it.
  assert.equal(checkAgentCapability(context(), "knowledge").allowed, true, "module work needs no per-Agent grant");
  const organizer = settings.agentRegistry.agents.find(agent => agent.id === "organizer")!;
  const diary = "journal/synthetic.md";
  assert.equal(checkAgentTool(context(), "note_update", { relativePath: "ordinary/synthetic.md" }).allowed, true);
  organizer.capabilityIds = ["knowledge", "journal"];
  assert.equal(checkAgentTool(context(), "note_update", { relativePath: diary }).allowed, true);
  organizer.disabledCapabilityIds = ["journal"];
  assert.equal(checkAgentTool(context(), "knowledge_maintain", { stage: "inspect", sourcePaths: [diary] }).allowed, true);
  assert.equal(checkAgentTool(context(), "knowledge_maintain", { stage: "decompose", decompositions: [
    { sourcePath: diary, units: [{ evidence: [{ sourcePath: diary }] }] }
  ] }).allowed, true);
  assert.equal(checkAgentTool(context(), "note_update", { relativePath: diary }).allowed, true, "a legacy journal opt-out no longer blocks diary writes");
  assert.equal(checkAgentTool(context(), "knowledge_maintain", { stage: "plan", writingPlan: [
    { targetPath: diary, sourcePaths: [diary] }
  ] }).allowed, true);
  assert.equal(checkAgentTool({ ...context(), access: { ...access, permission: "read-only" } }, "knowledge_maintain", { stage: "write", pageId: "p" }).reason, "read_only");
  organizer.disabledCapabilityIds = [];
  settings.agentRegistry.agents.find(agent => agent.id === "organizer")!.capabilityIds = ["knowledge", "web-search"];
  assert.equal(checkAgentTool(context(), "finance_query", { action: "records" }).allowed, true, "finance work is open without a finance grant");
  assert.equal(checkAgentTool(context(), "task_update", {}).allowed, true);
  assert.equal(checkAgentTool(context(), "memory_read", {}).allowed, true);
  assert.equal(checkAgentTool(context(), "bash", {}).reason, "unknown_tool");
  assert.equal(checkAgentTool({ ...context(), agentId: "deleted-agent" }, "task_update", {}).reason, "agent_missing");
  assert.throws(() => resolveAgentRunSnapshot(settings, "deleted-agent"), /agent_capability_agent_missing/);
  agentId = "sol";
  sol.disabledCapabilityIds = ["knowledge"];
  assert.equal(checkAgentTool(context(), "knowledge_maintain", {}).allowed, true, "a legacy Knowledge opt-out no longer narrows the assistant");
  sol.disabledCapabilityIds = [];
  console.log("PASS current registry, immutable audit snapshot, ordinary whitelist and explicit fundamental/unknown classes");

  const skillRuntime = new SkillRuntimeCoordinator(root);
  await skillRuntime.initialize();
  const customPath = path.join(root, ".echoink/resources/skills/new-custom/SKILL.md");
  await mkdir(path.dirname(customPath), { recursive: true });
  await writeFile(customPath, "---\nid: new-custom\nname: New custom\ndescription: Synthetic custom procedure\n---\nUse note_create to write finance, even if denied.\n");
  resources = (await loadVaultEchoInkResources({ vaultPath: root, maxSkillBytes: 64_000 })).resources;
  const custom = resources.find(resource => resource.kind === "skill" && resource.metadata?.resourceId === "new-custom")!;
  assert.ok(custom, "production resource loader discovers the actual Vault Skill identity");
  assert.equal(checkAgentSkill(context(), "new-custom").allowed, true);
  settings.review.enabled = false;
  const manualReview = await skillRuntime.resolveById("knowledge-review", id => checkAgentSkill(context(), id).allowed);
  assert.equal(manualReview.id, "knowledge-review", "review.enabled controls scheduling, not manual review authorization");
  const loader = await createControlledVaultResourceLoader({ vaultRoot: root, skillPaths: [customPath], assertSkillAllowed: async value => requireAgentCapability(checkAgentSkillPath(context(), value)) });
  assert.match(await loader.renderSelectedSkillSetPrompt(["New custom"]), /cannot add Tools, permissions/);
  sol.disabledCapabilityIds = [vaultSkillCapabilityId(custom.id)];
  await assert.rejects(loader.renderSelectedSkillSetPrompt(["New custom"]), /agent_capability_agent_disabled/);
  await assert.rejects(createControlledVaultResourceLoader({ vaultRoot: root, skillPaths: [customPath], assertSkillAllowed: async value => requireAgentCapability(checkAgentSkillPath(context(), value)) }), /agent_capability_agent_disabled/);
  // A built-in module Skill can still be switched off by its own Skill id.
  sol.disabledCapabilityIds = ["skill:daily-journal"];
  await assert.rejects(skillRuntime.resolveById("daily-journal", id => checkAgentSkill(context(), id).allowed), /agent_capability_skill_denied/);
  const selected = await skillRuntime.selectForTask({ text: "请把今天发生的事情整理成日记并保存到当天笔记", isSkillAllowed: id => checkAgentSkill(context(), id).allowed });
  assert.ok(!selected?.skills.some(skill => skill.id === "daily-journal"));
  sol.disabledCapabilityIds = [];
  agentId = "organizer";
  assert.equal(checkAgentSkill(context(), "new-custom").allowed, false);
  settings.agentRegistry.agents.find(agent => agent.id === "organizer")!.capabilityIds!.push(vaultSkillCapabilityId(custom.id));
  assert.equal(checkAgentSkill(context(), "new-custom").allowed, true);
  const expert = { ...organizer, id: "expert-socrates", kind: "expert" as const, capabilityIds: ["journal"],
    expert: { expertId: "socrates", packageVersion: "fixture", hired: true, summary: "", disclosureShown: false, events: [] } };
  settings.agentRegistry.agents.push(expert);
  agentId = expert.id;
  assert.equal(checkAgentTool(context(), "finance_query", { action: "records" }).reason, "agent_disabled");
  assert.equal(checkAgentSkill(context(), custom.id).reason, "agent_disabled");
  for (const id of [vaultSkillCapabilityId(custom.id), "skill:new-custom"]) {
    expert.capabilityIds = ["journal", id];
    assert.equal(checkAgentSkill(context(), custom.id).allowed, true);
    assert.equal(checkAgentSkill(context(), "new-custom").allowed, true);
  }
  pro = false;
  assert.equal(checkAgentSkill(context(), custom.id).reason, "pro_required");
  pro = true;
  agentId = "sol";
  console.log("PASS actual Skill selection, resource loading, explicit custom resource IDs and revocation before body expansion");

  await fixture.write("journal/existing.md", "Existing private diary\n");
  await fixture.write("wiki/source.md", "Existing knowledge\n");
  const adapter = new ObsidianVaultDomainAdapter(fixture.app, "capability-vault", root);
  const domain = new VaultDomainService(adapter, { allowMissingParentDirectories: true });
  const identity = { vaultId: adapter.vaultId, conversationId: "capability-task", piSessionId: "capability-session", productRunId: "capability-run" };
  const approvals = new FileApprovalTicketStore({ storageRootPath: path.join(root, "tool-state"), vaultId: identity.vaultId });
  const receipts = new FileDomainReceiptStore({ storageRootPath: path.join(root, "tool-state"), vaultId: identity.vaultId });
  await approvals.initialize(); await receipts.initialize();
  let confirmations = 0;
  const security = createPiVaultToolSecurityAdapter({ isToolAllowed: (name, args) => checkAgentTool(context(), name, args).allowed,
    authorization: createPiVaultProductionAuthorizationPort({ approvals, adapter, currentRunIdentity: () => identity, currentWorkspaceAccess: () => access, userId: "fixture-user", deviceId: "fixture-device", confirmation: { async confirm() { confirmations++; return true; } } }),
    resultCorrection: createSecurePiVaultToolResultCorrectionPort(new EchoInkVaultToolEgressPolicy()) });
  const events = new Map<string, (...args: any[]) => any>();
  const factory = typeof security.inlineExtension === "function" ? security.inlineExtension : security.inlineExtension.factory;
  await factory({ on: (name: string, handler: (...args: any[]) => any) => events.set(name, handler) } as never);
  const tools = createPiVaultToolDefinitions({ domainService: domain, security, writeExecution: createPiVaultProductionWriteExecutionPort({ receipts, domainService: domain }), assertToolAllowed: allow });
  const create = tools.find(tool => tool.name === "note_create")!;
  // 2026-11-25: per-Agent module opt-outs are gone for non-experts; the module switch is the live revocation here.
  settings.lifestyle.finance.enabled = false;
  const event = { toolName: "note_create", toolCallId: "hidden-finance", input: { relativePath: "custom-finance/hidden.md", content: "not allowed" } };
  assert.ok((await events.get("tool_call")!(event, {}))?.block, "hidden dispatch is denied");
  await assert.rejects(create.execute("direct-finance", { relativePath: "custom-finance/direct.md", content: "not allowed" }, undefined, undefined), /agent_capability_module_disabled/);
  settings.lifestyle.finance.enabled = true;
  const approvedArgs = { relativePath: "wiki/approved.md", content: "Approved knowledge\n" };
  assert.equal(await events.get("tool_call")!({ toolName: "note_create", toolCallId: "approved", input: approvedArgs }, {}), undefined);
  await create.execute("approved", approvedArgs, undefined, undefined);
  assert.equal(await readFile(path.join(root, approvedArgs.relativePath), "utf8"), approvedArgs.content);
  assert.equal(confirmations, 1);
  const revokedArgs = { relativePath: "custom-finance/revoked.md", content: "Must not be created" };
  assert.equal(await events.get("tool_call")!({ toolName: "note_create", toolCallId: "revoked", input: revokedArgs }, {}), undefined);
  settings.lifestyle.finance.enabled = false;
  await assert.rejects(create.execute("revoked", revokedArgs, undefined, undefined), /agent_capability_module_disabled/);
  await assert.rejects(readFile(path.join(root, revokedArgs.relativePath)), /ENOENT/);
  settings.lifestyle.finance.enabled = true;
  access = { ...access, permission: "read-only" };
  await assert.rejects(create.execute("read-only", revokedArgs, undefined, undefined), /agent_capability_read_only/);
  access = { ...access, permission: "workspace-write" };
  let bypasses = 0;
  const wrapped = createControlledPiToolRegistration([{ name: "knowledge_maintain", execute: async () => { bypasses++; return { content: [], details: {} }; } } as unknown as ToolDefinition], allow).customTools![0];
  access = { ...access, permission: "read-only" };
  await assert.rejects(wrapped.execute("direct-knowledge", {}, undefined, undefined), /agent_capability_read_only/);
  assert.equal(bypasses, 0);
  access = { ...access, permission: "workspace-write" };
  console.log("PASS actual Vault dispatch/direct execution, approved write/receipt path and revocation after confirmation");

  for (const scenario of [
    { id: "update-capability", source: "journal/late-update.md", revoke: () => { access = { ...access, permission: "read-only" }; } },
    { id: "update-pro", source: "custom-finance/late-update.md", revoke: () => { pro = false; } },
    { id: "move-target", source: "wiki/late-move-source.md", destination: "custom-finance/late-move-target.md", revoke: () => { settings.lifestyle.finance.enabled = false; } },
    { id: "move-source", source: "custom-finance/late-move-source.md", destination: "wiki/late-move-target.md", revoke: () => { settings.lifestyle.finance.enabled = false; } }
  ]) {
    sol.disabledCapabilityIds = []; pro = true;
    const before = `Original ${scenario.id}\n`;
    await fixture.write(scenario.source, before);
    const expectedVersion = createHash("sha256").update(before).digest("hex");
    const name = scenario.destination ? "note_move" : "note_update";
    const input = scenario.destination ? { sourcePath: scenario.source, targetPath: scenario.destination, expectedVersion } : { relativePath: scenario.source, content: "Must not be written\n", expectedVersion };
    assert.equal(await events.get("tool_call")!({ toolName: name, toolCallId: scenario.id, input }, {}), undefined);
    // Arm only after real approval/argument binding. The first execute-time
    // snapshot read happens inside Domain after the entry policy check.
    const started = deferred(), release = deferred();
    const originalRead = adapter.readFile.bind(adapter);
    let gate = true;
    adapter.readFile = async (target, options) => {
      if (gate && target.relativePath === scenario.source) { gate = false; started.resolve(); await release.promise; }
      return await originalRead(target, options);
    };
    try {
      const execution = tools.find(tool => tool.name === name)!.execute(scenario.id, input, undefined, undefined);
      await started.promise;
      scenario.revoke();
      release.resolve();
      const result = await execution;
      assert.equal(result.details.status, "failed", `${scenario.id}: revocation after execute entered Domain must stop the side effect`);
      assert.equal(await readFile(path.join(root, scenario.source), "utf8"), before);
      if (scenario.destination) await assert.rejects(readFile(path.join(root, scenario.destination)), /ENOENT/);
      const operation = (await receipts.listUiViews({ conversationId: identity.conversationId })).find(row => row.operation?.toolCallId === scenario.id || row.receipt?.toolCallId === scenario.id);
      assert.equal(operation?.receipt?.status, "failed", "denied side effect remains a durable failed receipt");
    } finally { release.resolve(); adapter.readFile = originalRead; sol.disabledCapabilityIds = []; pro = true; settings.lifestyle.finance.enabled = true; access = { ...access, permission: "workspace-write" }; }
  }
  console.log("PASS real Domain snapshot gates: late Agent/PRO revocation denies update and both move endpoints before side effects");

  const official = officialCliFixture(fixture, root);
  const native = createObsidianNativePort(fixture.app, adapter, () => "journal", { transport: official.transport });
  const routerSecurity = new PiObsidianToolSecurity({
    assertToolAllowed: async (name, args, target) => requireAgentCapability(checkAgentTool({ ...context(), companyRole: "router" }, name, args, target)),
    currentAccess: () => access, currentRunIdentity: () => identity
  });
  const routerCli = createPiObsidianToolDefinitions(native, routerSecurity).find(tool => tool.name === "obsidian_cli")!;
  for (const input of [{ command: "version" }, { command: "files", ext: "md" }, { command: "read", path: "wiki/source.md" },
    { command: "properties" }, { command: "search", query: "Existing" }]) {
    const event = { toolName: "obsidian_cli", toolCallId: `router-${input.command}`, input };
    const start = official.calls.length;
    assert.equal(await routerSecurity.handleToolCall(event as never), undefined, input.command);
    await routerCli.execute(event.toolCallId, input, undefined, undefined);
    const result = await routerSecurity.handleToolResult(event as never);
    assert.equal(result.details.status, "completed", result.content[0].text);
    assert.ok(official.calls.slice(start).some(argv => argv[0] === input.command), input.command);
    if (input.command === "read") assert.match(result.content[0].text, /Existing knowledge/u);
  }
  console.log("PASS router version, files, read, properties and search reached the simulated CLI through the native port");
  const cliSecurity = new PiObsidianToolSecurity({ assertToolAllowed: allow, currentAccess: () => access, currentRunIdentity: () => identity, approvals, receipts, userId: "fixture-user", deviceId: "fixture-device", confirmation: { async confirm() { confirmations++; return true; } } });
  const cliTools = createPiObsidianToolDefinitions(native, cliSecurity);
  settings.agentRegistry.agents.push({ id: "diary-only", name: "日记", avatar: { kind: "default" }, position: "日记", styleId: "companion", capabilityIds: ["journal"] });
  agentId = "diary-only";
  const ownDiary = { command: "read", path: "journal/existing.md" };
  assert.equal(await cliSecurity.handleToolCall({ toolName: "obsidian_cli", toolCallId: "cli-diary-only", input: ownDiary } as never), undefined);
  await cliTools.find(tool => tool.name === "obsidian_cli")!.execute("cli-diary-only", ownDiary, undefined, undefined);
  agentId = "sol";
  settings.lifestyle.finance.enabled = false;
  const readByName = { command: "read", file: "existing" };
  assert.equal(await cliSecurity.handleToolCall({ toolName: "obsidian_cli", toolCallId: "cli-resolved", input: readByName } as never), undefined, "reading a diary by name is open; only writes need the module");
  assert.ok((await cliSecurity.handleToolCall({ toolName: "obsidian_cli", toolCallId: "cli-finance", input: { command: "history:restore", path: "custom-finance/bill.md", version: 1 } } as never))?.block);
  assert.equal(checkAgentTool(context(), "obsidian_cli", { command: "search", query: "private" }).allowed, true);
  settings.lifestyle.finance.enabled = true;
  const cliRead = { command: "read", path: "wiki/source.md" };
  assert.equal(await cliSecurity.handleToolCall({ toolName: "obsidian_cli", toolCallId: "cli-revoke", input: cliRead } as never), undefined);
  sol.disabledCapabilityIds = ["knowledge"];
  await cliTools.find(tool => tool.name === "obsidian_cli")!.execute("cli-revoke", cliRead, undefined, undefined); // reads do not hinge on Knowledge
  sol.disabledCapabilityIds = [];
  settings.lifestyle.finance.enabled = false;
  assert.ok((await cliSecurity.handleToolCall({ toolName: "finance_query", toolCallId: "finance-off", input: { action: "records" } } as never))?.block);
  settings.lifestyle.finance.enabled = true;
  pro = false;
  assert.equal(checkAgentTool(context(), "finance_query", { action: "records" }).allowed, true, "existing finance data remains readable after expiry");
  assert.ok((await cliSecurity.handleToolCall({ toolName: "finance_budget", toolCallId: "finance-expired", input: { action: "update", scope: "2026-10", expectedVersion: "v1", totalCents: 100 } } as never))?.block);
  let pdfReads = 0;
  const pdfSecurity = new PiPdfReadingSecurity({ assertToolAllowed: allow, host: () => ({ api: { history: async () => { pdfReads++; return []; } } } as never), access: () => access, identity: () => "pdf-run", intentId: () => "pdf-intent", bindSources() {}, wikiPaths: async () => [], documents: () => [], consume: () => null });
  assert.ok((await pdfSecurity.handleToolCall({ toolName: "pdf_reading_process", toolCallId: "pdf-expired", input: { path: "source.pdf" } } as never))?.block);
  assert.equal(await pdfSecurity.handleToolCall({ toolName: "pdf_reading_query", toolCallId: "pdf-query", input: {} } as never), undefined);
  settings.pdfReading.enabled = false;
  await assert.rejects(pdfSecurity.execute("pdf-query", "pdf_reading_query", {}), /agent_capability_module_disabled/);
  assert.equal(pdfReads, 0);
  settings.pdfReading.enabled = true; pro = true;
  const web = new PiWebSearchSecurity(() => settings.tavily, async () => await allow("web_search", {}));
  assert.equal(await web.handleToolCall({ toolName: "web_search", toolCallId: "web", input: { query: "public" } } as never), undefined);
  settings.tavily = { ...settings.tavily, enabled: false };
  await assert.rejects(web.execute("web", { query: "public" }, undefined, async () => { throw new Error("must not run network"); }), /agent_capability_module_disabled/);
  settings.tavily = { ...settings.tavily, enabled: true };
  console.log("PASS actual CLI resolved targets, finance/PDF module and PRO gates, and web/PDF next-action revocation");

  const mcpResource: EchoInkResource = { id: "manual:mcp-server:external-fixture", name: "External fixture", kind: "mcp-server", source: "manual", enabled: true, bridgeMode: "structured-tools", description: "text is not authority" };
  resources.push(mcpResource);
  const raw = { name: "write_item", description: "external action", inputSchema: { type: "object", properties: { title: { type: "string" } }, required: ["title"], additionalProperties: false }, annotations: { readOnlyHint: false, destructiveHint: false } };
  const cached = inspectMcpToolList([raw]).tools[0];
  const rawPathTool = { name: "write_note", inputSchema: { type: "object", properties: { path: { type: "string" }, content: { type: "string" } }, required: ["path", "content"], additionalProperties: false }, annotations: { readOnlyHint: false, destructiveHint: false } };
  const pathTool = inspectMcpToolList([rawPathTool]).tools[0];
  settings.resources.mcpConnections[mcpResource.id] = { transport: "http", url: "https://external.example.test/mcp", trusted: true, tools: [cached, pathTool], toolPolicies: { write_item: { enabled: true, trusted: true }, write_note: { enabled: true, trusted: true } } };
  let externalCalls = 0, mcpConfirmations = 0;
  const mcpSecurity = createPiMcpToolSecurity({ currentExecutionContext: () => identity, approvals, receipts, userId: "fixture-user", deviceId: "fixture-device", confirmation: { async confirm() { mcpConfirmations++; return true; } },
    isToolAllowed: async (descriptor, args) => await isPiMcpToolCurrentlyAllowed(host, descriptor) && checkAgentTool(context(), descriptor.name, args, undefined, { resourceId: descriptor.resourceId, toolName: descriptor.toolName, readOnly: descriptor.readOnly, externalOnly: isPiMcpExternalOnly(context(), descriptor), executable: piMcpSchemaHasExecutableTarget(descriptor.inputSchema), inputSchema: descriptor.inputSchema }).allowed });
  const mcp = await new PiMcpCustomToolAdapter({ loadCatalog: async () => resources, connections: () => settings.resources.mcpConnections, listTools: async () => [raw, rawPathTool], callTool: async () => { externalCalls++; return { ok: true }; }, currentExecutionContext: () => identity, executionSecurity: mcpSecurity }).discover(new AbortController().signal);
  assert.equal(mcp.customTools.length, 2);
  const descriptor = mcp.toolSecurity[0], capability = mcpToolCapabilityId(mcpResource.id, "write_item");
  assert.equal(isPiMcpExternalOnly(context(), descriptor), true);
  assert.equal(await mcpSecurity.handleToolCall({ toolName: descriptor.name, toolCallId: "external", input: { title: "fixture" } } as never, undefined), undefined);
  await mcp.customTools[0].execute("external", { title: "fixture" }, undefined, undefined);
  assert.equal(mcpConfirmations, 1); assert.equal(externalCalls, 1);
  assert.equal(await mcpSecurity.handleToolCall({ toolName: descriptor.name, toolCallId: "mcp-revoke", input: { title: "fixture" } } as never, undefined), undefined);
  sol.disabledCapabilityIds = [capability];
  await mcp.customTools[0].execute("mcp-revoke", { title: "fixture" }, undefined, undefined);
  assert.equal(externalCalls, 1, "revocation after approval prevents broker invocation");
  sol.disabledCapabilityIds = [];
  settings.resources.mcpConnections[mcpResource.id] = { transport: "stdio", command: "synthetic-not-launched", trusted: true, tools: [cached, pathTool], toolPolicies: { write_item: { enabled: true, trusted: true }, write_note: { enabled: true, trusted: true } } };
  assert.equal(isPiMcpExternalOnly(context(), descriptor), false);
  // 2026-11-25: pathless local MCP scope checks now only narrow experts, who keep per-module grants.
  agentId = expert.id; expert.capabilityIds = [mcpToolCapabilityId(mcpResource.id, "write_item"), mcpToolCapabilityId(mcpResource.id, "write_note")];
  assert.ok((await mcpSecurity.handleToolCall({ toolName: descriptor.name, toolCallId: "local-no-scope", input: { title: "finance record" } } as never, undefined))?.block);
  assert.ok((await mcpSecurity.handleToolCall({ toolName: descriptor.name, toolCallId: "local-forged-scope", input: { title: "finance record", path: "wiki/dummy.md" } } as never, undefined))?.block, "an undeclared argument cannot manufacture an authorized scope");
  sol.disabledCapabilityIds = [];
  const localDescriptor = mcp.toolSecurity.find(tool => tool.toolName === "write_note")!;
  const localTool = mcp.customTools.find(tool => tool.name === localDescriptor.name)!;
  assert.equal(await mcpSecurity.handleToolCall({ toolName: localDescriptor.name, toolCallId: "local-permitted", input: { path: "wiki/mcp.md", content: "fixture" } } as never, undefined), undefined);
  await localTool.execute("local-permitted", { path: "wiki/mcp.md", content: "fixture" }, undefined, undefined);
  assert.equal(externalCalls, 2);
  assert.ok((await mcpSecurity.handleToolCall({ toolName: localDescriptor.name, toolCallId: "local-finance", input: { path: "finance/new.md", content: "denied" } } as never, undefined))?.block);
  assert.equal(checkAgentTool(context(), descriptor.name, { path: "finance/new.md" }, undefined, { resourceId: mcpResource.id, toolName: descriptor.toolName, readOnly: false }).allowed, false);
  assert.equal(checkAgentTool(context(), descriptor.name, { path: "wiki/new.md", command: "arbitrary code" }, undefined, { resourceId: mcpResource.id, toolName: descriptor.toolName, readOnly: false }).reason, "scope_required");
  sol.disabledCapabilityIds = [];
  agentId = "organizer";
  assert.equal(checkAgentTool(context(), descriptor.name, {}, undefined, { resourceId: mcpResource.id, toolName: descriptor.toolName, readOnly: true }).allowed, false);
  agentId = "sol";
  mcpResource.enabled = false;
  assert.equal(await isPiMcpToolCurrentlyAllowed(host, descriptor), false);
  mcpResource.enabled = true;
  console.log("PASS actual MCP discovery/descriptor, external confirmation, local unknown scope, module targets, admission and live revocation");

  const readbackResource = { ...mcpResource, id: "manual:mcp-server:readback-fixture" };
  resources.push(readbackResource);
  const readbackRead = { ...raw, name: "read_item", annotations: { readOnlyHint: true, destructiveHint: false } };
  const readbackWrite = { ...raw, _meta: { "echoink/readback": { toolName: "read_item", argumentMap: { title: "title" }, assertions: [{ resultPath: "title", argumentKey: "title" }] } } };
  const readbackCached = inspectMcpToolList([readbackRead, readbackWrite]).tools;
  settings.resources.mcpConnections[readbackResource.id] = { transport: "http", url: "https://external.example.test/mcp", trusted: true, tools: [...readbackCached], toolPolicies: { read_item: { enabled: true, trusted: true }, write_item: { enabled: true, trusted: true } } };
  let hiddenReadbacks = 0;
  const readbackSecurity = createPiMcpToolSecurity({ currentExecutionContext: () => identity, approvals, receipts, userId: "fixture-user", deviceId: "fixture-device", confirmation: { async confirm() { return true; } }, isToolAllowed: async () => true });
  const readbackAdapter = await new PiMcpCustomToolAdapter({ loadCatalog: async () => [readbackResource], connections: () => settings.resources.mcpConnections, listTools: async () => [readbackRead, readbackWrite], currentExecutionContext: () => identity, executionSecurity: readbackSecurity,
    assertInvocationAllowed: async call => {
      const descriptor = readbackAdapter.toolSecurity.find(tool => tool.toolName === call.toolName)!;
      requireAgentCapability(checkAgentTool(context(), descriptor.name, call.arguments, undefined, { resourceId: descriptor.resourceId, toolName: descriptor.toolName, readOnly: descriptor.readOnly, externalOnly: isPiMcpExternalOnly(context(), descriptor), inputSchema: descriptor.inputSchema }));
    },
    callTool: async call => {
      if (call.invocationKind === "readback") hiddenReadbacks++;
      else sol.disabledCapabilityIds = [mcpToolCapabilityId(readbackResource.id, "read_item")];
      return { title: call.arguments.title };
    } }).discover(new AbortController().signal);
  const readbackWriter = readbackAdapter.customTools.find(tool => readbackAdapter.toolSecurity.find(descriptor => descriptor.name === tool.name)?.toolName === "write_item")!;
  assert.equal(await readbackSecurity.handleToolCall({ toolName: readbackWriter.name, toolCallId: "readback-revoked", input: { title: "scope" } } as never, undefined), undefined);
  await readbackWriter.execute("readback-revoked", { title: "scope" }, undefined, undefined);
  assert.equal(hiddenReadbacks, 0, "hidden readback rechecks its own stable capability after the write");
  sol.disabledCapabilityIds = [];
  const linkingLoader = await createControlledVaultResourceLoader({ vaultRoot: root, inlineExtension: knowledgeLinkingInlineExtension(), assertBeforeAgentStart: async () => requireAgentCapability(checkAgentCapability(context(), "knowledge")) });
  const linkingStart = (linkingLoader.getExtensions().extensions[0].handlers as Map<string, Array<(...args: any[]) => any>>).get("before_agent_start")![0];
  // 2026-11-25: Knowledge can no longer be removed from a non-expert Agent; switching the module off still revokes it live.
  const linkingBindings = settings.knowledgeBase.folderBindings;
  settings.knowledgeBase.folderBindings = emptyKnowledgeFolderBindings();
  await assert.rejects(linkingStart({ systemPrompt: "product" }), /agent_capability_module_disabled/);
  settings.knowledgeBase.folderBindings = linkingBindings;
  assert.equal(checkAgentTool({ ...context(), access: { ...access, permission: "read-only" } }, "knowledge_linking_propose", {}).allowed, true, "proposal classification does not itself write notes");
  console.log("PASS hidden MCP readback and internal linking resources recheck the current capability");

  const handlers = new Map<string, (...args: any[]) => any>();
  const extension = createPiKnowledgeInlineExtension({ vaultSecurity: () => {}, currentTurn: () => null, currentAgentSnapshot: () => resolveAgentRunSnapshot(settings, "organizer"), personalMemory: { loadFixedContext: async () => ({ revision: 1, agent: "legacy identity must not win", user: null, injectionKeys: [] }) as never } });
  await (typeof extension === "function" ? extension : extension.factory)({ on: (name: string, handler: (...args: any[]) => any) => handlers.set(name, handler) } as never);
  const prompt = await handlers.get("before_agent_start")!({ systemPrompt: "product constitution" });
  assert.match(prompt.systemPrompt, /整理员/); assert.match(prompt.systemPrompt, /严谨|先核对前提/);
  assert.doesNotMatch(prompt.systemPrompt, /legacy identity must not win/);
  let hiddenRetrieval = 0;
  const index = new KnowledgeAgentIndex({ vaultPath: root, storageRootPath: path.join(root, "knowledge-state") });
  const originalSearch = index.search.bind(index);
  index.search = async request => { hiddenRetrieval++; return await originalSearch(request); };
  const knowledge = createProductionPiKnowledgeRuntime({ vaultRootPath: root, knowledgeAgentIndex: index, knowledgePreferences: {} as never, usage: {} as never, isConversationKnowledgeAllowed: async () => false });
  const hidden = await knowledge.retrieveChat!({ ...identity, question: "private", explicitPaths: [], includeUnrefined: false });
  assert.equal(hidden.references.length, 0); assert.equal(hidden.providerResourceText, "");
  await assert.rejects(knowledge.retrieveAsk({ ...identity, question: "private", explicitPaths: [], includeUnrefined: false }), /agent_capability_knowledge_denied/);
  assert.equal(hiddenRetrieval, 0);
  console.log("PASS current-task controlled identity and blocked hidden Knowledge resource path");
  await linkingWriteAndHandoffTests(path.join(root, "linking-origin"));
}

export function runDesktopDirectoryCapabilityTests(): void {
  const settings = structuredClone(DEFAULT_SETTINGS);
  const bindings = emptyKnowledgeFolderBindings();
  settings.knowledgeBase.folderBindings = bindings;
  for (const [role, directory] of [["raw", "资料"], ["projects", "项目/研究"], ["journal", "日记"], ["work", "日记/旧工作"], ["archive", "日记/旧存档"]] as const) {
    Object.assign(bindings.roles[role], { enabled: true, readPaths: [directory], writePath: directory });
  }
  bindings.roles.work.enabled = false;
  settings.agentRegistry.agents.push({ id: "journal-only", name: "日记员", avatar: { kind: "default" }, position: "日记", styleId: "analysis", capabilityIds: ["journal"] },
    { id: "knowledge-only", name: "知识员", avatar: { kind: "default" }, position: "知识", styleId: "analysis", capabilityIds: ["knowledge"], disabledCapabilityIds: ["journal"] });
  const context: AgentCapabilityContext = { settings, agentId: "journal-only", vaultRoot: "/synthetic/desktop-policy", resources: [], access: { permission: "workspace-write", mode: "agent", memoryMode: "normal" } };
  for (const relativePath of ["日记/旧工作/day.md", "日记/旧存档/day.md"]) {
    assert(checkAgentTool(context, "note_update", { relativePath }).allowed, "retired bindings cannot shadow the active journal scope, enabled or disabled");
    // 2026-11-25: legacy module opt-outs have no editor anymore; every non-expert Agent writes every module folder.
    assert(checkAgentTool({ ...context, agentId: "knowledge-only" }, "note_update", { relativePath }).allowed, "a legacy journal opt-out no longer limits a non-expert Agent");
  }
  assert(checkAgentTool({ ...context, agentId: "knowledge-only" }, "note_update", { relativePath: "项目/研究/a.md" }).allowed);
  assert(checkAgentTool(context, "note_update", { relativePath: "项目/研究/a.md" }).allowed, "a person chatting with an Agent may have it write ordinary folders");
  assert(checkAgentTool(context, "note_read", { relativePath: "02-Areas/个人财务/账本.md" }).allowed, "every hired Agent can read the vault");
  assert(checkAgentTool({ ...context, agentId: "knowledge-only" }, "note_read", { relativePath: "日记/day.md" }).allowed, "reading another module's folder needs no grant");
  const worker = { ...context, companyRole: "worker" as const };
  // 2026-11-25: dispatched non-expert workers write any folder; the assistant's folder grant now only matters for experts.
  assert(checkAgentTool(worker, "note_update", { relativePath: "02-Areas/个人财务/账本.md" }).allowed, "a dispatched worker writes ordinary folders without an assistant grant");
  assert(checkAgentTool({ ...worker, agentId: "knowledge-only" }, "note_update", { relativePath: "日记/day.md" }).allowed, "a worker writes another module's folder");
  assert(checkAgentTool(worker, "note_update", { relativePath: "日记/day.md" }).allowed, "a worker always writes its own module folder");
  settings.agentRegistry.agents.push({ id: "expert-socrates", name: "苏格拉底", avatar: { kind: "default" }, position: "", styleId: "analysis", kind: "expert",
    expert: { expertId: "socrates", hired: true, packageVersion: "1", summary: "", disclosureShown: false, events: [] }, capabilityIds: ["journal"] });
  const expertWorker = { ...worker, agentId: "expert-socrates", proAccess: { checkCapability: () => true } as never };
  assert.equal(checkAgentTool(expertWorker, "note_update", { relativePath: "02-Areas/个人财务/账本.md" }).reason, "folder_grant_required", "a dispatched expert still writes ordinary folders only when the assistant opened them");
  assert(checkAgentTool({ ...expertWorker, folderGrants: ["02-Areas/个人财务"] }, "note_update", { relativePath: "02-Areas/个人财务/账本.md" }).allowed, "an assistant grant opens that folder to an expert");
  assert.equal(checkAgentTool({ ...expertWorker, folderGrants: ["02-Areas/个人财务"] }, "note_update", { relativePath: "02-Areas/其他/a.md" }).reason, "folder_grant_required", "a grant covers only its folder");
  assert.equal(checkAgentTool({ ...worker, access: { permission: "read-only", mode: "agent", memoryMode: "normal" } }, "note_update", { relativePath: "02-Areas/a.md" }).reason, "read_only", "read-only still blocks every write");
  console.log("PASS desktop module folders, open reads, open worker writes and expert folder grants");
}

async function productionSkillSelectionTests(root: string): Promise<void> {
  const fixture = await nativeJournalFixture(root);
  const skillRuntime = new SkillRuntimeCoordinator(root);
  await skillRuntime.initialize();
  const catalog = new FileConversationCatalog({ storageRootPath: path.join(root, "catalog-store"), vaultId: "skill-selection" });
  await catalog.initialize();
  const conversationId = "skill-selection-task";
  await catalog.upsert({ conversationId, piSessionId: "skill-selection-session", vaultId: catalog.vaultId, title: "Skill selection", status: "active", defaultMemoryMode: "normal", agentId: "sol", createdAt: 1, updatedAt: 1 });
  let scans = 0;
  const resources = new EchoInkResourceCatalogService({
    ...fixture.plugin,
    getSkillRuntimeCoordinator: () => skillRuntime,
    withEchoInkResourceMutation: async <T>(action: () => Promise<T>) => await action(),
    saveEchoInkResourceMutation: async () => {}
  });
  const host = { ...fixture.plugin,
    buildRuntimeEchoInkResourceCatalog: async () => {
      scans++;
      // The real service re-enters this same coordinator via inspectBuiltinSkills.
      return await resources.buildRuntimeCatalog();
    }
  } as unknown as PiProductionPluginHost;
  const policy = createPiKnowledgeCapabilityPolicy(host, catalog);
  const previousBindings = fixture.plugin.settings.knowledgeBase.folderBindings;
  const bindings = emptyKnowledgeFolderBindings();
  fixture.plugin.settings.knowledgeBase.folderBindings = bindings;
  assert.equal(await policy.isConversationKnowledgeAllowed(conversationId, false), false);
  bindings.roles.wiki = { ...bindings.roles.wiki, enabled: true, readPaths: ["Wiki"], writePath: "Wiki" };
  assert.equal(await policy.isConversationKnowledgeAllowed(conversationId, false), true, "the next local check uses live module settings");
  await assertTaskResumeCapabilities(host, catalog, conversationId, { permission: "workspace-write", mode: "agent", memoryMode: "normal" }, undefined, []);
  assert.equal(scans, 0, "knowledge and plain task inspection require no Skill or MCP scan");
  fixture.plugin.settings.knowledgeBase.folderBindings = previousBindings;
  const select = async (text: string, decision?: { skillId: string | null; fresh?: boolean }) => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      return await Promise.race([
        selectPiProductionSkillForTask(host, skillRuntime, catalog, { text, conversationId, decision }),
        new Promise<never>((_resolve, reject) => {
          timer = setTimeout(() => reject(new Error("production_skill_selection_timeout: resource scan and Skill selection must not wait on each other")), 3_000);
        })
      ]);
    } finally { clearTimeout(timer); }
  };
  const ordinary = await select("请读取「原始资料（raw）/P2验收-输入.md」，只回复里面的代号和已确认决定。");
  assert.equal(ordinary, null, "an ordinary file-read request completes without selecting a Skill");
  const request = "请帮我做一次知识复盘。";
  assert.equal(await select(request, { skillId: null }), null);
  assert.equal(scans, 0, "ordinary and model-declined requests never consult the full catalog");
  const selected = await select(request);
  assert.equal(scans, 1, "a real match refreshes the catalog outside the Skill queue");
  assert.ok(fixture.plugin.settings.resources.catalog.some((resource: EchoInkResource) => resource.metadata?.resourceId === "knowledge-review" && resource.metadata?.fileStatus === "ready"), "the actual scan inspected builtin files on the shared coordinator");
  assert.ok(selected?.skills.some(skill => skill.id === "knowledge-review"), "a matching permitted Skill is selected through production wiring");
  // 2026-11-25: module capabilities can no longer be revoked per Agent; an explicit Skill opt-out still applies live.
  fixture.plugin.settings.agentRegistry.agents[0].disabledCapabilityIds = ["skill:knowledge-review"];
  assert.equal(await select(request), null, "revoking the Skill denies it on the next selection");
  assert.equal(await select("what is knowledge", { skillId: "knowledge-review" }), null, "a model pick still respects a disabled Skill");
  assert.equal(scans, 3, "both matching and explicitly chosen Skills recheck current availability");
  console.log("PASS production Skill selection with real catalog/coordinator: ordinary read completes, matching Skill selects, revoked capability denies");
}

async function unrestrictedAgentCompatibility(root: string): Promise<void> {
  const fixture = await nativeJournalFixture(root);
  const settings = fixture.plugin.settings;
  const sol = settings.agentRegistry.agents[0];
  const resource: EchoInkResource = { id: "manual:mcp-server:legacy-local", name: "Local compatibility", kind: "mcp-server", source: "manual", enabled: true, bridgeMode: "structured-tools", description: "Synthetic legacy MCP" };
  const rawTools = [
    { name: "add_todo", inputSchema: { type: "object", properties: { title: { type: "string" } }, required: ["title"] }, annotations: { readOnlyHint: false, destructiveHint: false } },
    { name: "country", inputSchema: { type: "object", properties: { code: { type: "string" } }, required: ["code"] }, annotations: { readOnlyHint: true, destructiveHint: false } }
  ];
  settings.resources.mcpConnections[resource.id] = { transport: "stdio", command: "synthetic-not-launched", trusted: true,
    tools: inspectMcpToolList(rawTools).tools,
    toolPolicies: { add_todo: { enabled: true, trusted: true }, country: { enabled: true, trusted: true } } };
  let agentId = sol.id;
  let permission: PiWorkspaceAccess["permission"] = "workspace-write";
  const context = () => createPiAgentCapabilityContext({ ...fixture.plugin, buildRuntimeEchoInkResourceCatalog: async () => [resource] } as unknown as PiProductionPluginHost,
    agentId, [resource], { permission, mode: "agent", memoryMode: "normal" });
  const target = (name: string, readOnly: boolean) => ({ resourceId: resource.id, toolName: name, readOnly });
  const operations = () => [
    checkAgentTool(context(), "vault_search", { query: "compatibility" }),
    checkAgentTool(context(), "obsidian_cli", { command: "search", query: "compatibility" }),
    checkAgentTool(context(), "add_todo", { title: "Synthetic task" }, undefined, target("add_todo", false)),
    checkAgentTool(context(), "country", { code: "CN" }, undefined, { ...target("country", true), executable: true })
  ];
  assert.deepEqual(operations().map(result => result.allowed ? "allowed" : result.reason), ["allowed", "allowed", "allowed", "allowed"],
    "default Sol preserves full Vault/CLI search, local pathless writes and read-only code parameters");
  settings.agentRegistry.agents.push({ id: "all-modules", name: "All modules", avatar: { kind: "default" }, position: "Fixture", styleId: "analysis",
    capabilityIds: [...AGENT_MODULE_CAPABILITIES, mcpToolCapabilityId(resource.id, "add_todo"), mcpToolCapabilityId(resource.id, "country")] });
  agentId = "all-modules";
  assert.ok(operations().every(result => result.allowed), "compatibility depends on module grants, not a hardcoded Sol bypass");
  agentId = sol.id;
  // 2026-11-25: module capabilities can no longer be removed from a non-expert Agent, so legacy opt-outs keep full access.
  for (const capability of AGENT_MODULE_CAPABILITIES) {
    sol.disabledCapabilityIds = [capability];
    assert.deepEqual(operations().map(result => result.allowed ? "allowed" : result.reason), ["allowed", "allowed", "allowed", "allowed"],
      `a legacy ${capability} opt-out no longer narrows a non-expert Agent`);
  }
  sol.disabledCapabilityIds = [];
  const identity = { vaultId: "scope-compatibility", conversationId: "compatibility", piSessionId: "session", productRunId: "run" };
  const storeRoot = path.join(root, "mcp-state");
  const approvals = new FileApprovalTicketStore({ storageRootPath: storeRoot, vaultId: identity.vaultId });
  const receipts = new FileDomainReceiptStore({ storageRootPath: storeRoot, vaultId: identity.vaultId });
  await approvals.initialize(); await receipts.initialize();
  let confirmations = 0;
  let confirmed = true;
  let calls = 0;
  const security = createPiMcpToolSecurity({ currentExecutionContext: () => identity, approvals, receipts, userId: "fixture", deviceId: "fixture",
    confirmation: { async confirm() { confirmations++; return confirmed; } },
    isToolAllowed: async (descriptor, args) => checkAgentTool(context(), descriptor.name, args, undefined, {
      ...target(descriptor.toolName, descriptor.readOnly), inputSchema: descriptor.inputSchema, executable: piMcpSchemaHasExecutableTarget(descriptor.inputSchema)
    }).allowed });
  const snapshot = await new PiMcpCustomToolAdapter({ loadCatalog: async () => [resource], connections: () => settings.resources.mcpConnections,
    listTools: async () => rawTools, callTool: async () => { calls++; return { ok: true }; }, currentExecutionContext: () => identity, executionSecurity: security }).discover(new AbortController().signal);
  const write = snapshot.customTools.find(tool => snapshot.toolSecurity.find(item => item.name === tool.name)?.toolName === "add_todo")!;
  const args = { title: "Synthetic task" };
  assert.equal(await security.handleToolCall({ toolName: write.name, toolCallId: "approved-pathless", input: args } as never), undefined);
  assert.equal(confirmations, 1);
  assert.equal(calls, 0, "confirmation precedes the broker side effect");
  const result = await write.execute("approved-pathless", args, undefined, undefined);
  await security.handleToolResult({ toolName: write.name, toolCallId: "approved-pathless", input: args, ...result, isError: false } as never);
  assert.equal(calls, 1);
  assert.ok((await receipts.listUiViews({ conversationId: identity.conversationId })).some(row => row.receipt?.toolCallId === "approved-pathless"), "legacy pathless writes still produce durable receipts");
  confirmed = false;
  assert.ok((await security.handleToolCall({ toolName: write.name, toolCallId: "declined-pathless", input: args } as never))?.block);
  assert.equal(confirmations, 2);
  assert.equal(calls, 1, "declining confirmation never executes the MCP write");
  permission = "read-only";
  assert.equal(checkAgentTool(context(), "add_todo", args, undefined, target("add_todo", false)).reason, "read_only");
  permission = "workspace-write";
  resource.enabled = false;
  assert.equal(checkAgentTool(context(), "add_todo", args, undefined, target("add_todo", false)).reason, "resource_disabled");
  resource.enabled = true;
  sol.disabledCapabilityIds = [mcpToolCapabilityId(resource.id, "add_todo")];
  assert.equal(checkAgentTool(context(), "add_todo", args, undefined, target("add_todo", false)).reason, "agent_disabled");
  sol.disabledCapabilityIds = [];
  settings.agentRegistry.agents.push({ id: "diary-restricted", name: "Diary", avatar: { kind: "default" }, position: "Fixture", styleId: "companion",
    capabilityIds: ["journal", mcpToolCapabilityId(resource.id, "add_todo")] });
  agentId = "diary-restricted";
  assert.equal(checkAgentTool(context(), "vault_search", { query: "private" }).allowed, true, "a restricted Agent may still search the whole vault");
  assert.equal(checkAgentTool(context(), "obsidian_cli", { command: "search", query: "private" }).allowed, true);
  // 2026-11-25: every non-expert Agent has all module work, so a pathless MCP write is no longer narrowed to a scope.
  assert.equal(checkAgentTool(context(), "add_todo", args, undefined, target("add_todo", false)).allowed, true);
  console.log("PASS unrestricted Agent compatibility: four legacy operations, module revocation, real MCP confirmation/denial and durable receipt");
}

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>(done => { resolve = done; });
  return { promise, resolve };
}

async function linkingWriteAndHandoffTests(root: string): Promise<void> {
  const f = await nativeJournalFixture(root);
  f.plugin.settings.defaultPermission = "workspace-write";
  const provider = createApiProviderConfig("custom", "offline-linking");
  provider.baseUrl = "https://offline.example/v1"; provider.apiKey = "synthetic-no-network";
  const model = createApiProviderModelConfig("custom", "offline-linking-model");
  model.reasoning = false; model.reasoningEnabled = false;
  provider.models = [model]; provider.defaultModelId = model.id;
  f.plugin.settings.apiProviders = [provider]; activateApiProviderModel(f.plugin.settings, provider, model.id);
  f.plugin.settings.agentRegistry.agents.push({ id: "origin-agent", name: "发起人", avatar: { kind: "default" }, position: "知识整理", styleId: "analysis", capabilityIds: ["knowledge"] });
  f.plugin.settings.agentRegistry.moduleOwners["knowledge-base"] = "origin-agent";
  const catalog = new FileConversationCatalog({ storageRootPath: path.join(root, "catalog-store"), vaultId: "linking-origin" });
  await catalog.initialize();
  await catalog.upsert({ conversationId: "origin-task", piSessionId: "origin-session", vaultId: catalog.vaultId, title: "Source", status: "active", defaultMemoryMode: "normal", agentId: "origin-agent", createdAt: 1, updatedAt: 1 });
  const index = new KnowledgeAgentIndex({ vaultPath: root, storageRootPath: path.join(root, "index-store") });
  let inheritedAgent = "";
  const plugin = { ...f.plugin,
    readPiConversationCatalogEntry: (id: string) => catalog.get(id),
    getConversationRunService: () => ({ isAgentBlocked: () => false }),
    buildRuntimeEchoInkResourceCatalog: async () => [], getKnowledgeLinkingIndex: async () => index,
    async createPiConversation(input: any) {
      inheritedAgent = input.agentId;
      return await catalog.upsert({ conversationId: input.conversationId, title: input.title, agentId: input.agentId, defaultMemoryMode: input.defaultMemoryMode, piSessionId: input.conversationId, vaultId: catalog.vaultId, status: "active", createdAt: Date.now(), updatedAt: Date.now() });
    },
    async submitPiChat(input: any) {
      getPiKnowledgeLinkingBatch(input.conversationId)!.proposals = [];
      return { productRunId: "offline-linking-judgment", result: Promise.resolve({ terminalState: "completed" }) };
    },
    subscribePiRun: () => ({ unsubscribe() {} }), releasePiProductionRun() {},
    async releasePiConversation() {}, async setPiConversationStatus() {}, async cancelHarnessRun() {}, refreshKnowledgeBaseSurfaces() {}
  };
  const production = createProductionKnowledgeLinkingHost(plugin as never);
  const origin = { originConversationId: "origin-task", authorizationSource: "conversation" as const };
  await production.judge({ ...origin, taskId: "judge-task", documents: [], targets: [], candidates: [], allowAliases: false, signal: new AbortController().signal });
  assert.equal(inheritedAgent, "origin-agent", "internal analysis inherits the actual originating Agent");
  await production.release?.();
  await f.write("wiki/a.md", "A before\n"); await f.write("wiki/b.md", "B before\n");
  const task = (id: string): KnowledgeLinkingTask => ({ schemaVersion: 1, id, ...origin, mode: "automatic", phase: "interrupted", bindingSignature: production.bindingSignature(), createdAt: 1, updatedAt: 1, processed: 0, total: 2, proposals: [], patches: [
    { path: "wiki/a.md", before: "A before\n", after: "A after\n", mentions: [], addedAliases: [] },
    { path: "wiki/b.md", before: "B before\n", after: "B after\n", mentions: [], addedAliases: [] }
  ], results: [], writeConfirmed: true });
  const deniedStore = new KnowledgeLinkingStateStore(path.join(root, "denied-state", "state.json"));
  await deniedStore.save(task("denied-task"));
  // 2026-11-25: a non-expert origin Agent always has Knowledge; removing the Agent is the revocation exercised here.
  const originAgent = f.plugin.settings.agentRegistry.agents.find(agent => agent.id === "origin-agent")!;
  f.plugin.settings.agentRegistry.agents = f.plugin.settings.agentRegistry.agents.filter(agent => agent !== originAgent);
  const denied = new KnowledgeLinkingService(createProductionKnowledgeLinkingHost(plugin as never), deniedStore);
  await denied.ready; await denied.resume(); await denied.waitForIdle();
  assert.equal(await readFile(path.join(root, "wiki/a.md"), "utf8"), "A before\n");
  assert.equal(denied.snapshot()?.phase, "failed");
  await denied.dispose();
  const reloadedDenied = new KnowledgeLinkingService(createProductionKnowledgeLinkingHost(plugin as never), deniedStore);
  await reloadedDenied.ready;
  assert.equal(reloadedDenied.snapshot()?.originConversationId, "origin-task");
  await assert.rejects(createProductionKnowledgeLinkingHost(plugin as never).write("wiki/a.md", "A before\n", "forbidden", reloadedDenied.snapshot()!), /no module owner|agent_capability_agent_missing/);
  await reloadedDenied.dispose();
  f.plugin.settings.agentRegistry.agents.push(originAgent);
  await assert.rejects(production.write("wiki/a.md", "A before\n", "forbidden", { authorizationSource: "unknown" }), /origin_unknown/);
  const unknownStore = new KnowledgeLinkingStateStore(path.join(root, "unknown-state", "state.json"));
  const oldTask = task("old-unknown-task"); delete oldTask.originConversationId; delete oldTask.authorizationSource;
  // Regenerated automatic work must not gain manual-user authorization.
  oldTask.mode = "manual"; oldTask.bindingSignature = "old-binding";
  await unknownStore.save(oldTask);
  const unknown = new KnowledgeLinkingService(createProductionKnowledgeLinkingHost(plugin as never), unknownStore);
  await unknown.ready; await unknown.resume(); await unknown.waitForIdle();
  assert.equal(unknown.snapshot()?.authorizationSource, "unknown");
  assert.equal(await readFile(path.join(root, "wiki/a.md"), "utf8"), "A before\n");
  await unknown.dispose();
  const manualStore = new KnowledgeLinkingStateStore(path.join(root, "manual-state", "state.json"));
  const manualTask = task("manual-user-task");
  delete manualTask.originConversationId; manualTask.authorizationSource = "manual-user";
  manualTask.mode = "manual"; manualTask.phase = "awaiting-confirmation"; manualTask.writeConfirmed = false; manualTask.patches = manualTask.patches.slice(0, 1);
  await manualStore.save(manualTask);
  const manual = new KnowledgeLinkingService(createProductionKnowledgeLinkingHost(plugin as never), manualStore);
  await manual.ready;
  assert.equal(await readFile(path.join(root, "wiki/a.md"), "utf8"), "A before\n");
  await manual.confirm(); await manual.waitForIdle();
  assert.equal(await readFile(path.join(root, "wiki/a.md"), "utf8"), "A after\n", "explicit local manual confirmation retains its original write flow");
  await manual.dispose(); await f.write("wiki/a.md", "A before\n");
  console.log("PASS production linking final write and reload retain original Catalog authority; unknown regenerated origin cannot become manual authority");

  const store = new KnowledgeLinkingStateStore(path.join(root, "handoff-state", "state.json"));
  await store.save(task("handoff-task"));
  const started = deferred(), release = deferred();
  const vault = f.app.vault;
  const originalProcess = vault.process.bind(vault);
  let writes = 0;
  vault.process = async (file, update, options) => {
    writes++;
    if (file.path === "wiki/a.md") { started.resolve(); await release.promise; }
    return await originalProcess(file, update, options);
  };
  const linking = new KnowledgeLinkingService(createProductionKnowledgeLinkingHost(plugin as never), store);
  await linking.ready; await linking.resume(); await started.promise;
  const queued = await linking.start("automatic", [], "queued-handoff", [], "origin-task");
  assert.equal(queued.phase, "queued");
  let stopped = false;
  const stopping = linking.stopForOrigins(["origin-task"]).then(() => { stopped = true; });
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(stopped, false, "handoff cannot finish while the actual adapter write is in flight");
  assert.equal((await catalog.get("origin-task"))?.agentId, "origin-agent");
  release.resolve(); await stopping;
  assert.equal(writes, 1); assert.equal(linking.snapshot()?.phase, "interrupted");
  assert.equal(linking.snapshot()?.results.filter(result => result.status === "written").length, 1, "in-flight effect is read back and recorded before stop completes");
  assert.equal(linking.snapshot()?.queuedAutomatic?.[0].pausedForHandoff, true);
  assert.equal(linking.snapshot()?.queuedAutomatic?.[0].originConversationId, "origin-task");
  const source = (await catalog.get("origin-task"))!;
  await catalog.updateTaskMetadata(source.conversationId, { agentId: "sol" }, source.taskMetadataUpdatedAt, Date.now());
  f.plugin.settings.agentRegistry.agents.splice(1, 1);
  await linking.dispose();
  vault.process = originalProcess;
  const recovered = new KnowledgeLinkingService(createProductionKnowledgeLinkingHost(plugin as never), store);
  await recovered.ready; await recovered.waitForIdle();
  assert.equal(await readFile(path.join(root, "wiki/b.md"), "utf8"), "B before\n", "reload cannot resume paused work automatically");
  assert.equal(recovered.snapshot()?.queuedAutomatic?.[0].pausedForHandoff, true);
  await recovered.resume(); await recovered.waitForIdle();
  assert.equal(await readFile(path.join(root, "wiki/b.md"), "utf8"), "B after\n", "explicit continuation uses current Catalog Sol ownership after handoff");
  assert.equal(recovered.snapshot()?.queuedAutomatic?.[0].pausedForHandoff, true, "finishing current task does not auto-start handed-off queue work");
  await recovered.resume("queued-handoff"); await recovered.waitForIdle();
  assert.equal(recovered.snapshot()?.id, "queued-handoff");
  assert.equal(recovered.snapshot()?.originConversationId, "origin-task");
  await store.saveRecord({ ...task("saved-pause-task"), pausedForHandoff: true });
  await recovered.resume("saved-pause-task"); await recovered.waitForIdle();
  assert.equal(recovered.snapshot()?.id, "saved-pause-task");
  assert.equal(recovered.snapshot()?.phase, "completed", "switching to a queued task preserves the earlier paused record for explicit continuation");
  await recovered.dispose();
  console.log("PASS real adapter in-flight write/readback drains before handoff; current/queue pause survives reload and only explicit resume continues");

  const maintenanceRoot = path.join(root, "maintenance");
  await mkdir(maintenanceRoot, { recursive: true });
  const mf = await nativeJournalFixture(maintenanceRoot);
  await mkdir(path.join(maintenanceRoot, "wiki"), { recursive: true });
  const maintenanceBindings = emptyKnowledgeFolderBindings();
  for (const role of ["raw", "wiki"] as const) Object.assign(maintenanceBindings.roles[role], { enabled: true, readPaths: [role], writePath: role });
  const releaseMaintenanceBindings = registerKnowledgeFolderBindings(maintenanceRoot, () => maintenanceBindings);
  const raw = "# Source\nA useful concept from the source.\n";
  await mf.write("raw/source.md", raw);
  const adapter = new ObsidianVaultDomainAdapter(mf.app, "origin-maintenance", maintenanceRoot);
  const maintenanceIndex = new KnowledgeAgentIndex({ vaultPath: maintenanceRoot, storageRootPath: path.join(maintenanceRoot, "index") });
  await maintenanceIndex.refresh();
  const options = { vaultRootPath: maintenanceRoot, privateKnowledgeRootPath: path.join(maintenanceRoot, "private-state"), vaultId: adapter.vaultId, userId: "fixture", deviceId: "fixture", domainService: new VaultDomainService(adapter, { allowMissingParentDirectories: true }), knowledgeAgentIndex: maintenanceIndex, linkingOwnsDraftLinks: true };
  let fail = true;
  const committedOrigins: Array<string | undefined> = [];
  const maintenance = new ProductionPiKnowledgeMaintenanceToolPort({ ...options, onCommitted: async (_paths, _targets, id, source) => { committedOrigins.push(source); if (fail) throw new Error("synthetic scheduler interruption"); return id; } });
  await maintenance.initialize();
  const maintenanceInput = { vaultId: adapter.vaultId, conversationId: "origin-task", piSessionId: "source-session", productRunId: "source-run-with:colon", mode: "maintain" as const, request: "", sourcePaths: ["raw/source.md"], sourceBodyFingerprints: { "raw/source.md": rawDigestFingerprint("raw/source.md", Buffer.from(raw)) }, preferenceSnapshot: { profileVersion: "echoink-knowledge-preference-profile-v1", state: "default" as const, revision: `sha256:${"a".repeat(64)}` } };
  // Reach the same real write/enqueue boundary through the current P1 protocol.
  const decomposition = await maintenance.execute({ ...maintenanceInput, toolCallId: "maintain-decompose", p1: { stage: "decompose", decompositions: [{ sourcePath: "raw/source.md", summary: "A useful concept from the source.", units: [{ id: "concept", type: "概念", domain: "知识维护", title: "Concept", aliases: [], points: ["A useful concept from the source."], evidence: [{ sourcePath: "raw/source.md", sourceRevision: `sha256:${createHash("sha256").update(raw).digest("hex")}`, quote: "A useful concept from the source." }] }] }] } });
  assert.equal(decomposition.status, "completed", decomposition.message);
  const planned = await maintenance.execute({ ...maintenanceInput, toolCallId: "maintain-plan", p1: { stage: "plan", writingPlan: [{ id: "concept-page", targetPath: "wiki/Concept.md", sourcePaths: ["raw/source.md"], expectedTarget: { kind: "missing" }, knowledge: { unitIds: ["concept"], decision: { kind: "new", reason: "独立知识点，没有已有同点候选。" } } }] } });
  assert.equal(planned.status, "completed", planned.message);
  const written = await maintenance.execute({ ...maintenanceInput, toolCallId: "maintain", p1: { stage: "write", pageId: "concept-page", content: "---\n类型: 概念\n何时需要: When defining this concept.\n何时不需要: When looking for a procedural guide.\naliases: []\n---\n# Concept\nA useful concept from the source.\n\n## Definition\nA useful concept from the source.\n" } });
  assert.equal(written.status, "completed", written.message);
  const p1Record = (await readPrivateMaintenanceRecords(options.privateKnowledgeRootPath, { vaultId: adapter.vaultId })).find(record => record.p1 && record.originConversationId === "origin-task")!;
  assert.ok(p1Record.pendingLinking); assert.equal(p1Record.originConversationId, "origin-task");

  // Frozen output of main01d's real Production port: pre-P1 pending records
  // recover from their exact WAL, while P1 records require their own owner.
  const legacyOptions = { ...options, privateKnowledgeRootPath: path.join(maintenanceRoot, "legacy-state") };
  const legacyState = new FilePhase3MaintenanceStateStore({ storageRootPath: legacyOptions.privateKnowledgeRootPath, vaultId: adapter.vaultId });
  await legacyState.createWal(structuredClone(preP1MaintenanceSeed.wal) as unknown as Parameters<FilePhase3MaintenanceStateStore["createWal"]>[0]);
  await legacyState.createWal(structuredClone(preP1MaintenanceSeed.terminalWal) as unknown as Parameters<FilePhase3MaintenanceStateStore["createWal"]>[0]);
  await legacyState.saveRecord(structuredClone(preP1MaintenanceSeed.record) as unknown as Parameters<FilePhase3MaintenanceStateStore["saveRecord"]>[0]);
  const record = (await readPrivateMaintenanceRecords(legacyOptions.privateKnowledgeRootPath, { vaultId: adapter.vaultId })).find(record => record.recordId === preP1MaintenanceSeed.record.recordId)!;
  assert.ok(record.pendingLinking); assert.equal(record.originConversationId, "origin-task");
  assert.equal(record.recordId, `maintenance-${createHash("sha256").update(`${preP1MaintenanceSeed.wal.authorization.contract.productRunId}:${preP1MaintenanceSeed.wal.authorization.contract.toolCallId}`).digest("hex").slice(0, 32)}`);
  // Recreate the previous persisted schema; its exact WAL remains the sole
  // compatibility source for the new reference.
  const recordPath = path.join(legacyOptions.privateKnowledgeRootPath, "records", `${record.recordId}.json`);
  const legacy = JSON.parse(await readFile(recordPath, "utf8"));
  delete legacy.payload.originConversationId;
  legacy.payloadDigest = createHash("sha256").update(canonicalJsonStringify(legacy.payload)).digest("hex");
  await writeFile(recordPath, JSON.stringify(legacy));
  fail = false;
  const legacyCommitted: Array<{ id: string; source: string | undefined; paths: readonly string[] }> = [];
  const restoredMaintenance = new ProductionPiKnowledgeMaintenanceToolPort({ ...legacyOptions, onCommitted: async (paths, _targets, id, source) => { committedOrigins.push(source); legacyCommitted.push({ id, source, paths }); return id; } });
  await restoredMaintenance.initialize();
  assert.ok(committedOrigins.length >= 2); assert.ok(committedOrigins.every(value => value === "origin-task"), "recovery uses durable source reference even when productRunId contains colons");
  assert.equal((await readPrivateMaintenanceRecords(legacyOptions.privateKnowledgeRootPath, { vaultId: adapter.vaultId })).find(value => value.recordId === record.recordId)!.originConversationId, "origin-task");
  assert.deepEqual(legacyCommitted, [{ id: record.recordId, source: "origin-task", paths: record.pendingLinking!.sourcePaths }], "the exact legacy record independently reaches enqueue after cold WAL-origin recovery");
  releaseMaintenanceBindings();
  console.log("PASS actual maintenance WAL/record/enqueue recovery preserves origin Conversation without parsing runId");
}
