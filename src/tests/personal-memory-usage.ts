import assert from "node:assert/strict";
import { mock } from "node:test";
import { writeFileSync } from "node:fs";
import { Platform } from "obsidian";
import { getDesktopFsPromises } from "../platform/desktop-filesystem";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { DreamStateStore } from "../harness/memory/dream-state";
import { createPersonalMemoryOptimization } from "../plugin/personal-memory-optimization";
import { PersonalMemoryRecallHarness } from "../harness/memory/personal-memory-recall-harness";
import { parseCanonicalMemoryRecord } from "../harness/memory/personal-memory-core";
import { withPersonalMemoryFixture, type PersonalMemoryFixture } from "./personal-memory-fixture";

async function create(f: PersonalMemoryFixture, title: string, pinned = false, recallUnless?: string) {
  return (await f.repository.write({ operation: "create", kind: "fact", title, basis: "explicit", pinned, recallUnless,
    content: `${title}选靠窗\n要提前确认`, recallWhen: `安排${title}时` },
  f.runtime({ userEntryId: title, explicitlyAuthorized: true }))).record!;
}

export async function runMemoryUsageScenarios() {
  await optimizationFailures();
  await staleDraftAfterEdit();
  await windowsPinConflict();
  for (const mode of ["busy", "locked", "edit", "revoke"] as const) await windowsMemoryWrite(mode);
  let pause = new AbortController(), transactions = 0, calls = 0;
  await withPersonalMemoryFixture(async f => {
    const a = await create(f, "青湖直飞"), b = await create(f, "固定行程", true);
    const ready = await create(f, "自行出行", false, "代他人预订时");
    const legacy = await new PersonalMemoryRecallHarness(f.repository)
      .prepareTurnContext({ ...f.runtime(), query: a.title, tokenBudget: 6000 });
    assert.ok(legacy.recall!.candidates.some(item => item.id === a.id));
    const base = f.repository.layout;
    await new DreamStateStore(base.root).update(state => ({ ...state, processedMemorySources: [{
      memoryId: a.id, memoryRevision: a.revision, associationRevision: a.revision, processedAt: f.now()
    }] }));
    const originals = new Map<string, string>();
    for (const [i, record] of [a, b].entries()) {
      const file = path.join(base.root, record.file);
      const raw = await readFile(file, "utf8");
      const header = raw.slice(0, raw.indexOf("\n---\n") + 1).replace(/^---\n/u, "\uFEFF---\r\n# 保留注释\r\ncustom: \"手改\"\n");
      const content = header + "---\r\n \t\r\n  " + record.content.replace("\n", i ? "\n" : "\r\n") + "  \r\n\n\t";
      assert.deepEqual(parseCanonicalMemoryRecord(content, record.file), record);
      await writeFile(file, content);
      originals.set(file, content);
    }
    const before = await readFile(path.join(base.root, ready.file));
    let repo = await f.reopen();
    const optimization = createPersonalMemoryOptimization({ repository: () => repo, canOptimize: () => true,
      generate: async (_system, input) => {
        calls++;
        const row = JSON.parse(input);
        assert.equal(Object.keys(row).sort().join(","), "content,recallWhen,title");
        if (calls === 1) pause.abort();
        return JSON.stringify({ recallUnless: row.title === b.title ? "" : "代他人预订时" });
      }
    });
    assert.equal(optimization.pending(), 2);
    await assert.rejects(optimization.run("first", pause.signal), { name: "AbortError" });
    assert.equal(calls, 1);
    assert.equal(transactions, 0);
    repo = await f.reopen();
    pause = new AbortController();
    await assert.rejects(optimization.run("first", pause.signal), { name: "AbortError" });
    assert.equal(calls, 1);
    assert.equal(transactions, 1);
    repo = await f.reopen();
    assert.equal(optimization.pending(), 1);
    pause = new AbortController();
    await Promise.all([optimization.run("first", pause.signal), optimization.run("first", pause.signal)]);
    assert.equal(optimization.pending(), 0);
    assert.equal(calls, 2);
    assert.equal(transactions, 2);
    repo = await f.reopen();
    const audit = await readFile(base.audit);
    await optimization.run("next", pause.signal);
    assert.equal(calls, 2);
    assert.equal(transactions, 2);
    assert.deepEqual(await readFile(base.audit), audit);
    assert.deepEqual(await readFile(path.join(base.root, ready.file)), before);
    const manifest = JSON.parse(await readFile(base.manifest, "utf8"));
    const index = JSON.parse(await readFile(base.searchIndex, "utf8"));
    const ledger = await new DreamStateStore(base.root).read();
    const [receipt] = ledger.processedMemorySources;
    assert.equal(ledger.processedMemorySources.length, 1, "do not mark outstanding records processed");
    assert.equal(receipt.memoryRevision, (await repo.read(a.id, f.runtime())).record.revision);
    assert.equal(receipt.associationRevision, receipt.memoryRevision);
    assert.equal(manifest.revision, index.revision);
    for (const record of [a, b]) {
      const file = path.join(base.root, record.file);
      const raw = await readFile(file, "utf8");
      const now = parseCanonicalMemoryRecord(raw, record.file);
      const expected = record === a ? "代他人预订时" : "";
      assert.equal(now.recallUnless, expected);
      assert.equal(now.pinnedAt, record.pinnedAt);
      assert.ok(now.revision > record.revision);
      const restored = raw.replace(/^recall_unless: .*\r?\n/mu, "").replace(/^revision: \d+/mu, `revision: ${record.revision}`);
      assert.deepEqual(Buffer.from(restored), Buffer.from(originals.get(file)!));
      for (const rows of [manifest.records, index.catalog])
        assert.equal(rows.find((row: { id: string }) => row.id === record.id).recallUnless, expected);
    }
    let directory = false;
    const context = await new PersonalMemoryRecallHarness(repo, { decisions: {
      judgeMemory: async request => {
        directory = request.memories.some(item => item.id === a.id && item.recallUnless === "代他人预订时")
          && !request.memories.some(item => item.id === b.id);
        return { selected: [a.id], probabilities: { [a.id]: 1, [ready.id]: 0 } };
      }
    } }).prepareTurnContext({ ...f.runtime(), query: a.title, decisionTurnId: "test", tokenBudget: 6000 });
    assert.ok(directory);
    assert.equal(context.recall!.candidates.find(item => item.id === a.id)!.recallUnless, "代他人预订时");
    assert.equal((await repo.search({ query: "代他人预订时" }, f.runtime())).items.length, 0);
    const fixed = (await repo.supersedeFromUserCorrection({ targetId: a.id, title: a.title, content: "只坐走道",
      recallWhen: a.recallWhen, reason: "手动纠错", expectedRevision: manifest.revision })).record!;
    assert.equal(fixed.recallUnless, "代他人预订时");
    const changed = (await repo.write({ operation: "supersede", targetId: fixed.id, title: fixed.title, content: "改坐前排",
      recallUnless: "仅代订时", basis: "explicit", reason: "修正" }, f.runtime())).record!;
    assert.equal((await (await f.reopen()).read(changed.id, f.runtime())).record.recallUnless, "仅代订时");
    console.log("PASS legacy recall, desktop save/correction, pinnedAt, index and selection directory, no positive match from exclusion");
    console.log("PASS 2 mixed-line/BOM memories byte-identical outside revision + recall_unless, pauses after generation and write, 2 calls / 2 commits, next run 0 / 0");
  }, { watchExternalChanges: false, failTransactionAfterChange(operation, count) {
    if (operation === "memory-usage" && count === 1 && ++transactions === 1) pause.abort();
    return false;
  } });

  await withPersonalMemoryFixture(async f => {
    const a = await create(f, "接机");
    const file = path.join(f.repository.layout.root, a.file);
    const original = await readFile(file, "utf8");
    const manual = original.replace("要提前确认", "已改成专车");
    const run = createPersonalMemoryOptimization({ repository: () => f.repository, canOptimize: () => true,
      generate: async () => { await writeFile(file, manual); return '{"recallUnless":"其他行程"}'; } });
    await assert.rejects(run.run("conflict", new AbortController().signal), /已有修改/u);
    assert.equal(await readFile(file, "utf8"), manual);
    for (const invalid of [original.replace("revision:", "revision: 2\nrevision:"), original.replace("revision:", "bad: not-json\nrevision:")]) {
      await writeFile(file, invalid);
      await assert.rejects(run.run("bad", new AbortController().signal));
      assert.equal(await readFile(file, "utf8"), invalid);
    }
    console.log("PASS concurrent edit, duplicate and malformed header preserved");
  }, { watchExternalChanges: false });

  let crash = true;
  await withPersonalMemoryFixture(async f => {
    const row = await create(f, "餐厅");
    let repository = f.repository, generated = 0;
    const service = createPersonalMemoryOptimization({ repository: () => repository, canOptimize: () => true,
      generate: async () => { generated++; return '{"recallUnless":"非餐饮场景"}'; } });
    const signal = new AbortController().signal;
    await assert.rejects(service.run("crash", signal));
    repository = await f.reopen();
    await service.run("crash", signal);
    assert.equal(generated, 1);
    assert.equal((await repository.read(row.id, f.runtime())).record.recallUnless, "非餐饮场景");
    console.log("PASS crash inside write transaction, rollback and resume reused the paid result");
  }, { watchExternalChanges: false, failTransactionAfterChange(operation, count) {
    if (crash && operation === "memory-usage" && count === 2) { crash = false; return true; }
    return false;
  } });

  await withPersonalMemoryFixture(async f => {
    const row = await create(f, "权限核对");
    const file = path.join(f.repository.layout.root, row.file);
    const original = await readFile(file, "utf8");
    let writable = false, calls = 0;
    const service = createPersonalMemoryOptimization({ repository: () => f.repository, canOptimize: () => writable,
      generate: async () => { calls++; writable = false; return '{"recallUnless":"代办"}'; } });
    assert.equal(service.pending(), 0);
    await service.run("wiki-only", new AbortController().signal);
    assert.equal(calls, 0);
    writable = true;
    await assert.rejects(service.run("revoked", new AbortController().signal), /权限/u);
    assert.equal(await readFile(file, "utf8"), original);
    console.log("PASS disabled memory does not block Wiki-only work, mid-generation revocation leaves memory intact");
  }, { watchExternalChanges: false });
}

