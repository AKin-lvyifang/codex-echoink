import type { StaffCard } from "../../company/staff-proposals";
import { staffErrorMessage } from "../../company/staff-workflow";
import { piEntryIdFromProjectedMessageId, piToolCallIdFromProjectedMessageId } from "../../harness/pi-native/pi-chat-ui-projector";
import type { SettingsReceipt } from "../../harness/pi-native/pi-settings-history";
import type CodexForObsidianPlugin from "../../main";
import type { SettingsCard, SettingsDestination } from "../../plugin/agent-settings";
import type { PiAgentApprovalIdentity, PiAgentApprovalSubscription } from "../../plugin/pi-agent-approval-broker";
import type { ChatMessage, StoredSession } from "../../settings/settings";

type ProposalHost = Pick<CodexForObsidianPlugin, "companyService" | "onCompanyProposalsChanged" | "settings" | "getAgentSettings" | "subscribePiAgentApproval" | "piAgentApprovalBinding">;
type ProposalSession = Pick<StoredSession, "id" | "bodyAuthority" | "piSessionId" | "messages">;
export type ProposalDestination = SettingsDestination | "autoArchive";

// A failed readback may have no per-row issue or destination. Use only the validated public key.
function reviewDestination(key: string): ProposalDestination {
  switch (key) {
    case "autoArchiveDays": return "autoArchive";
    case "colorTheme": return "appearance";
    case "quickChat": return "quickChat";
    case "todoReminders": return "todoReminders";
    case "dreamEnabled": case "dreamRunsPerDay": return "memory";
    case "finance": case "englishDiary": case "pdfReading": case "selectionAsk": case "noteComments": case "experts": return "modules";
    default: return "general"; // Language, startup and workbench navigation.
  }
}

function withoutRetry(message: string): string {
  return message.replace(/(?:请重试。| Please retry\.)$/u, "");
}

export interface ProposalAction {
  label: string;
  destination?: ProposalDestination;
  settingNames?: string[];
  run(): boolean | Promise<boolean>;
}

interface Proposal {
  /** Stable across branch leaf changes. messageId always points to the current projected tool row. */
  key: string;
  messageId: string;
  title: string;
  heading?: string;
  body: string;
  progress?: string;
  actions: ProposalAction[];
}

export interface StaffProposalView extends Proposal {
  kind: "hire" | "upgrade";
  card: StaffCard;
  selectedIds: readonly string[];
  select?: (id: string, checked: boolean) => void;
}

export interface SettingsProposalView extends Proposal {
  kind: "settings";
  card: Readonly<SettingsCard> | SettingsReceipt;
  historical: boolean;
  approvalVersion?: number;
}

const callKey = (run: string, call: string) => JSON.stringify([run, call]);

/** One open conversation. Watch only active approvals, never recreate decisions from transcript text. */
export class ConversationProposals {
  private readonly conversationId: string;
  private readonly piSessionId: string;
  private readonly subscriptions: (() => void)[] = [];
  private readonly approvals = new Map<string, PiAgentApprovalSubscription>();
  private approvalVersion = 0;
  private readonly saving = new Map<string, SettingsCard>();
  private readonly submitting = new Map<string, { revision: number; positive: boolean }>();
  private readonly selections = new Map<string, { revision: number; ids: Set<string> }>();
  private readonly errors = new Map<string, { revision: number; text: string }>();
  private disposed = false;

  constructor(private readonly plugin: ProposalHost, private readonly session: ProposalSession,
    private readonly changed: () => void, private readonly openSettings: (destination: ProposalDestination) => void,
    signal: AbortSignal) {
    this.conversationId = session.id;
    this.piSessionId = session.piSessionId ?? "";
    const dispose = () => this.dispose();
    signal.addEventListener("abort", dispose, { once: true });
    this.subscriptions.push(() => signal.removeEventListener("abort", dispose));
    this.subscriptions.push(plugin.onCompanyProposalsChanged(() => this.refresh()));
    this.subscriptions.push(plugin.getAgentSettings().subscribe((identity, card) => {
      if (identity.conversationId !== this.conversationId || identity.piSessionId !== this.piSessionId) return;
      const key = callKey(identity.productRunId, identity.toolCallId);
      if (card.outcome === "saving") this.saving.set(key, card);
      else this.saving.delete(key);
      if (card.state === "pending" || card.retryable) this.watchApproval(identity);
      else if (card.state !== "busy") {
        this.approvals.get(identity.productRunId)?.unsubscribe();
        this.approvals.delete(identity.productRunId);
      }
      this.refresh();
    }));
  }

