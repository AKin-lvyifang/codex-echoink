import { atomicWriteJsonFile, readJsonFileIfPresent, serializePiNativeFileWrite } from "../harness/pi-native/file-store-utils";
import { emptyCompanyDocument, normalizeCompanyDocument } from "./logic";
import type { CompanyDocument } from "./types";

/** Projects, dispatches and the project record, in one desktop-only JSON file beside the Conversation Catalog. */
export class CompanyStore {
  private doc: CompanyDocument = emptyCompanyDocument();
  private loaded = false;
  private loading?: Promise<CompanyDocument>;
  private readonly listeners = new Set<() => void>();
  constructor(private readonly file: string) {}
  async load(): Promise<CompanyDocument> {
    if (this.loaded) return this.doc;
    if (!this.loading) this.loading = (async () => {
      this.doc = normalizeCompanyDocument(await readJsonFileIfPresent(this.file, "公司记录"));
      this.loaded = true;
      return this.doc;
    })().finally(() => { this.loading = undefined; });
    return this.loading;
  }
  snapshot(): CompanyDocument { return this.doc; }
  subscribe(listener: () => void): () => void { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; }
  /** Serialize the whole change. Only a durable record can become a visible receipt. */
  async mutate(change: (doc: CompanyDocument) => CompanyDocument): Promise<CompanyDocument> {
    await this.load();
    return serializePiNativeFileWrite(this.file, async () => {
      const next = normalizeCompanyDocument(change(structuredClone(this.doc)));
      await atomicWriteJsonFile(this.file, next, "公司记录", value => normalizeCompanyDocument(value));
      this.doc = next;
      for (const listener of this.listeners) {
        try { listener(); } catch { /* A view cannot roll back a durable change. */ }
      }
      return next;
    });
  }
}
