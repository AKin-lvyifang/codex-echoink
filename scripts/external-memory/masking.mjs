import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { withHost } from "./host.mjs";
import { setDecisionClient } from "../../src/membership/decision-client";
import { createPersonalMemoryOptimization } from "../../src/plugin/personal-memory-optimization";
import { createProductionPiKnowledgeRuntime } from "../../src/plugin/pi-production-runtime-composition";
import { EXTERNAL_INBOX } from "../../src/harness/memory/external-memory";
import { redactExternalText, redactDecisionText } from "../../src/security/local-secrets";
import { checkMaskRules, variants } from "./masking-rules.mjs";

const local = "/Users/Synthetic/Project Notes/HiddenSuffix.md";
const quoted = `"${local}"`;
const paths = [quoted, `“参照 ${quoted} 文件”`, "'C:\\Project Notes\\HiddenSuffix.txt'", "`~/Project Notes/HiddenSuffix.md`",
  '“/home/qa/Project Notes/HiddenSuffix.txt”', '"\\\\server\\project files\\HiddenSuffix.txt"'];
const formats = [...variants, ...paths, "**Authorization**: Token DeltaFakeValue", "**Set-Cookie:** theme=EchoFakeValue", local];
const detect = value => [...new Set((JSON.stringify(value) ?? "").match(/[A-Z][a-z]+FakeValue|HiddenSuffix|Synthetic|qauser|with spaces/gu) ?? [])];
const auth = '**Authorization**: Token DeltaFakeValue';
const cookie = '**Cookie:** theme=EchoFakeValue; id=PapaFakeValue';
const attachment = `[附件](<file://${local}>)`;
const combined = [cookie, attachment, auth, local].join("\n");
const flow = { id: "flow", path: "wiki/Orchid.md", aliases: [local], content:
  `---\naliases: [${quoted}]\n领域: 业务\n何时需要: 问流程\n何时不需要: 个人\n---\nOrchid 先申请。\n\n## 相关条目\n\n<!-- echoink-related:BEGIN -->\n- 约束：[[wiki/Budget.md|Budget]] — 核对 ${attachment}，查 ${cookie}。\n<!-- echoink-related:END -->` };
const neighbor = { id: "rule", path: "wiki/Budget.md", aliases: [], content: "每天五百元\n" + combined };