  dispose(): void {
    this.disposed = true;
    for (const off of this.subscriptions.splice(0)) off();
    for (const subscription of this.approvals.values()) subscription.unsubscribe();
    this.approvals.clear();
    this.saving.clear();
    this.selections.clear();
    this.errors.clear();
  }

  private current(): boolean {
    return !this.disposed && !!this.piSessionId && this.session.bodyAuthority === "pi_session_only"
      && this.session.id === this.conversationId && this.plugin.settings.activeSessionId === this.conversationId
      && this.session.piSessionId === this.piSessionId;
  }

  private refresh(): void {
    if (this.current()) this.changed();
  }

  private watchApproval(identity: PiAgentApprovalIdentity): void {
    const { productRunId } = identity;
    if (this.approvals.has(productRunId)) return;
    // subscribeRun can notify synchronously when reopening an already waiting request.
    const subscription = this.plugin.subscribePiAgentApproval(identity, () => {
      if (!this.approvals.has(productRunId)) return;
      // Repeated failures can issue identical previews with different one-shot decisions.
      this.approvalVersion++;
      this.refresh();
    });
    this.approvals.set(productRunId, subscription);
  }

  snapshot(): (StaffProposalView | SettingsProposalView)[] {
    if (!this.current()) return [];
    const cards = this.plugin.companyService?.staffProposalsForRouter(this.conversationId) ?? [];
    const staff = new Map(cards.filter(c => c.piSessionId === this.piSessionId && c.routerConversationId === this.conversationId)
      .map(c => [callKey(c.productRunId, c.toolCallId), c]));
    const result: (StaffProposalView | SettingsProposalView)[] = [];
    const users = new Map<string, string | undefined>();
    for (const message of this.session.messages) {
      if (message.role === "user") {
        const id = piEntryIdFromProjectedMessageId(message.id);
        if (id) users.set(id, message.runId);
        continue;
      }
      if (message.role !== "tool" || !message.runId) continue;
      const toolCallId = piToolCallIdFromProjectedMessageId(message.id);
      if (!toolCallId) continue;
      const key = callKey(message.runId, toolCallId);
      const proposal = staff.get(key);
      if (proposal && users.get(proposal.userEntryId) === proposal.productRunId) result.push(this.staffView(message.id, proposal));
      else if (message.settingsCard || message.title === "settings_update") {
        const view = this.settingsView(message, { conversationId: this.conversationId, piSessionId: this.piSessionId,
          productRunId: message.runId, toolCallId }, key);
        if (view) result.push(view);
      }
    }
    return result;
  }

  private contains(messageId: string, run: string): boolean {
    return this.current() && this.session.messages.some(m => m.id === messageId && m.role === "tool" && m.runId === run);
  }

  private settingsView(message: ChatMessage, identity: PiAgentApprovalIdentity, key: string): SettingsProposalView | undefined {
    const binding = message.settingsCard ? null : this.plugin.piAgentApprovalBinding(identity);
    const card = message.settingsCard ?? binding?.settingsCard ?? this.saving.get(key);
    if (!card) return;
    const en = this.plugin.settings.settingsLanguage === "en";
    const actions: ProposalAction[] = [];
    const current = () => this.contains(message.id, identity.productRunId);
    if (binding?.settingsCard && (card.outcome === "review" || card.outcome === "changed"
      || card.outcome === "not_saved" && binding.settingsCard.retryable)) {
      this.watchApproval(identity);
      // Bind this exact waiter. Looking up a fresh waiter on click could approve a changed preview.
      const retry = card.outcome === "not_saved";
      actions.push({ label: en ? "Cancel" : "取消", run: () => current() && binding.decide("reject") },
        { label: retry ? en ? "Retry" : "重试" : en ? "Confirm changes" : "确认修改", run: () => current() && binding.decide("approve") });
    } else {
      const targets = new Map<ProposalDestination, string[]>();
      for (const row of card.rows) {
        const destination = card.outcome === "unverified" ? reviewDestination(row.key) : row.destination;
        if (!destination) continue;
        const names = targets.get(destination) ?? [];
        names.push(row.name);
        targets.set(destination, names);
      }
      if (card.destination && !targets.size) targets.set(card.destination, []);
      for (const [destination, names] of targets) actions.push({
        label: en ? "Go to settings" : "前往设置", destination,
        settingNames: targets.size > 1 ? names : undefined, run: () => {
          if (!current()) return false;
          this.openSettings(destination);
          return true;
        }
      });
    }
    const heading = card.outcome === "saved" || card.outcome === "partial" ? card.message : undefined;
    // Older receipts keep the original wording on disk. Only refresh the system message.
    const body = card.outcome === "unverified" ? this.plugin.getAgentSettings().card("unverified", [...card.rows]).message
      : card.outcome === "not_saved" && !binding?.settingsCard?.retryable ? withoutRetry(card.message) : card.message;
    return { key, kind: "settings", messageId: message.id, historical: !!message.settingsCard, card, actions,
      approvalVersion: binding ? this.approvalVersion : undefined,
      title: card.rows.length ? en ? "Change EchoInk settings" : "修改 EchoInk 设置" : "",
      heading, progress: card.state === "busy" ? card.message : undefined, body: heading || card.state === "busy" ? "" : body };
  }

