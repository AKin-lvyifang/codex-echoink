import type { App } from "obsidian";
import type { KnowledgeMaintenanceRecord } from "../knowledge-base/maintenance-record";
import type { MaintenanceP1Action, MaintenanceWritingItem } from "../knowledge-base/maintenance-p1-contract";
import { sha256Hex } from "../utils/sha256";

interface WriteIntent {
  path: string;
  before: string | null;
  after: string;
  readback: boolean;
}

export interface MobileMaintenanceBatch {
  id: string;
  bindings: string;
  sources: Record<string, string>;
  record?: KnowledgeMaintenanceRecord;
  proposal?: {
    plan: MaintenanceWritingItem[];
    drafts: Record<string, Pick<MaintenanceP1Action, "content" | "sectionPatches">>;
    targetRevisions: Record<string, string>;
  };
  writes: Record<string, WriteIntent>;
}
export interface MobileMaintenanceJournalState {
  version: 1;
  batch?: MobileMaintenanceBatch;
  history: KnowledgeMaintenanceRecord[];
}

export interface MobileMaintenanceJournalStore {
  read(): Promise<MobileMaintenanceJournalState>;
  change(apply: (current: MobileMaintenanceJournalState) => MobileMaintenanceJournalState): Promise<void>;
}

const DATABASE = "echoink-mobile-knowledge-maintenance";
const STORE = "vaults";
const unavailable = () => new Error("本机整理记录暂时不可用。");

function parse(raw: unknown): MobileMaintenanceJournalState {
  if (raw === undefined) return { version: 1, history: [] };
  if (typeof raw !== "string") throw unavailable();
  const state = JSON.parse(raw) as MobileMaintenanceJournalState;
  if (state?.version !== 1 || !Array.isArray(state.history)) throw unavailable();
  return state;
}

/** Outside Vault files and sync. A resolved write has completed a strict disk transaction. */
export function mobileMaintenanceJournalStore(app: App): MobileMaintenanceJournalStore {
  const open = () => new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DATABASE, 1);
    request.onupgradeneeded = () => { request.result.createObjectStore(STORE); };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? unavailable());
  });

  const transact = async (apply?: (state: MobileMaintenanceJournalState) => MobileMaintenanceJournalState): Promise<MobileMaintenanceJournalState> => {
    const resource = new URL(app.vault.adapter.getResourcePath(`${app.vault.configDir}/app.json`));
    // Obsidian assigns a fresh resource host on startup. The path carries the
    // full Vault location and distinguishes copies with the same folder name.
    const key = sha256Hex(resource.pathname);
    const database = await open();
    try {
      return await new Promise((resolve, reject) => {
        const transaction = apply ? database.transaction(STORE, "readwrite", { durability: "strict" })
          : database.transaction(STORE, "readonly");
        if (apply && transaction.durability !== "strict") {
          transaction.abort();
          reject(unavailable());
          return;
        }
        const table = transaction.objectStore(STORE);
        let state: MobileMaintenanceJournalState;
        let failure: Error | undefined;
        transaction.oncomplete = () => resolve(state);
        transaction.onabort = () => reject(failure ?? transaction.error ?? unavailable());
        const request = table.get(key);
        request.onsuccess = () => {
          try {
            state = parse(request.result);
            if (apply) table.put(JSON.stringify(apply(state)), key);
          } catch (error) {
            failure = error instanceof Error ? error : unavailable();
            transaction.abort();
          }
        };
      });
    } finally {
      database.close();
    }
  };
  return { read: () => transact(), change: async apply => { await transact(apply); } };
}

export class MobileMaintenanceJournal {
  constructor(private readonly storage: MobileMaintenanceJournalStore) {}

  read(): Promise<MobileMaintenanceJournalState> { return this.storage.read(); }

  begin(batch: MobileMaintenanceBatch): Promise<void> {
    return this.storage.change(state => {
      if (state.batch) throw new Error("请先继续本机的整理批次。");
      return { ...state, batch };
    });
  }

  update(batch: MobileMaintenanceBatch): Promise<void> {
    return this.storage.change(state => {
      if (state.batch?.id !== batch.id) throw new Error("本机整理批次已变化。");
      return { ...state, batch };
    });
  }

  finish(batch: MobileMaintenanceBatch, record: KnowledgeMaintenanceRecord): Promise<void> {
    return this.storage.change(state => {
      if (state.batch?.id !== batch.id) throw new Error("本机整理批次已变化。");
      // Keep the visible receipt. Drop completed drafts, snapshots and write intents.
      const { p1: _p1, ...receipt } = record;
      return { version: 1, history: [receipt, ...state.history].slice(0, 20) };
    });
  }
}
