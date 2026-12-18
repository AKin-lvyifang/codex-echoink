import { EchoInkDashboard } from "./dashboard";
import { confirmFile } from "./dashboard-modal";
import { openExternalInElectron } from "../core/electron";
import { fail } from "./dashboard-errors";
import type CodexForObsidianPlugin from "../main";
import { getDesktopCrypto } from "../platform/desktop-crypto";
import { getDesktopPath } from "../platform/desktop-paths";
import { getDesktopFsPromises } from "../platform/desktop-filesystem";
import { hasProPluginAccess, unavailableCapabilityAccess } from "../membership/access";
import { KnowledgeAgentIndex } from "../knowledge-base/knowledge-agent-index";
import { VaultBodySearch, bindVaultBodySearchEvents } from "../knowledge-base/vault-body-search";
import { getKnowledgeFolderBindings } from "../knowledge-base/root-paths";
import { pluginDataDir } from "../plugin/plugin-data-paths";
import { normalizeVaultRelativePath } from "../harness/pi-native/vault-target-resolver";
import { EchoInkMcpServer } from "./server";
import { EchoInkMcpReadTools } from "./tools";
import type { EchoInkMcpServerSettings } from "./settings";
import { createConceptExplorerPort } from "../knowledge-base/obsidian-concept-explorer";
import { collectChatKnowledgeCandidates } from "../knowledge-base/chat-knowledge-candidates";
import { getDecisionClient } from "../membership/decision-client";

const { randomBytes, createHash } = getDesktopCrypto();
const path = getDesktopPath();
const fsp = getDesktopFsPromises();

