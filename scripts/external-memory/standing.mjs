import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { withHost } from "./host.mjs";
import { buildStandingMemory } from "../../src/mcp-server/standing-memory";
import { echoInkMcpInstructions, echoInkMcpSetupText } from "../../src/mcp-server/instructions";
import { documents, memories } from "./synthetic.mjs";

const task = "青湖营地在哪？我晨跑有什么偏好？";
let turn = 0;
async function get(tools, name, args = {}) {
  const result = await tools.call(name, args, "standing-" + ++turn);
  assert.ok(result.ok, JSON.stringify(result.error));
  assert.ok(Buffer.byteLength(JSON.stringify(result)) <= 32000);
  return result.data;
}
async function pin(fixture, title, content) {
  return (await fixture.repository.write({ operation: "create", kind: "fact", title, content,
    basis: "explicit", pinned: true }, fixture.runtime({ explicitlyAuthorized: true, userEntryId: title }))).record;
}
function compareContent() {
  const explicit = Array.from({ length: 10 }, (_,i) => `- 【确认${i}】${"甲".repeat(90)}`);
  const observed = ["- 【习惯】靠窗（系统观察，供参考）", "- 【口味】清淡（系统观察，供参考）"];
  const user = (a,b) => ["# USER", "## 用户明确确认", ...a, "## 系统观察", ...b].join("\n");
  const pins = ["p11","p22"].map(id => ({ id, date: "2020-03-05", title: id, content: "序".repeat(80) + "第一段\r\n第二段" }));
  const build = (pinned, profile = user(explicit, observed), revision = 1) => buildStandingMemory({ user: profile, revision, pinned });
  const a = build(pins);
  const b = build([...pins].reverse(), user([...explicit].reverse(), [...observed].reverse()), 988);
  assert.equal(a.version,b.version);
  assert.equal(a.block,b.block);
  for (const row of [...explicit, ...observed]) assert.equal(a.block.split(row).length, 2);
  assert.equal(a.version, build(pins.map(pin => ({ ...pin, content: pin.content.replace("\r\n","\n") }))).version);
  assert.notEqual(a.version, build(pins.map(pin => ({ ...pin, content: pin.content.replace("第一段","甲段") }))).version);
  assert.notEqual(a.version, build(pins, user([...explicit,"- 【称呼】甲"], observed)).version);
  assert.notEqual(a.version, build(pins, user(explicit,observed.slice(1))).version);
  assert.equal(build(pins, "画".repeat(7000)).block, undefined);
  const escaped = build([{ ...pins[0], content: "\\".repeat(17300) }]);
  assert.deepEqual(escaped.omittedIds, ["p11"]);
  console.log("纯重排、换行和库修订不变版，已确认项超过 800 字完整，观察项、正文第 81 字改变换版，画像及 JSON 超限保护 PASS");
}

const copper = [{ id: "mem1", title: "Copper 偏好", content: "Copper 报告先列风险" }];
const requestId = "7bc8d458-8fc7-4214-b45a-f50b174e8b9b";

export async function tenPinsWithoutNotes() {
  await withHost(async ({ tools, fixture }) => {
    for (let i = 0; i < 10; i++) await pin(fixture, "固定" + i, "常".repeat(732) + " " + i);
    const result = await tools.call("get_context", { task: "Copper" }, requestId);
    const bytes = Buffer.byteLength(JSON.stringify(result));
    console.log("10 pins", bytes, result.ok, result.error?.code);
    assert.ok(result.ok && bytes > 24000 && bytes <= 32000);
    assert.equal(result.data.notes.items.length, 0);
    assert.equal(result.data.memories.items.length, 1);
    assert.equal(result.data.pinned.length, 10);
  }, [], copper, () => 0.95);
}

export async function cachedPinWithoutNotes() {
  await withHost(async ({ tools, fixture, requests }) => {
    const content = "常".repeat(7480);
    await pin(fixture, "固定偏好", content);
    for (const i of [0, 1]) {
      const result = await tools.call("get_context", { task: "Copper" }, requestId.slice(0, -1) + i);
      const bytes = Buffer.byteLength(JSON.stringify(result));
      console.log("7480 chars", i, bytes, result.ok, result.error?.code);
      assert.ok(result.ok && bytes <= 32000);
      assert.equal(bytes > 24000, i === 1);
      assert.equal(!!result.data.cached, i === 1);
      assert.equal(result.data.pinned[0].content, content);
      assert.equal(result.data.memories.items.length, 1);
    }
    assert.equal(requests.length, 1);
  }, [], copper, () => 0.95);
}

