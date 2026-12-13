import assert from "node:assert/strict";
import { access, mkdtemp, readFile, rm, unlink, writeFile } from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import type {
  PiConversationCatalogEntry,
  PiProductRunRecord
} from "../../harness/pi-native/contracts";
import { FileProductRunStore } from "../../harness/pi-native/file-product-run-store";
import { stablePathToken } from "../../harness/pi-native/file-store-utils";
import { newMaintenanceProgress } from "../../knowledge-base/maintenance-activity";
import { getDesktopFsPromises } from "../../platform/desktop-filesystem";

const SCALE_RUN_COUNT = 2_000;
const TARGET_CONVERSATION_ID = "conversation-scale-target";
const TARGET_RUN_ID = "scale-run-1000";
const VAULT_ID = "vault-scale";

export async function runProductRunScaleTests(): Promise<void> {
  const storageRootPath = await mkdtemp(
    path.join(os.tmpdir(), "echoink-product-run-scale-")
  );
  try {
    const catalog = {
      get: async (conversationId: string): Promise<PiConversationCatalogEntry> => ({
        conversationId,
        piSessionId: `pi-${conversationId}`,
        vaultId: VAULT_ID,
        title: conversationId,
        status: "active",
        defaultMemoryMode: "normal",
        createdAt: 0,
        updatedAt: 0
      })
    };
    const writer = new FileProductRunStore({
      storageRootPath,
      vaultId: VAULT_ID,
      catalog
    });
    const missing = path.join(storageRootPath, "missing");
    const absentCachePath = path.join(missing, "other-device", "cache.json");
    const coldInspection = new FileProductRunStore({ storageRootPath: missing, vaultId: VAULT_ID, catalog, metadataCachePath: absentCachePath });
    assert.deepEqual(await coldInspection.listReadOnly(TARGET_CONVERSATION_ID), []);
    await assert.rejects(access(missing), { code: "ENOENT" });
    await writer.initialize();
    for (let index = 0; index < SCALE_RUN_COUNT; index += 1) {
      await writer.create(scaleRun(index));
    }

    const metadataCachePath = path.join(storageRootPath, "device-local", "product-run-index.v1.json");
    const options = {
      storageRootPath,
      vaultId: VAULT_ID,
      catalog,
      now: () => 10_000,
      metadataCachePath
    };
    const firstOpen = new FileProductRunStore(options);
    await firstOpen.prepare();
    await assert.rejects(access(metadataCachePath), { code: "ENOENT" });
    assert.deepEqual(await firstOpen.listInitialMaintenanceRuns(new Set([TARGET_CONVERSATION_ID])), []);
    const snapshot = await readFile(metadataCachePath, "utf8");
    assert.ok(!snapshot.includes(TARGET_RUN_ID) && !snapshot.includes(TARGET_CONVERSATION_ID) && !snapshot.includes("entry-scale-"));
    const savedIndex = JSON.parse(snapshot) as { version: number; rows: unknown[][] };
    const legacyRows = savedIndex.rows.map(row => row.slice(0, 4));
    const legacyIndexPath = path.join(storageRootPath, "device-local", "legacy-index.json");
    await writeFile(legacyIndexPath, JSON.stringify({
      version: savedIndex.version, rows: legacyRows, checksum: stablePathToken(JSON.stringify(legacyRows))
    }));
    const legacy = new FileProductRunStore({ ...options, metadataCachePath: legacyIndexPath });
    assert.deepEqual(await legacy.recentlyActiveConversations(new Set([TARGET_CONVERSATION_ID]), 1, () => true), new Set(),
      "a legacy row without an activity timestamp provides no exclusion evidence");
    const latestActivity = legacy.archiveActivityReader();
    assert.equal((await latestActivity([TARGET_CONVERSATION_ID], () => true)).latest(TARGET_CONVERSATION_ID), scaleRun(1_000).updatedAt,
      "final verification reads the real timestamp of a legacy row");
    assert.deepEqual(await legacy.recentlyActiveConversations(new Set([TARGET_CONVERSATION_ID]), 1, () => true), new Set([TARGET_CONVERSATION_ID]),
      "a verified read can supply a positive hint");
    const store = new FileProductRunStore(options);
    await store.prepare();

    assert.deepEqual(
      (await store.list(TARGET_CONVERSATION_ID)).map((run) => run.productRunId),
      [TARGET_RUN_ID],
      "the startup metadata index must narrow a conversation list to its run"
    );
    assert.deepEqual((await store.listReadOnly(TARGET_CONVERSATION_ID)).map(run => run.productRunId), [TARGET_RUN_ID]);
    assert.equal(await readFile(metadataCachePath, "utf8"), snapshot, "read-only views do not persist index changes");

    // A warm target lookup must not parse unrelated ProductRun files again.
    // If it did, this intentionally corrupted unrelated body would fail it.
    const unrelatedRunId = "scale-run-1999";
    const unrelatedPath = path.join(store.rootPath, `${stablePathToken(unrelatedRunId)}.json`);
    await writeFile(
      unrelatedPath,
      "{ deliberately invalid JSON",
      "utf8"
    );
    const reusedIndex = new FileProductRunStore(options);
    const [invalidTask, validTask] = await Promise.allSettled([
      reusedIndex.listReadOnly("conversation-scale-1999"), reusedIndex.list(TARGET_CONVERSATION_ID)
    ]);
    assert.equal(invalidTask.status, "rejected");
    assert.equal((invalidTask as PromiseRejectedResult).reason.code, "store-corrupt");
    assert.deepEqual(validTask.status === "fulfilled" && validTask.value.map(run => run.productRunId), [TARGET_RUN_ID],
      "the first request's filter and error do not affect another query sharing its scan");
    assert.deepEqual(
      (await store.list(TARGET_CONVERSATION_ID)).map((run) => run.productRunId),
      [TARGET_RUN_ID]
    );
    assert.equal(
      (await store.read(TARGET_RUN_ID))?.productRunId,
      TARGET_RUN_ID,
      "a warm ID lookup must use its index entry rather than scan every run"
    );
    assert.deepEqual((await store.listReadOnly(TARGET_CONVERSATION_ID)).map(run => run.productRunId), [TARGET_RUN_ID],
      "a known corrupt run in another conversation cannot prevent this conversation from opening");
    await assert.rejects(store.listReadOnly("conversation-scale-1999"), { code: "store-corrupt" });
    await assert.rejects(store.listReadOnly(), { code: "store-corrupt" });

    const activity = { version: 1 as const, sourcePaths: ["synthetic.md"], progress: newMaintenanceProgress(1) };
    const moved = { ...scaleRun(1_999), conversationId: TARGET_CONVERSATION_ID, maintenanceActivity: activity };
    const raw = (run: PiProductRunRecord) => JSON.stringify({ schemaVersion: 1, vaultId: VAULT_ID, run });
    await writeFile(unrelatedPath, raw(moved));
    const visible = new Set([TARGET_CONVERSATION_ID]);
    const initial = await store.listInitialMaintenanceRuns(visible);
    assert.deepEqual(initial.map(run => run.productRunId), [unrelatedRunId], "activity discovery sees a file modified after startup");
    initial[0].maintenanceActivity!.sourcePaths.push("caller-modified.md");
    assert.deepEqual((await store.listInitialMaintenanceRuns(visible))[0].maintenanceActivity!.sourcePaths, ["synthetic.md"]);
    assert.deepEqual((await store.listReadOnly(TARGET_CONVERSATION_ID)).map(run => run.productRunId), [TARGET_RUN_ID, unrelatedRunId]);

    activity.progress.status = "completed";
    await writeFile(unrelatedPath, raw(moved));
    assert.deepEqual(await store.listInitialMaintenanceRuns(visible), [], "a completed single batch is no longer an initial activity");
    activity.progress.batch = { index: 1, total: 2 };
    await writeFile(unrelatedPath, raw(moved));
    assert.deepEqual((await store.listInitialMaintenanceRuns(visible)).map(run => run.productRunId), [unrelatedRunId],
      "completed batches still contribute to a multi-batch activity");
    await writeFile(unrelatedPath, raw({ ...moved, maintenanceActivity: { ...activity, recordId: "bound-record" } }));
    assert.deepEqual(await store.listInitialMaintenanceRuns(visible), [], "a bound maintenance record is shown by the record source");
    await unlink(unrelatedPath);
    assert.deepEqual((await store.listReadOnly(TARGET_CONVERSATION_ID)).map(run => run.productRunId), [TARGET_RUN_ID]);

    const activityBeforeUpdate = await store.archiveActivityReader()([TARGET_CONVERSATION_ID], () => true);
    assert.equal(activityBeforeUpdate.latest(TARGET_CONVERSATION_ID), scaleRun(1_000).updatedAt);
    const updated = await store.update(TARGET_RUN_ID, {
      state: "running",
      activeLeafId: "entry-scale-1000",
      updatedAt: 10_000
    });
    assert.equal(updated.state, "running");
    assert.equal(activityBeforeUpdate.latest(TARGET_CONVERSATION_ID), 10_000,
      "a writer that settled after activity IO is still visible inside the catalog edit");
    assert.equal(
      (await store.list(TARGET_CONVERSATION_ID))[0]?.state,
      "running",
      "updates must refresh the indexed run"
    );

    const targetPath = path.join(store.rootPath, `${stablePathToken(TARGET_RUN_ID)}.json`);
    const replacementPath = targetPath + ".external.tmp";
    await writeFile(replacementPath, raw({
      ...updated,
      activeLeafId: "external-leaf",
      updatedAt: 10_002,
      maintenanceActivity: { ...activity, progress: newMaintenanceProgress(10_002) }
    }));
    const fs = getDesktopFsPromises();
    const rename = fs.rename;
    try {
      fs.rename = async (from, to) => {
        await rename(from, to);
        // Emulate another process publishing immediately after our atomic rename.
        if (to === targetPath) await rename(replacementPath, targetPath);
      };
      const published = await store.update(TARGET_RUN_ID, { activeLeafId: "local-leaf", updatedAt: 10_001 });
      assert.equal(published.activeLeafId, "local-leaf");
    } finally {
      fs.rename = rename;
    }
    await store.listReadOnly("conversation-scale-12");
    assert.equal((await store.read(TARGET_RUN_ID))?.activeLeafId, "external-leaf",
      "a local write must not cache a body under the replacement file's stamp");
    assert.deepEqual((await store.listInitialMaintenanceRuns(visible)).map(run => run.productRunId), [TARGET_RUN_ID],
      "a point read must not overwrite the replacement file's maintenance metadata");

    const beforeWrite = await readFile(metadataCachePath, "utf8");
    const created = await store.create({
      productRunId: "scale-run-created",
      conversationId: TARGET_CONVERSATION_ID,
      piSessionId: `pi-${TARGET_CONVERSATION_ID}`,
      userEntryId: "entry-scale-created",
      toolCallIds: [],
      memoryMode: "normal",
      state: "accepted",
      activeLeafId: null,
      createdAt: 10_001,
      updatedAt: 10_001
    });
    assert.equal(created.productRunId, "scale-run-created");
    assert.deepEqual(
      (await store.list(TARGET_CONVERSATION_ID)).map((run) => run.productRunId),
      [TARGET_RUN_ID, "scale-run-created"],
      "creates must refresh the conversation index"
    );

    await unlink(
      path.join(store.rootPath, `${stablePathToken(created.productRunId)}.json`)
    );
    assert.deepEqual(
      (await store.list(TARGET_CONVERSATION_ID)).map((run) => run.productRunId),
      [TARGET_RUN_ID],
      "removed durable files must be evicted from the warm metadata index"
    );
    assert.equal(await store.read(created.productRunId), null);
    assert.equal(await readFile(metadataCachePath, "utf8"), beforeWrite, "ordinary run writes do not rewrite the device index");

    for (const invalid of [undefined, "{ damaged cache", snapshot.replace('"version": 1', '"version": 0')]) {
      if (invalid === undefined) await unlink(metadataCachePath);
      else await writeFile(metadataCachePath, invalid);
      const reopened = new FileProductRunStore(options);
      await reopened.prepare();
      const runs = await reopened.listInitialMaintenanceRuns(visible);
      assert.deepEqual(runs.map(run => run.productRunId), [TARGET_RUN_ID], "a missing, damaged, or obsolete index does not lose interrupted activity");
      assert.equal(JSON.parse(await readFile(metadataCachePath, "utf8")).version, 1);
    }
  } finally {
    await rm(storageRootPath, { recursive: true, force: true });
  }
}

function scaleRun(index: number): PiProductRunRecord {
  const conversationId = index === 1_000
    ? TARGET_CONVERSATION_ID
    : `conversation-scale-${index}`;
  return {
    productRunId: `scale-run-${index}`,
    conversationId,
    piSessionId: `pi-${conversationId}`,
    userEntryId: `entry-scale-${index}`,
    toolCallIds: [],
    memoryMode: "normal",
    state: "accepted",
    activeLeafId: null,
    createdAt: index + 1,
    updatedAt: index + 1
  };
}