export class EchoInkMcpController {
  private readonly dashboard: EchoInkDashboard;
  readonly server: EchoInkMcpServer;
  private readonly body: VaultBodySearch;
  private releaseEvents?: () => void;
  private readonly releaseServer: () => void;
  private readonly index: KnowledgeAgentIndex;
  private readonly vaultKey: string;
  private readonly tools: EchoInkMcpReadTools;
  private disposed = false;
  private signature = "";
  private tail = Promise.resolve();
  private releaseAccount: () => void;
  constructor(private readonly plugin: CodexForObsidianPlugin) {
    const vaultRoot = plugin.getVaultPath();
    const storage = path.join(pluginDataDir(vaultRoot, plugin.getPluginDataDirName()), "pi-agent-product-v1", "knowledge");
    this.vaultKey = createHash("sha256").update(vaultRoot).digest("hex");
    let root: Promise<string> | undefined;
    this.body = new VaultBodySearch(plugin.app, () => getKnowledgeFolderBindings(vaultRoot), {
      contradictionsFor: async paths => plugin.getKnowledgeSurfaceService?.()?.checkup?.deep.contradictionsFor(paths) ?? [],
      excludedRoots: () => [path.relative(vaultRoot, pluginDataDir(vaultRoot, plugin.getPluginDataDirName())).replaceAll("\\", "/")],
      resolveSourcePath: async relative => {
        const requested = normalizeVaultRelativePath(relative);
        root ??= fsp.realpath(vaultRoot);
        const [canonicalRoot, canonicalFile] = await Promise.all([root, fsp.realpath(path.join(vaultRoot, requested))]);
        return normalizeVaultRelativePath(path.relative(canonicalRoot, canonicalFile).replaceAll("\\", "/"));
      }
    });
    const index = this.index = new KnowledgeAgentIndex({ vaultPath: vaultRoot, storageRootPath: storage, bodySearch: this.body,
      linkResolver: (link, source) => plugin.app.metadataCache.getFirstLinkpathDest(link, source)?.path });
    const concept = createConceptExplorerPort(plugin.app, index, this.body);
    const tools = this.tools = new EchoInkMcpReadTools({ knowledge: { ...concept, search: input => index.search(input), scopeKey: () => this.body.scopeKey() + ":" + (plugin.getKnowledgeSurfaceService?.()?.checkup?.deep.recallRevision ?? 0), allowsPath: value => this.body.allowsPath(value) },
      memory: async () => { const local = await plugin.getKnowledgeUpgradeLocalData(); return { repository: local.personalMemory, vaultId: local.vaultIdentity.vaultId }; },
      dreamEnabled: () => plugin.settings.memory.dreamEnabled && plugin.settings.memory.useLongTermMemory,
      access: () => this.access(), token: () => plugin.settings.mcpServer.token,
      // Cold MCP searches also check the filesystem identity of eligible notes.
      context: { body: this.body, decisions: () => getDecisionClient(),
        noteCandidates: (task, recent, signal) => collectChatKnowledgeCandidates({ vaultPath: vaultRoot, agentIndex: index, question: task, recent, signal, timeBudgetMs: 8_000 }) } });
    this.dashboard = new EchoInkDashboard({
      local: plugin.app,
      vault: vaultRoot, access: () => this.access(), token: () => plugin.settings.mcpServer.token,
      repository: async () => (await plugin.getKnowledgeUpgradeLocalData()).personalMemory,
      bindings: () => plugin.settings.mcpServer.bindings ?? [],
      saveBindings: async bindings => {
        const settings = plugin.settings.mcpServer, previous = settings.bindings;
        settings.bindings = bindings;
        try { await plugin.persistPiNativeSettings(); }
        catch (error) { settings.bindings = previous; throw error; }
      },
      confirm: (preview, signal) => confirmFile(plugin.app, preview, signal, (plugin.settings.mcpServer.bindings ?? []).find(binding => binding.path === preview.path)?.name)
    });
    this.server = new EchoInkMcpServer({ tools, dashboard: this.dashboard, access: () => this.access(), token: () => plugin.settings.mcpServer.token, version: plugin.manifest.version });
    this.releaseServer = this.server.subscribe(() => this.syncKnowledgeEvents());
    this.releaseAccount = (plugin.accountService ?? unavailableCapabilityAccess).subscribe(() => {
      if (!this.access().pro) this.server.revoke();
      void this.sync();
    });
  }
  listAgentBindings() { return this.dashboard.bindings(); }
  displayAgentTarget(file: string) { return this.dashboard.displayTarget(file); }
  async addAgentBinding(input: { name: string; path: string }) { return (await this.dashboard.editBinding(null,input))!; }
  async updateAgentBinding(id: string, input: { name: string; path: string }) { await this.dashboard.editBinding(id,input); }
  async removeAgentBinding(id: string) { await this.dashboard.editBinding(id,null); }
  async openDashboard() {
    const state = this.server.read();
    if (state.status !== "running" || !state.port) fail("unavailable");
    const url = `http://127.0.0.1:${state.port}/dashboard`;
    const pairing = this.dashboard.issueCode();
    const opened = await openExternalInElectron(url).catch(() => false);
    return { url, opened, ...pairing };
  }
  private signatureOf(settings: EchoInkMcpServerSettings) {
    // Binding receipts change on import. They do not change the page grants.
    const { bindings: _bindings, ...scope } = settings;
    return JSON.stringify([scope, this.access().pro]);
  }
  private access() { const settings = this.plugin.settings.mcpServer; return { enabled: !this.disposed && settings.enabled, knowledge: settings.knowledge, memory: settings.memory, writeback: settings.writeback,
    pro: hasProPluginAccess(this.plugin.accountService ?? unavailableCapabilityAccess) }; }
  private syncKnowledgeEvents(): void {
    const { enabled, pro, knowledge } = this.access();
    if (enabled && pro && knowledge && this.server.read().status === "running") {
      this.releaseEvents ??= bindVaultBodySearchEvents(this.plugin.app, this.index, { onInvalidated: () => this.tools.invalidateContext() });
    } else if (this.releaseEvents) {
      this.releaseEvents();
      this.releaseEvents = undefined;
      this.tools.invalidateContext();
      // Changes while stopped are intentionally unobserved. Restart from fresh sources.
      this.index.invalidate();
    }
  }
  sync(): Promise<void> {
    const signature = this.signatureOf(this.plugin.settings.mcpServer);
    if (signature !== this.signature) { this.signature = signature; this.server.revoke(); }
    this.syncKnowledgeEvents();
    this.tail = this.tail.catch(() => undefined).then(async () => {
      if (!this.access().enabled || !this.access().pro) { this.tools.invalidateContext(); await this.server.stop(); return; }
      const settings = this.plugin.settings.mcpServer;
      if (!settings.token || settings.tokenVault !== this.vaultKey) {
        settings.token = randomBytes(32).toString("hex"); settings.tokenVault = this.vaultKey;
        await this.plugin.persistPiNativeSettings();
      }
      if (this.disposed) return;
      await this.server.start(settings.port || 27184);
      const state = this.server.read();
      if (state.status === "running" && settings.port !== state.port) { settings.port = state.port!; await this.plugin.persistPiNativeSettings(); }
      this.signature = this.signatureOf(settings);
    });
    return this.tail;
  }
  async update(patch: Partial<Pick<EchoInkMcpServerSettings, "enabled" | "knowledge" | "memory" | "writeback">>): Promise<void> {
    if ((patch.enabled === true || patch.knowledge === true || patch.memory === true || patch.writeback === true) && !this.access().pro) throw new Error("Active EchoInk PRO membership required.");
    const previous = { ...this.plugin.settings.mcpServer };
    Object.assign(this.plugin.settings.mcpServer, patch); this.server.revoke(); this.syncKnowledgeEvents();
    try { await this.plugin.persistPiNativeSettings(); await this.sync(); }
    catch (error) { this.plugin.settings.mcpServer = previous; await this.sync(); throw error; }
  }
  async rotateToken(): Promise<void> {
    if (!this.access().pro) throw new Error("Active EchoInk PRO membership required.");
    const previous = this.plugin.settings.mcpServer.token;
    this.plugin.settings.mcpServer.token = randomBytes(32).toString("hex"); this.server.revoke();
    try { await this.plugin.persistPiNativeSettings(); await this.sync(); }
    catch (error) { this.plugin.settings.mcpServer.token = previous; await this.sync(); throw error; }
  }
  dispose(): void {
    this.disposed = true;
    this.releaseAccount(); this.releaseServer(); this.syncKnowledgeEvents();
    this.tools.invalidateContext(); this.server.revoke(); void this.server.stop(); this.body.dispose();
  }
}