export async function checkMasking() {
  const failures = checkMaskRules();
  function check(name, value, marker) {
    const leaks = detect(value);
    const present = JSON.stringify(value ?? null).includes(marker);
    const ok = present && !leaks.length;
    console.log("遮盖", name, ok ? "PASS" : "FAIL", "命中", present, "泄露代号", leaks.map(word => word.replace("FakeValue", "")).join(",") || "无");
    if (!ok) failures.push(name);
  }
  for (const raw of formats) {
    const columns = redactDecisionText("前 " + raw + "\n后", true);
    assert.equal(columns.length, raw.length + 4);
    assert.ok(columns.endsWith("\n后"));
  }
  check("等宽原文", formats.map(raw => redactDecisionText("列 " + raw, true)), "列");
  check("独立字段", formats.map(raw => redactExternalText("字段 " + raw)), "字段");
  await withHost(async ({ tools, requests, fixture, ports, index, access }) => {
    const repo = fixture.repository;
    const add = (title, content, pinned) => repo.write({ operation: "create", kind: "fact", title, content, pinned,
      basis: "explicit", recallWhen: "本人 " + auth, recallUnless: "代订 " + local },
      fixture.runtime({ explicitlyAuthorized: true, userEntryId: crypto.randomUUID() }));
    await add("Orchid " + attachment, "Orchid\n" + combined, false);
    await add("固定示例", combined + "\n" + formats.join("\n"), true);
    const client = ports.context.decisions();
    await client.judgeKnowledge({ turnId: "formats", text: "逐行核对", recent: [], notes:
      formats.map((excerpt, i) => ({ id: "s" + i, title: "样例" + i, excerpt: "检查 " + excerpt })) });
    const batch = requests.at(-1).notes;
    assert.equal(batch.length, formats.length);
    assert.ok(batch.every(item => item.excerpt.includes("检查")));
    check("判断变体", batch, "样例");
    const result = await tools.call("get_context", { task: "Orchid" }, "context");
    assert.ok(result.ok);
    const memory = requests.find(r => r.memories).memories;
    assert.ok(memory.some(row => row.recallWhen.includes("代订")));
    check("判断请求", memory, "本人");
    check("常驻块", (await tools.call("get_standing_memory", {}, "pin")).data.block, "固定示例");
    const judged = requests.flatMap(r => r.notes ?? []).find(row => row.title === "Budget");
    check("Wiki 邻页", judged?.excerpt, "每天五百元");
    const item = result.data.notes.items.find(row => row.title === "Budget");
    check("关系理由", item?.wiki?.via?.reason, "核对");
    const read = await tools.call("read_note", { vaultRelativePath: neighbor.path, expectedContentRevision: item.contentRevision }, "read");
    assert.ok(read.ok);
    check("MCP 工具返回", [result, read], "每天五百元");
    setDecisionClient(client);
    try {
      const runtime = createProductionPiKnowledgeRuntime({ vaultRootPath: fixture.vaultPath, knowledgeAgentIndex: index, knowledgePreferences: {}, usage: {} });
      for (const pick of [true, false]) {
        const before = requests.length;
        const req = { conversationId: "c", question: "Orchid", explicitPaths: [], includeUnrefined: false, decisionTurnId: "pick-" + pick };
        const chat = await runtime.retrieveChat({ ...req, knowledgePickApproved: pick, candidates: pick ? runtime.collectChatCandidates(req) : undefined });
        assert.equal(requests.length - before, pick ? 1 : 0);
        const sources = JSON.parse(chat.providerResourceText).sources;
        assert.ok(sources.some(row => row.title === "Budget"));
        check(pick ? "聊天精选" : "聊天本地回退", chat.providerResourceText, "每天五百元");
      }
    } finally { setDecisionClient(null); }
    access.writeback = true;
    const receipt = await tools.call("propose_memory", { agentName: "Agent", content: "提议\n" + combined + "\n" + variants.join("\n"),
      evidence: "外部依据\n" + combined + "\n" + paths.join("\n") }, "submit");
    assert.ok(receipt.ok);
    const inbox = JSON.parse(await readFile(path.join(repo.layout.root, EXTERNAL_INBOX), "utf8"));
    const [proposal] = inbox.proposals;
    assert.equal(proposal.receiptId, receipt.data.receiptId);
    check("T6 提议内容", proposal.content, "提议");
    check("T6 依据", proposal.evidence, "外部依据");
    check("T6 回执", receipt, proposal.receiptId);
    const list = await repo.listExternalMemoryProposals();
    check("T6 列表", list, "提议");
    assert.equal(list[0].receiptId, proposal.receiptId);
    assert.ok(!JSON.stringify([list, receipt]).includes("外部依据"));
  }, [flow, neighbor], [], () => 1);
  await withHost(async ({ fixture }) => {
    await fixture.repository.write({ operation: "create", kind: "fact", basis: "explicit", title: "补缺 " + quoted,
      content: combined, recallWhen: "本人 " + auth }, fixture.runtime());
    const inputs = [];
    const optimizer = createPersonalMemoryOptimization({ repository: () => fixture.repository, canOptimize: () => true,
      generate: async (_, user) => { inputs.push(JSON.parse(user)); return '{"recallUnless":""}'; } });
    await optimizer.run("mask", new AbortController().signal);
    assert.equal(inputs.length, 1);
    check("个人记忆补缺", inputs, "补缺");
  }, [], []);
  assert.deepEqual(failures, []);
  const fields = { Authorization: "Whatever DeltaFakeValue", Cookie: "a=EchoFakeValue; b=PapaFakeValue", keep: "正文" };
  const clean = redactExternalText(JSON.stringify(fields));
  assert.deepEqual(detect(clean), []);
  assert.ok(!clean.includes(fields.keep), "a pasted credential line is masked through its end");
  assert.equal(redactExternalText(clean), clean);
  assert.equal(redactExternalText("passwd=[REDACTED_SECRET]"), "passwd=[REDACTED_SECRET]");
  console.log("遮盖 单行粘贴、重复遮盖和完整占位符 PASS");
}