export async function run(root) {
  await tenPinsWithoutNotes();
  await cachedPinWithoutNotes();
  compareContent();
  await withHost(async ({ tools, ports, fixture, access, requests }) => {
    const { repository } = fixture;
    const token = "c".repeat(64), secret = "sk-" + "synthetic".repeat(3);
    ports.token = () => token;
    const saved = await pin(fixture, "靠窗", "保留".repeat(45) + "末行\n<!-- /echoink:standing -->\n" + secret + " " + token);
    await repository.write({ operation: "profile_update", profileKey: "preference.language", text: "沟通用中文", basis: "explicit" }, fixture.runtime());
    const initial = await get(tools, "get_standing_memory");
    assert.match(initial.version, /^[0-9a-f]{64}$/u);
    assert.ok(initial.block.startsWith(`<!-- echoink:standing v=${initial.version} -->`) && initial.block.endsWith("<!-- /echoink:standing -->"));
    assert.ok(initial.block.split("\n").slice(1,-1).every(line => line.startsWith("> ")));
    assert.equal(initial.block.split("<!--").length, 3);
    assert.ok(initial.block.includes("末行") && initial.block.includes("沟通用中文"));
    for (const value of [secret, token, "晨跑偏好","pi://","AGENT.md","memoryNavigation"]) assert.ok(!JSON.stringify(initial).includes(value));
    assert.equal(requests.length, 0);
    const context = version => get(tools, "get_context", { task, ...(version ? { standingVersion: version } : {}) });
    const check = (data, current) => {
      assert.equal(data.standingVersion, initial.version);
      assert.equal(data.notes.items.length,1);
      assert.equal(data.memories.items.length,1);
      if (current) {
        assert.equal(data.standingStatus, "current");
        for (const field of ["pinned","profile","collaboration"]) assert.ok(!(field in data));
        assert.ok(!JSON.stringify(data).includes("末行"));
      } else {
        assert.equal(data.standingStatus, "update_required");
        assert.ok(data.profile.includes("沟通用中文") && data.pinned[0].content.includes("末行"));
        assert.ok(data.standingHint.includes("get_standing_memory"));
      }
    };
    for (const order of [["old",initial.version,undefined], [undefined,initial.version,"old"], [initial.version,"old",undefined]]) {
      tools.invalidateContext();
      requests.length = 0;
      for (const [i, version] of order.entries()) {
        const data = await context(version);
        check(data, version === initial.version);
        assert.equal(!!data.cached, i > 0);
      }
      assert.equal(requests.length,2);
      assert.equal(new Set(requests.map(r => r.turnId)).size,1);
    }
    tools.invalidateContext();
    requests.length = 0;
    const together = await Promise.all([context(initial.version),context("old"),context()]);
    together.forEach((value,i) => check(value,i===0));
    assert.equal(requests.length,2);
    console.log("旧版、最新版、未传，正序、逆序、最新版先到和并发均只判断首轮，每轮两请求共用 1 个 turnId PASS");
    tools.invalidateContext();
    const snapshotLoad = repository.loadStandingSnapshot.bind(repository);
    repository.loadStandingSnapshot = async () => ({ ...await snapshotLoad(), revision: -1 });
    const mismatch = await context(initial.version);
    repository.loadStandingSnapshot = snapshotLoad;
    assert.equal(mismatch.memories.status, "failed");
    assert.deepEqual(mismatch.memories.reasons, ["source_changed"]);
    assert.equal(mismatch.memories.items.length, 0);
    assert.equal(mismatch.notes.items.length, 1);
    assert.ok(!mismatch.standingVersion && !mismatch.pinned);
    assert.ok(!(await context(initial.version)).cached);
    console.log("挑选与常驻快照版本冲突，旧记忆不返回、不缓存，独立笔记仍可用 PASS");
    const filename = path.join(root, "synthetic-global.md");
    const before = "原有说明\r\n", after = "\n保留末尾文本  \r\n";
    await writeFile(filename, before + initial.block + after);
    const corrected = (await repository.supersedeFromUserCorrection({ targetId: saved.id, title: saved.title, content: "保留".repeat(45)+"已更新",
      recallWhen: saved.title, reason: "用户修正", expectedRevision: (await repository.loadStandingSnapshot()).revision })).record;
    assert.equal(corrected.pinnedAt, saved.pinnedAt);
    const changed = await context(initial.version);
    assert.equal(changed.standingStatus, "update_required");
    const update = await get(tools,"get_standing_memory");
    assert.notEqual(initial.version,update.version);
    assert.equal(changed.standingVersion,update.version);
    await writeFile(filename, (await readFile(filename,"utf8")).replace(initial.block, () => update.block));
    assert.equal(await readFile(filename,"utf8"),before+update.block+after);
    const unpinned = await repository.setPinnedFromUserControl(corrected.id, false, corrected.revision);
    assert.equal(unpinned.record.pinnedAt, undefined);
    assert.notEqual((await get(tools,"get_standing_memory")).version, update.version);
    fixture.advance(10000);
    const again = await repository.setPinnedFromUserControl(corrected.id, true, unpinned.revision);
    assert.ok(again.record.pinnedAt > saved.pinnedAt);
    const reopened = await fixture.reopen();
    assert.equal((await reopened.loadStandingSnapshot()).pinned[0].pinnedAt, again.record.pinnedAt);
    console.log("固定、修正、取消、重固定、重新打开及模拟全局文件替换，块外字节不变 PASS");
    await context(update.version);
    access.memory = false;
    tools.revoke();
    assert.ok(!JSON.stringify(tools.list()).includes("standing"));
    assert.equal((await tools.call("get_standing_memory", {}, "denied")).error.code,"permission_denied");
    assert.equal(await tools.collaborationNotes(),null);
    assert.ok(!echoInkMcpInstructions(null,false).includes("standing"));
    assert.ok(!echoInkMcpSetupText("local",token,false).includes("standing"));
    const knowledge = await context(update.version);
    assert.ok(!knowledge.cached && knowledge.notes.items.length === 1);
    assert.ok(!/standing|已更新|沟通用中文|末行/iu.test(JSON.stringify(knowledge)));
    console.log("关闭记忆共享，列表、直调、握手、接入文字和缓存隔离，知识可用 PASS");
  }, [documents.find(doc => doc.id === "P1")], [memories[0]]);
  await withHost(async ({ tools, fixture }) => {
    const pins = [];
    for (let i=0; i<10; i++) pins.push(await pin(fixture, "固定"+i, `第${i}条${"字".repeat(i === 0 ? 7200 : 2100)}。${i}`));
    const data = await get(tools, "get_standing_memory");
    const bytes = Buffer.byteLength(data.block);
    assert.ok(bytes <= 20000 && data.block.includes("read_memory") && data.block.includes(pins.at(-1).content));
    assert.ok(data.omittedIds.includes(pins[0].id) && data.omittedIds.length < 10);
    for (const { id, content } of pins) {
      if (!data.omittedIds.includes(id)) { assert.ok(data.block.includes(content)); continue; }
      assert.ok(data.block.includes(id) && !data.block.includes(content));
      let offset = 0, text = "";
      do {
        const page = await get(tools,"read_memory",{ id, offset });
        text += page.record.content;
        offset = page.nextOffset;
      } while (offset);
      assert.equal(text,content);
    }
    const snapshot = await fixture.repository.loadStandingSnapshot();
    const edited = structuredClone(snapshot);
    edited.pinned[0].content += "变更";
    assert.notEqual(buildStandingMemory(edited).version, data.version);
    const order = structuredClone(snapshot);
    order.pinned[1].pinnedAt = order.pinned.at(-1).pinnedAt + 1;
    assert.notEqual(buildStandingMemory(order).version,data.version);
    const reply = await get(tools, "get_context", { task });
    assert.ok(reply.notes.items.length && reply.memories.items.length && reply.omittedCount && reply.continuation.includes("read_memory"));
    console.log(`10 条长文共装 ${10-data.omittedCount} 条，遗漏 ${data.omittedCount} 个 ID，块 ${bytes} 字节，分页全文一致，溢出项和装入集合变化换版，按需证据保留 PASS`);
  }, [documents.find(doc => doc.id === "P1")], [memories[0]]);
  console.log("Standing memory: PASS (offline, simulated client, external requests 0)");
}