async function optimizationFailures() {
  await withPersonalMemoryFixture(async f => {
    const rows = [await create(f, "甲"), await create(f, "乙"), await create(f, "丙")];
    const calls: string[] = [];
    let invalid = true;
    const service = createPersonalMemoryOptimization({ repository: () => f.repository, canOptimize: () => true,
      generate: async (_system, user) => {
        const title = JSON.parse(user).title;
        calls.push(title);
        if (invalid && title === "乙") throw new Error("provider_text_generation_failed");
        return '{"recallUnless":""}';
      } });
    const signal = new AbortController().signal;
    await assert.rejects(service.run("batch", signal), error => {
      assert.ok(error instanceof Error);
      assert.match(error.message, /乙.*1 条.*已保存/u);
      assert.ok(!error.message.includes(rows[1].id));
      return true;
    });
    assert.deepEqual(calls, ["甲", "乙", "丙"]);
    for (const row of rows) assert.equal((await f.repository.read(row.id, f.runtime())).record.recallUnless, row.title === "乙" ? undefined : "");
    invalid = false;
    await service.run("batch", signal);
    assert.deepEqual(calls, ["甲", "乙", "丙", "乙"]);
    console.log("PASS one bad generation: 甲 and 丙 saved, only 乙 retried");
  }, { watchExternalChanges: false });
  await withPersonalMemoryFixture(async f => {
    for (const title of ["一号", "二号", "三号", "四号"]) await create(f, title);
    for (const code of ["provider_auth_failed", "POINTS_INSUFFICIENT", "provider_api_key_missing", "provider_not_configured",
      "provider_network_error", "provider_quota_exhausted", "provider_rate_limited", "provider_request_timeout"]) {
      let requests = 0;
      const service = createPersonalMemoryOptimization({ repository: () => f.repository, canOptimize: () => true,
        generate: async () => { requests++; throw Object.assign(new Error("provider_text_generation_failed"), { generationCode: code }); } });
      await assert.rejects(service.run("blocked", new AbortController().signal), /继续/u);
      assert.equal(requests, 1, code);
    }
    const invalid = createPersonalMemoryOptimization({ repository: () => f.repository, canOptimize: () => true,
      generate: async () => '{"recallUnless":null}' });
    await assert.rejects(invalid.run("invalid", new AbortController().signal), error => {
      assert.ok(error instanceof Error);
      assert.match(error.message, /一号.*二号.*三号.*等 4 条/u);
      assert.doesNotMatch(error.message, /四号|mem_fixture/u);
      return true;
    });
    console.log("PASS 8 provider-wide failures stop at request 1, invalid personal null remains pending, 3 titles max");
  }, { watchExternalChanges: false });
}

