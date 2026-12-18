import assert from "node:assert/strict";
import { build } from "esbuild";

const bundled = await build({
  stdin: { contents: `
    export { MobileMaintenanceJournal } from "./src/mobile/knowledge-maintenance-journal";
    export { MobileKnowledgeMaintenanceService } from "./src/mobile/knowledge-maintenance-service";
    export { emptyKnowledgeFolderBindings } from "./src/knowledge-base/folder-bindings";
    export { isInboxSourcePending } from "./src/knowledge-base/maintenance-source-state";
    export { rawMarkdownBody } from "./src/knowledge-base/raw-digest-core";
  `, resolveDir: process.cwd(), loader: "ts" },
  bundle: true, platform: "browser", format: "esm", write: false, metafile: true
});
assert.ok(!Object.keys(bundled.metafile.inputs).some(path => path.startsWith("src/platform/desktop-")));
const api = await import(`data:text/javascript;base64,${Buffer.from(bundled.outputFiles[0].text).toString("base64")}`);
const raw = "Raw/Queue.md", inbox = "Inbox/Backup.md", old = "Wiki/Queue depth.md", created = "Wiki/Backup window.md";
const rawBody = "The queue can hold a maximum of forty messages. Workers claim one entry every minute.\n";
const inboxBody = "The backup runs during the quietest hour of the night. A single verification follows every copy.\n";
const oldContent = `---\ntags: [preserve]\n何时需要: "Custom queue note"\n何时不需要: "Not backups"\n---\n\n# Queue depth\n\nKeep this handwritten introduction.\n\n## Operations\n\nKeep this section intact.\n`;

function fixture() {
  const docs = new Map([[raw, rawBody], [inbox, inboxBody], [old, oldContent], ["Read only/Private.md", "# Keep out\n"]]);
  const files = new Map();
  const local = new Map(), folders = new Set(["Raw", "Inbox", "Wiki", "Read only"]);
  const writes = [], requests = [];
  const bindings = api.emptyKnowledgeFolderBindings();
  for (const [role, path] of [["raw", "Raw"], ["inbox", "Inbox"], ["wiki", "Wiki"]]) {
    bindings.roles[role] = { enabled: true, readPaths: [path], writePath: path, allowedSubdirectories: [] };
  }
  bindings.roles.raw.readPaths.push("Read only");
  const settings = { knowledgeBase: { folderBindings: bindings, initialization: { status: "initialized" } } };
  const hooks = {};
  const write = (path, current) => {
    docs.set(path, current);
    if (!files.has(path)) files.set(path, { path, basename: path.split("/").at(-1).replace(/\.md$/u, ""), stat: { mtime: 0, size: 0 } });
    const file = files.get(path);
    file.stat = { mtime: file.stat.mtime + 1, size: Buffer.byteLength(current) };
    return file;
  };
  for (const [path, content] of docs) write(path, content);
  const app = {
    workspace: { getLeavesOfType: () => [] },
    metadataCache: { getFileCache: () => null },
    vault: {
      getName: () => "Synthetic vault",
      getFiles: () => [...files.values()],
      getMarkdownFiles: () => [...files.values()],
      getFileByPath: path => files.get(path) ?? null,
      getAbstractFileByPath: path => files.get(path) ?? (folders.has(path) ? { path } : null),
      getFolderByPath: path => folders.has(path) ? { path } : null,
      adapter: {
        async stat(path) { return folders.has(path) ? { type: "folder" } : docs.has(path) ? { type: "file", ...files.get(path).stat } : null; },
        async read(path) { return docs.get(path); },
        async exists(path) { return docs.has(path) || folders.has(path); },
        async write(path, text) {
          assert.match(path, /\/.echoink-maintenance-[a-f0-9]+\.tmp$/u);
          docs.set(path, text);
          hooks.stage?.(path);
        },
        async remove(path) { docs.delete(path); },
        async rename(from, path) {
          assert.equal(docs.has(path), false);
          write(path, docs.get(from)); docs.delete(from); writes.push(path);
          hooks.afterWrite?.(path);
        }
      },
      async process(file, update) {
        hooks.beforeWrite?.(file.path);
        const updated = update(docs.get(file.path));
        write(file.path, updated); writes.push(file.path);
        hooks.afterWrite?.(file.path);
        return updated;
      }
    }
  };
  const model = async (_system, prompt) => {
    const args = JSON.parse(prompt);
    requests.push(args.source ? "analyze" : "plan");
    hooks.model?.(args);
    if (args.source) {
      const queue = args.source.startsWith("The queue");
      return JSON.stringify({ summary: queue ? "Queue sizing constraints." : "Nightly backup schedule.",
        units: [{ title: queue ? "Queue depth" : "Backup window", type: "概念", domain: "Operations", aliases: queue ? [] : ["Backup schedule", "When should backups run?", "怎么用"],
          points: [queue ? "Bounded buffer capacity" : "Choose a time of low demand"],
          quote: queue ? "The queue can hold a maximum of forty messages." : "The backup runs during the quietest hour of the night." }] });
    }
    if (hooks.propose) return JSON.stringify(hooks.propose(args));
    return JSON.stringify({ pages: args.units.map(unit => {
      const queue = unit.title === "Queue depth";
      return { unitIds: [unit.id], title: unit.title, target: queue ? old : null,
        reason: queue ? "The existing note describes the same queue." : "There is no existing scheduling note.",
        body: queue ? "The operating limit is 40 entries, so use backpressure before saturation." : "Reserve off-peak time for replication and leave room for an integrity check.",
        何时需要: "Scheduling nightly backups.", 何时不需要: "Choosing queue sizes.",
        lead: "Choose a low-demand period and budget time for validation." };
    }) });
  };
  const read = async () => structuredClone(local.get("vault") ?? { version: 1, history: [] });
  const journal = new api.MobileMaintenanceJournal({ read, async change(apply) {
    const state = apply(await read());
    hooks.beforeSave?.(state);
    local.set("vault", structuredClone(state));
  } });
  const service = () => new api.MobileKnowledgeMaintenanceService(app, () => settings, model, () => {}, journal);
  const run = (service, paths = [], signal = new AbortController().signal) => service.run(paths, () => {}, signal);
  return { app, service, run, docs, local, writes, requests, write, settings, hooks };
}

