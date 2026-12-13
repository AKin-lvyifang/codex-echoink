import { TFile, type App, type TAbstractFile } from "obsidian";

type Vault = App["vault"];
type MetadataCache = App["metadataCache"];
type Change = Readonly<{ file: TAbstractFile; path: string; isFile: boolean }>;
export type VaultFileChange = Change & (
  { kind: "create" | "modify" | "delete" } | { kind: "rename"; oldPath: string }
);
type MetadataChange = Readonly<{ file?: TFile; path?: string }>;
type Listener<T> = (event: T) => void;
type Subscription<T> = { listener: Listener<T>; active: boolean };
type Group<T> = { subscribers: readonly Subscription<T>[]; detach: () => void };

const vaultGroups = new WeakMap<Vault, Group<VaultFileChange>>();
const metadataGroups = new WeakMap<Vault, WeakMap<MetadataCache, Group<MetadataChange>>>();

/** One synchronous Vault listener per event, released with its last subscriber. */
export function subscribeVaultFileChanges(vault: Vault, listener: Listener<VaultFileChange>): () => void {
  if (!vault.on) return () => {};
  return subscribe(vaultGroups, vault, emit => {
    const changed = (kind: "create" | "modify" | "delete") => (file: TAbstractFile) =>
      emit({ file, path: file.path, isFile: file instanceof TFile, kind });
    const refs = [
      vault.on("create", changed("create")), vault.on("modify", changed("modify")), vault.on("delete", changed("delete")),
      vault.on("rename", (file, oldPath) => emit({ file, path: file.path, isFile: file instanceof TFile, kind: "rename", oldPath }))
    ];
    return () => { for (const ref of refs) vault.offref?.(ref); };
  }, listener);
}

/** Metadata changes are distinct from Vault writes and arrive in host order. */
export function subscribeVaultMetadataChanges(app: App, listener: Listener<MetadataChange>): () => void {
  const cache = app.metadataCache;
  if (!cache?.on) return () => {};
  let groups = metadataGroups.get(app.vault);
  if (!groups) { groups = new WeakMap(); metadataGroups.set(app.vault, groups); }
  return subscribe(groups, cache, emit => {
    const ref = cache.on("changed", file => emit({ file, path: file?.path }));
    return () => cache.offref?.(ref);
  }, listener);
}

function subscribe<Host extends object, Event>(groups: WeakMap<Host, Group<Event>>, host: Host,
  attach: (emit: Listener<Event>) => () => void, listener: Listener<Event>): () => void {
  const subscription = { listener, active: true };
  let group = groups.get(host);
  if (group) group.subscribers = [...group.subscribers, subscription];
  else {
    const first: Group<Event> = { subscribers: [subscription], detach: () => {} };
    groups.set(host, first);
    first.detach = attach(event => {
      // Additions join the next event. Removing a subscriber is immediate, even
      // during another subscriber's callback. Separate callbacks cannot block each other.
      for (const subscriber of first.subscribers) {
        if (!subscriber.active) continue;
        try { subscriber.listener(event); }
        catch { console.error("EchoInk Vault event subscriber failed"); }
      }
    });
    group = first;
  }
  const attached = group;
  return () => {
    if (!subscription.active) return;
    subscription.active = false;
    attached.subscribers = attached.subscribers.filter(item => item !== subscription);
    if (attached.subscribers.length === 0) {
      groups.delete(host);
      attached.detach();
    }
  };
}