/** A pause leaves a saved answer. Editing the memory afterwards must not block Continue forever. */
async function staleDraftAfterEdit() {
  await withPersonalMemoryFixture(async f => {
    const row = await create(f, "值机");
    const file = path.join(f.repository.layout.root, row.file);
    const inputs: string[] = [], pause = new AbortController();
    let repository = f.repository;
    const service = createPersonalMemoryOptimization({ repository: () => repository, canOptimize: () => true,
      generate: async (_system, user) => {
        inputs.push(user);
        if (inputs.length === 1) pause.abort();
        return inputs.length === 1 ? '{"recallUnless":"旧答案"}' : '{"recallUnless":"新答案"}';
      } });
    await assert.rejects(service.run("same-task", pause.signal), { name: "AbortError" });
    await writeFile(file, (await readFile(file, "utf8")).replace("要提前确认", "改成当天确认"));
    repository = await f.reopen();
    await service.run("same-task", new AbortController().signal);
    assert.equal(inputs.length, 2);
    assert.match(inputs[1], /改成当天确认/u);
    const { record } = await repository.read(row.id, f.runtime());
    assert.match(record.content, /改成当天确认/u);
    assert.equal(record.recallUnless, "新答案");
    console.log("PASS edit after a saved answer regenerates from the new text and completes");
  }, { watchExternalChanges: false });
}