async function test(name, check) {
  await check();
  console.log(`OK ${name}`);
}

await test("new and updated Wiki, preserved source body, read-only skip and no pending after syncing notes", async () => {
  const first = fixture(), service = first.service();
  assert.deepEqual((await service.select("", 0)).files.map(file => file.path).sort(), [inbox, raw]);
  assert.deepEqual(await first.run(service, [raw, inbox, "Read only/Private.md"]), { status: "completed", sources: 2, pages: 2 });
  assert.deepEqual(first.writes, [old, created, raw, inbox]);
  assert.match(first.docs.get(old), /Keep this handwritten introduction\./u);
  assert.match(first.docs.get(old), /Keep this section intact\./u);
  assert.match(first.docs.get(created), /echoink-source/u);
  assert.match(first.docs.get(old), /何时需要: "Custom queue note"\n何时不需要: "Not backups"/u);
  const added = first.docs.get(created);
  assert.match(added, /何时需要: "Scheduling nightly backups\."/u);
  assert.match(added, /何时不需要: "Choosing queue sizes\."/u);
  assert.ok(added.includes("Backup schedule") && added.includes("When should backups run?") && !added.includes("怎么用"));
  assert.equal(api.rawMarkdownBody(first.docs.get(raw)), rawBody);
  assert.equal(api.rawMarkdownBody(first.docs.get(inbox)), inboxBody);
  assert.equal(first.docs.get("Read only/Private.md"), "# Keep out\n");
  assert.equal(first.requests.length, 3);
  assert.deepEqual(await first.run(service, [raw, inbox]), { status: "noop" });
  assert.equal(first.requests.length, 3);
  const second = fixture();
  for (const path of [raw, inbox, old, created]) second.write(path, first.docs.get(path));
  assert.equal(second.local.size, 0);
  assert.deepEqual((await second.service().select("", 0)).files, []);
  assert.equal(api.isInboxSourcePending(inbox, second.docs.get(inbox), { maintenance: new Map(), registry: {} }), false);
});

await test("mobile rejects missing or multiline usage before persisting a draft", async () => {
  for (const value of [undefined, "", "first\nsecond"]) {
    const f = fixture();
    f.hooks.propose = args => ({ pages: [{ unitIds: [args.units[0].id], title: "Backups", target: null,
      reason: "New topic", lead: "Backup policy", body: "Reserve time after midnight.", 何时需要: "Scheduling", 何时不需要: value }] });
    assert.equal((await f.run(f.service(), [inbox])).status, "failed");
    assert.deepEqual(f.writes, []);
    assert.equal(f.requests.length, 2);
  }
});

