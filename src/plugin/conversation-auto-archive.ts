import type { AutoArchiveCandidate, FileConversationCatalog } from "../harness/pi-native/file-conversation-catalog";
import type { FileProductRunStore } from "../harness/pi-native/file-product-run-store";

const ARCHIVE_BATCH_SIZE = 32;

export interface AutoArchivePort {
  days(): number;
  catalog: Pick<FileConversationCatalog, "listAutoArchiveCandidates" | "archiveInactive">;
  runs: Pick<FileProductRunStore, "recentlyActiveConversations" | "archiveActivityReader">;
  isProtected(id: string): boolean;
  sync(): Promise<void>;
  prepare(id: string, current: () => boolean): Promise<void>;
  archived(ids: readonly string[]): Promise<void>;
  changed(): Promise<void>;
  onError(): void;
}

/** Local lifecycle only: one timer, one scan, no model or provider dependency. */
export class ConversationAutoArchive {
  private timer: number | undefined;
  private flight: Promise<void> | undefined;
  private generation = 0;
  private configuredDays = 0;
  private disposed = false;
  constructor(private readonly port: AutoArchivePort, private readonly now = Date.now) {}
  configure(): void {
    if (this.disposed) return;
    const days = this.port.days();
    if (days === this.configuredDays) return;
    this.configuredDays = days; this.generation++;
    if (this.timer !== undefined) window.clearInterval(this.timer);
    this.timer = undefined;
    if (!days) return;
    void this.scan();
    this.timer = window.setInterval(() => { void this.scan(); }, 60 * 60 * 1_000);
  }
  async scan(): Promise<void> {
    if (this.disposed || !this.port.days()) return;
    if (this.flight) return this.flight;
    const generation = this.generation;
    const days = this.port.days();
    const live = () => !this.disposed && generation === this.generation && this.port.days() === days;
    const work = async () => {
      let changed = false;
      let incomplete = false;
      const available = (id: string) => live() && !this.port.isProtected(id);
      try {
        const cutoff = this.now() - days * 86_400_000;
        const listed = await this.port.catalog.listAutoArchiveCandidates(cutoff);
        if (!live()) return;
        const candidates = listed.filter(entry => available(entry.conversationId));
        if (!candidates.length) return;
        // Only use hints to exclude recent work. A missing or legacy index
        // falls back to checking actual run files for these conversations.
        const recent = await this.port.runs.recentlyActiveConversations(
          new Set(candidates.map(entry => entry.conversationId)), cutoff, live
        ).catch(() => undefined);
        if (!live()) return;
        const pending = candidates.filter(entry => !recent?.has(entry.conversationId));
        if (!pending.length) return;
        // Only the initial set can be archived. Synchronize its metadata
        // once, then read each group's newest drafts, identity and status.
        await this.port.sync();
        const readActivity = this.port.runs.archiveActivityReader();
        for (let offset = 0; offset < pending.length && live(); offset += ARCHIVE_BATCH_SIZE) {
          const group = pending.slice(offset, offset + ARCHIVE_BATCH_SIZE).filter(entry => available(entry.conversationId));
          if (!group.length) continue;
          const activity = await readActivity(group.map(entry => entry.conversationId), live);
          if (!live()) return;
          const current = await this.port.catalog.listAutoArchiveCandidates(cutoff, group);
          const prepared: AutoArchiveCandidate[] = [];
          for (const entry of current) {
            const id = entry.conversationId;
            const idle = () => available(id) && activity.latest(id) < cutoff;
            if (!idle()) continue;
            try {
              await this.port.prepare(id, idle);
              if (idle()) prepared.push(entry);
            } catch { incomplete = true; }
          }
          if (!prepared.length || !live()) continue;
          // Preparation can yield to new work. Check activity once more,
          // then check drafts, status and live writers in the write lane.
          const finalActivity = await readActivity(prepared.map(entry => entry.conversationId), live);
          if (!live()) return;
          const archived = await this.port.catalog.archiveInactive(prepared, cutoff, id => available(id) && finalActivity.latest(id) < cutoff);
          if (!archived.length) continue;
          changed = true;
          await this.port.archived(archived);
        }
      } catch { incomplete = true; }
      finally {
        if (incomplete) this.port.onError();
        if (changed) await this.port.changed();
      }
    };
    this.flight = work().catch(() => this.port.onError()).finally(() => {
      this.flight = undefined;
      // A setting changed while awaiting local IO: apply the new interval now.
      if (!this.disposed && this.port.days() && generation !== this.generation) void this.scan();
    });
    return this.flight;
  }
  async dispose(): Promise<void> {
    this.disposed = true; this.generation++;
    if (this.timer !== undefined) window.clearInterval(this.timer);
    this.timer = undefined;
    await this.flight;
  }
}
