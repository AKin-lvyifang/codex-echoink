import assert from "node:assert/strict";
import { PiAgentApprovalBroker } from "../plugin/pi-agent-approval-broker";
import { createPiVaultProductionAuthorizationPort } from "../plugin/pi-vault-tool-production";
import { FileApprovalTicketStore } from "../harness/pi-native/tool-authorization";
import { PI_VAULT_TOOL_POLICIES, PI_VAULT_TOOL_POLICY_VERSION, PI_VAULT_TOOL_VERSION } from "../harness/pi-native/pi-vault-tool-contracts";
import { CodexView } from "../ui/codex-view";
import type { ChatMessage } from "../settings/settings";
import { InteractionDockController } from "../ui/codex-view/interaction-dock";
import { handleMessagesScroll, measureVisibleVirtualRows, renderMessages } from "../ui/codex-view/message-controller";
import { CodexMessageListRenderer } from "../ui/codex-view/message-list";
import { MessageScrollFollowController } from "../ui/conversation-scroll";
import { withVaultDomainFixture } from "./pi-native/vault-domain-service";

/** Exercise real virtual rows, live one-shot controls and compare-and-swap writes. Only geometry is synthetic. */
export async function runApprovalEntryTests(doc: Document): Promise<void> {
  await withVaultDomainFixture(async ({ adapter, service, outsideRoot, write, read }) => {
    const { vaultId } = adapter;
    const identity = { vaultId, conversationId: "edit", piSessionId: "pi", productRunId: "run" };
    const relativePath = "Example.md";
    const original = "合成笔记。".repeat(6000);
    await write(relativePath, original);
    const approvals = new FileApprovalTicketStore({ storageRootPath: outsideRoot, vaultId });
    await approvals.initialize();
    const broker = new PiAgentApprovalBroker();
    const port = createPiVaultProductionAuthorizationPort({
      approvals, adapter, currentRunIdentity: () => identity, userId: "test", deviceId: "desktop",
      confirmation: { confirm: request => broker.waitForDecision({
        ...request, target: JSON.stringify(request.target), preview: JSON.stringify(request.preview)
      }) }
    });
    const history: ChatMessage[] = Array.from({ length: 24 }, (_, index) => ({
      id: "user-" + index, role: "user", text: "修改笔记", createdAt: index
    }));
    const session = { id: "edit", piSessionId: "pi", bodyAuthority: "pi_session_only", messages: history };
    const root = doc.body.createDiv(), messages = root.createDiv(), list = messages.createDiv(), dock = root.createDiv();
    const renderer = new CodexMessageListRenderer();
    const bounds = (top: number, height: number) => new doc.defaultView!.DOMRect(10, top, 280, height);
    Object.defineProperty(messages, "clientHeight", { value: 420 });
    messages.getBoundingClientRect = () => bounds(100, 420);
    let buttonTop = 445, current = session;
    const proto = doc.defaultView!.HTMLElement.prototype, rect = proto.getBoundingClientRect;
    const appendText = proto.appendText;
    proto.appendText = function (text) { this.append(text); };
    proto.getBoundingClientRect = function () {
      return list.contains(this) && this.closest(".codex-smooth-ai-approval-actions") ? bounds(buttonTop, 32) : rect.call(this);
    };
    const host: any = {
      app: { vault: { adapter, getAbstractFileByPath: () => null } }, registerDomEvent() {},
      messagesEl: messages, virtualListEl: list, interactionDockEl: dock, running: true,
      interactionDock: new InteractionDockController(), messageListRenderer: renderer,
      messageScrollFollow: new MessageScrollFollowController(), messagesBottomFollowPaused: true,
      ensureSession: () => current, isMessagesAtBottom: () => false,
      plugin: { settings: { settingsLanguage: "zh-CN", activeSessionId: session.id },
        getEchoInkAgentIdentityView: () => undefined, getVaultPath: () => adapter.vaultRootPath,
        piAgentApprovalBinding: id => broker.bindingFor(id) },
      pendingInteractionsBySession: new Map(), isDispatchedTask: () => false,
      renderInteractionDock: CodexView.prototype["renderInteractionDock"],
      pendingApprovalBinding: CodexView.prototype["pendingApprovalBinding"],
      renderTaskPlanDock() {}, scheduleMeasureVirtualRows() {}, scheduleKnowledgeBaseRunProgress() {},
      scheduleRenderMessages: options => renderMessages(host, options)
    };
    const scroll = (top: number) => { messages.scrollTop = top; handleMessagesScroll(host); };
    const request = async (toolCallId: string, content: string) => {
      const { snapshot } = await service.noteRead({ vaultId, relativePath });
      const args = { relativePath, content, expectedVersion: snapshot.version };
      const ready = Promise.withResolvers<void>();
      const subscription = broker.subscribeRun(identity, () => ready.resolve());
      const decision = port.authorize({ toolCallId, arguments: args, toolId: "note_update", signal: undefined,
        policy: PI_VAULT_TOOL_POLICIES.note_update, toolVersion: PI_VAULT_TOOL_VERSION, policyVersion: PI_VAULT_TOOL_POLICY_VERSION });
      try { await Promise.race([ready.promise, decision]); } finally { subscription.unsubscribe(); }
      const binding = broker.bindingFor({ ...identity, toolCallId })!;
      assert.ok(JSON.parse(binding.preview).change.truncated);
      const message: ChatMessage = { id: "pi:pi:leaf:leaf:tool:" + toolCallId, role: "tool", itemType: "dynamicToolCall",
        title: "修改笔记", text: "", status: "waiting_approval", runId: "run", createdAt: session.messages.length,
        approval: { status: "pending", target: binding.target, preview: binding.preview } };
      session.messages.push(message);
      messages.scrollTop = 2200;
      renderMessages(host);
      return { binding, message, async finish() {
        assert.equal(broker.bindingFor({ ...identity, toolCallId }), null, "the displayed button resolved this request");
        const grant = await decision;
        assert.equal(grant.authorizationKind, "approval_ticket");
        return service.noteUpdate({ ...args, vaultId, operationIdentity: grant.operationIdentity });
      } };
    };
    const pair = (el: HTMLElement) => el.querySelectorAll(".is-approve, .is-reject").length;
    const click = (el: HTMLElement) => el.querySelector<HTMLButtonElement>(".is-approve")!.click();
    try {
      const first = await request("first", "初稿。".repeat(10000));
      await write(relativePath, "并发编辑。" + original);
      click(messages);
      const conflict = await first.finish();
      assert.equal(conflict.error?.code, "version_conflict");
      assert.equal(conflict.sideEffectStarted, false);
      first.message.status = "failed";
      first.message.approval = { ...first.message.approval, status: "approved" };
      const final = "终稿。".repeat(10000);
      const second = await request("second", final);
      assert.equal(first.binding.decide("approve"), false);
      assert.equal(pair(messages), 2);
      assert.equal(pair(dock), 0);
      const tip = "请先批准或拒绝这次修改";
      assert.ok(dock.textContent?.includes(tip));
      const inline = messages.querySelector(".is-approve");
      buttonTop = 510;
      scroll(2160);
      assert.equal(messages.querySelector(".is-approve"), inline, "same rows stay mounted");
      assert.equal(pair(dock), 2, "a clipped button hands both actions to the dock");
      assert.ok(inline?.closest<HTMLElement>(".codex-smooth-ai-approval-actions")?.inert);
      const fallback = dock.querySelector(".is-approve");
      scroll(2150);
      assert.equal(dock.querySelector(".is-approve"), fallback, "scroll does not rebuild unchanged controls");
      buttonTop = 445;
      measureVisibleVirtualRows(host);
      assert.equal(pair(dock), 0, "re-measure releases the fallback");
      assert.equal(inline?.closest<HTMLElement>(".codex-smooth-ai-approval-actions")?.inert, false);
      scroll(0);
      assert.equal(pair(messages), 0);
      assert.equal(pair(dock), 2, "an unmounted row retains its live dock actions");
      renderMessages(host, { preserveScroll: true });
      assert.equal(pair(dock), 2);
      scroll(2200);
      assert.deepEqual([pair(messages), pair(dock)], [2, 0], "returning to the bottom removes duplicate actions");
      current = { ...session, id: "another", messages: [] };
      host.plugin.settings.activeSessionId = current.id;
      renderMessages(host);
      assert.equal(pair(root), 0);
      assert.ok(!dock.textContent?.includes(tip));
      current = session;
      host.plugin.settings.activeSessionId = current.id;
      messages.scrollTop = 2200;
      renderMessages(host);
      assert.equal(pair(root), 2, "returning to the task restores one actionable request");
      click(messages);
      assert.equal((await second.finish()).status, "completed");
      assert.equal(await read(relativePath), final);
      assert.equal(adapter.updateCalls, 1);
      host.renderInteractionDock(session);
      assert.ok(!dock.textContent?.includes(tip));
      console.log("PASS approval clip, unmount, return, task switch and retry after conflict with one 30k write");
    } finally {
      proto.getBoundingClientRect = rect;
      if (appendText) proto.appendText = appendText; else Reflect.deleteProperty(proto, "appendText");
      renderer.dispose(); host.interactionDock.dispose(); root.remove(); broker.dispose();
    }
  });
}