await test("mobile links a process to its mandatory rule within a batch", async () => {
  const f = fixture();
  f.hooks.propose = args => {
    assert.ok(args.relationTypes.includes("约束") && args.relationTypes.includes("受约束"));
    const rule = args.units.find(unit => unit.title === "Queue depth");
    return { pages: args.units.map(unit => unit === rule ? {
      unitIds: [unit.id], target: old, reason: "Same capacity limit", body: "Limit inserts to available capacity."
    } : { unitIds: [unit.id], title: unit.title, target: null, reason: "Separate process",
      lead: "Nightly replication procedure.", body: "Schedule replication after hours and respect the queue cap.",
      何时需要: "Running backups", 何时不需要: "Changing limits",
      related: { unitId: rule.id, type: "约束", reason: "Backup jobs must stay within the cap.", reverseReason: "The cap applies to nightly backups." } }) };
  };
  assert.equal((await f.run(f.service(), [raw, inbox])).status, "completed");
  assert.match(f.docs.get(created), /- 约束：\[\[Wiki\/Queue depth.md\|Queue depth\]\] — Backup jobs must stay within the cap./u);
  assert.match(f.docs.get(old), /- 受约束：\[\[Wiki\/Backup window.md\|Backup window\]\] — The cap applies to nightly backups./u);
  const before = [f.docs.get(created), f.docs.get(old)], writes = [...f.writes];
  assert.deepEqual(await f.run(f.service(), [raw, inbox]), { status: "noop" });
  assert.deepEqual([f.docs.get(created), f.docs.get(old)], before);
  assert.deepEqual(f.writes, writes);
  assert.equal(f.requests.length, 3);
});

await test("a source edit during generation stops before any write", async () => {
  const f = fixture();
  f.hooks.model = args => { if (args.pages === undefined && !args.source) f.write(raw, rawBody + "A changed line.\n"); };
  const outcome = await f.run(f.service(), [raw]);
  assert.equal(outcome.status, "review");
  assert.deepEqual(f.writes, []);
  assert.match(f.docs.get(raw), /changed line/u);
});

await test("a concurrent target edit inside Vault.process is preserved", async () => {
  const f = fixture();
  f.hooks.beforeWrite = path => { if (path === old) f.write(old, oldContent + "\nNew handwritten text.\n"); };
  assert.equal((await f.run(f.service(), [raw])).status, "review");
  assert.deepEqual(f.writes, []);
  assert.match(f.docs.get(old), /New handwritten text/u);
});

await test("cold resume skips a page with durable readback even when the parent checkpoint is missing", async () => {
  const f = fixture();
  f.hooks.beforeSave = state => {
    if (state.batch?.record?.p1?.committedPages["page-1"]) throw new Error("Injected close after durable readback");
  };
  assert.equal((await f.run(f.service(), [raw, inbox])).status, "failed");
  assert.deepEqual(f.writes, [old]);
  const after = f.docs.get(old);
  f.hooks.beforeSave = undefined;
  f.write(old, after + "\nNew handwritten text after restart.\n");
  assert.deepEqual(await f.run(f.service()), { status: "completed", sources: 2, pages: 2 });
  assert.equal(f.docs.get(old), after + "\nNew handwritten text after restart.\n");
  assert.deepEqual(f.writes, [old, created, raw, inbox]);
  assert.equal(f.requests.length, 3);
});

await test("no readback receipt stops cold resume and does not repeat the write", async () => {
  const f = fixture();
  f.hooks.afterWrite = path => { if (path === old) throw new Error("Injected close during Vault write"); };
  assert.equal((await f.run(f.service(), [raw, inbox])).status, "review");
  f.hooks.afterWrite = undefined;
  assert.equal((await f.run(f.service())).status, "review");
  assert.deepEqual(f.writes, [old]);
  assert.equal(f.requests.length, 3);
});

await test("readback for source properties avoids repeating a source write", async () => {
  const f = fixture();
  f.hooks.beforeSave = state => {
    if (state.batch?.record?.p1?.finalizedSources.includes(raw)) throw new Error("Injected close after source readback");
  };
  assert.equal((await f.run(f.service(), [raw])).status, "failed");
  f.hooks.beforeSave = undefined;
  assert.deepEqual(await f.run(f.service()), { status: "completed", sources: 1, pages: 1 });
  assert.deepEqual(f.writes, [old, raw]);
});

await test("uninitialized, out-of-scope paths and read-only sources do not invoke a model", async () => {
  const f = fixture(), service = f.service();
  assert.equal((await f.run(service, ["../x.md", "Wiki/Queue depth.md", "Read only/Private.md"])).status, "noop");
  f.settings.knowledgeBase.initialization.status = "not-started";
  assert.equal((await service.select("", 0)).initialized, false);
  assert.equal(f.requests.length, 0);
});

await test("a failed new-page stage leaves no partial Wiki and resumes the original draft", async () => {
  const f = fixture();
  f.hooks.stage = path => { f.docs.set(path, "truncated write"); throw Error("Interrupted staging write"); };
  assert.equal((await f.run(f.service(), [inbox])).status, "failed");
  assert.equal(f.docs.has(created), false);
  assert.ok(![...f.docs.keys()].some(path => path.endsWith(".tmp")));
  f.hooks.stage = undefined;
  assert.deepEqual(await f.run(f.service()), { status: "completed", sources: 1, pages: 1 });
  assert.deepEqual(f.writes, [created, inbox]);
  assert.equal(f.requests.length, 2);
});