async function windowsPinConflict() {
  await withPersonalMemoryFixture(async f => {
    const row = await create(f, "置顶");
    const file = path.join(f.repository.layout.root, row.file);
    const original = await readFile(file);
    const fs = getDesktopFsPromises(), rename = fs.rename;
    const platform = mock.getter(Platform, "isWin", () => true);
    let attempts = 0;
    const fault = mock.method(fs, "rename", async (from, to) => {
      if (String(to) === file && ++attempts === 1) {
        throw Object.assign(new Error("file held"), { code: "EBUSY" });
      }
      await rename(from, to);
    });
    try {
      await assert.rejects(f.repository.setPinnedFromUserControl(row.id, true, row.revision), { code: "EBUSY" });
      assert.equal(attempts, 1);
      assert.deepEqual(await readFile(file), original);
      assert.equal((await f.repository.read(row.id, f.runtime())).record.pinned, false);
      console.log("PASS Windows pin: 1 attempt, no commit");
    } finally {
      fault.mock.restore();
      platform.mock.restore();
    }
  }, { watchExternalChanges: false });
}

async function windowsMemoryWrite(mode: "busy" | "locked" | "edit" | "revoke") {
  await withPersonalMemoryFixture(async f => {
    const row = await create(f, "换乘");
    const file = path.join(f.repository.layout.root, row.file);
    const original = await readFile(file, "utf8"), manual = original.replace("要提前确认", "手动改了内容");
    let attempts = 0, allowed = true, generated = 0;
    const service = createPersonalMemoryOptimization({ repository: () => f.repository, canOptimize: () => allowed,
      generate: async () => { generated++; return '{"recallUnless":"不换乘时"}'; } });
    const fs = getDesktopFsPromises(), rename = fs.rename;
    const platform = mock.getter(Platform, "isWin", () => true);
    const fault = mock.method(fs, "rename", async (from, to) => {
      if (String(to) === file && (++attempts === 1 || mode === "locked")) {
        if (mode === "edit") setTimeout(() => writeFileSync(file, manual), 5);
        if (mode === "revoke") setTimeout(() => { allowed = false; }, 5);
        throw Object.assign(new Error("file held"), { code: mode === "busy" ? "EBUSY" : "EPERM" });
      }
      await rename(from, to);
    });
    try {
      const run = service.run("windows", new AbortController().signal);
      if (mode === "busy") {
        await run;
        assert.equal(service.pending(), 0);
      } else {
        await assert.rejects(run, mode === "edit" ? /已有修改/u : mode === "revoke" ? /权限/u : /未完成/u);
        assert.equal(await readFile(file, "utf8"), mode === "edit" ? manual : original);
        assert.equal(f.repository.pendingRecallUnless(), 1);
      }
      assert.equal(attempts, mode === "busy" ? 2 : mode === "locked" ? 4 : 1);
      assert.equal(generated, 1);
      console.log("PASS simulated Windows", mode, "rename attempts", attempts);
    } finally {
      fault.mock.restore();
      platform.mock.restore();
    }
  }, { watchExternalChanges: false });
}