  private staffView(messageId: string, card: StaffCard): StaffProposalView {
    const service = this.plugin.companyService!;
    const { id, revision, stage, routerConversationId: router } = card;
    const en = service.staffEnglish;
    const dispatch = stage === "dispatch_failed" || stage === "dispatching";
    const locked = card.locked || this.submitting.has(id);
    const draft = this.selections.get(id);
    const ids = draft?.revision === revision && !card.locked ? draft.ids : new Set(card.selectedIds);
    if (!locked) this.selections.set(id, { revision, ids });
    const valid = () => this.contains(messageId, card.productRunId) && this.plugin.companyService === service
      && this.session.messages.some(m => m.role === "user" && m.runId === card.productRunId && piEntryIdFromProjectedMessageId(m.id) === card.userEntryId)
      && !this.submitting.has(id) && service.staffProposalsForRouter(router).some(c => c.id === id && c.revision === revision && !c.readOnly);
    const submit = async (positive: boolean): Promise<boolean> => {
      if (!valid()) return false;
      this.submitting.set(id, { revision, positive });
      this.errors.delete(id);
      try {
        this.refresh();
        if (!positive) {
          if (dispatch) await service.deferStaffDispatch(router, id, revision);
          else await service.rejectStaffProposal(router, id, revision);
        } else if (dispatch || stage === "save_failed" && ids.size === card.selectedIds.length && card.selectedIds.every(item => ids.has(item))) {
          await service.retryStaffProposal(router, id, revision);
        } else {
          await service.confirmStaffProposal(router, id, revision, [...ids]);
        }
        this.selections.delete(id);
        return true;
      } catch (error) {
        if (this.current()) this.errors.set(id, { revision, text: staffErrorMessage(error, service.staffEnglish) });
        return false;
      } finally {
        this.submitting.delete(id);
        this.refresh();
      }
    };
    const actions: ProposalAction[] = [];
    if (!card.readOnly && !this.submitting.has(id) && (stage === "pending" || card.retryable)) {
      const confirm = card.kind === "hire" ? en ? "Hire" : "同意招聘" : en ? "Approve update" : "同意补充";
      actions.push({ label: dispatch ? en ? "Skip assignment" : "暂不派发" : en ? "Decline" : "不同意", run: () => submit(false) },
        { label: dispatch ? en ? "Reassign" : "重新派发" : card.retryable ? en ? "Retry" : "重试" : confirm, run: () => submit(true) });
    }
    const error = this.errors.get(id);
    const flight = this.submitting.get(id);
    const starting = flight?.revision === revision && flight.positive;
    return { key: id, kind: card.kind, messageId, card, title: card.after.name, heading: card.heading,
      progress: card.state === "busy" ? card.message : !starting ? undefined
        : dispatch ? en ? "Assigning" : "派发中" : en ? "Saving" : "保存中",
      body: error?.revision === revision ? error.text : card.state === "busy" || starting ? ""
        : stage === "save_failed" && !card.retryable ? withoutRetry(card.message) : card.message,
      selectedIds: [...ids], actions, select: locked ? undefined : (resourceId, checked) => {
        if (!valid() || !card.resources.some(r => r.id === resourceId)) return;
        if (checked) ids.add(resourceId);
        else ids.delete(resourceId);
        this.errors.delete(id);
        this.refresh();
      } };
  }
}
